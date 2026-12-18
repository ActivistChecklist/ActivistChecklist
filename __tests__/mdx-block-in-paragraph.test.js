import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { serialize } from 'next-mdx-remote/serialize';
import { mdxOptions } from '@/lib/mdx-options';
import { applyHeadingIds } from '@/lib/mdx-heading-ids';

// A component that renders a <div> must not land inside a paragraph. The
// browser will not nest a <div> in a <p>: it closes the <p> early, the HTML
// no longer matches what React rendered, and React throws hydration error
// #418 and re-renders the page on the client.
//
// In MDX this happens when a block component shares a paragraph with text,
// most often a label on the line right above it with no blank line between:
//
//   **WhatsApp:**
//   <MenuPath>*iPhone:* Settings > Storage</MenuPath>
//
// MDX parses a tag in that position as phrasing content (mdxJsxTextElement).
// Only components that render inline elements may appear there.

const INLINE_HTML = new Set([
  'a',
  'b',
  'br',
  'code',
  'del',
  'em',
  'i',
  'ins',
  'mark',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
]);
// Site components whose output is a <span> or other phrasing content.
const INLINE_COMPONENTS = new Set(['Badge', 'StyledSpan', 'Term']);

function isInlineSafe(node) {
  if (INLINE_HTML.has(node.name) || INLINE_COMPONENTS.has(node.name)) return true;
  // <MenuPath inline> renders a <span>; the default renders a <div>.
  return node.name === 'MenuPath' && node.attributes?.some((a) => a.name === 'inline');
}

async function findBlocksInParagraphs(source) {
  const found = [];
  const collect = () => (tree) => {
    const visit = (node) => {
      if (node.type === 'mdxJsxTextElement' && !isInlineSafe(node)) {
        found.push({ name: node.name, line: node.position?.start.line });
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
  await serialize(applyHeadingIds(source), {
    ...mdxOptions,
    mdxOptions: {
      ...mdxOptions.mdxOptions,
      remarkPlugins: [...mdxOptions.mdxOptions.remarkPlugins, collect],
    },
  });
  return found;
}

describe('findBlocksInParagraphs', () => {
  it('flags a block MenuPath directly under a label line', async () => {
    const src = '**WhatsApp:**\n<MenuPath>*iPhone:* Settings > Storage</MenuPath>\n';
    expect(await findBlocksInParagraphs(src)).toEqual([{ name: 'MenuPath', line: 2 }]);
  });

  it('flags a block component mid-sentence', async () => {
    expect(await findBlocksInParagraphs('See <Alert>this</Alert> first.\n')).toEqual([
      { name: 'Alert', line: 1 },
    ]);
  });

  it('accepts the same content with a blank line between label and path', async () => {
    const src = '**WhatsApp:**\n\n<MenuPath>*iPhone:* Settings > Storage</MenuPath>\n';
    expect(await findBlocksInParagraphs(src)).toEqual([]);
  });

  it('accepts inline MenuPath and inline components in prose', async () => {
    const src =
      'Tap <MenuPath inline>Settings > **Privacy**</MenuPath>, then <StyledSpan>x</StyledSpan> <u>y</u>.\n';
    expect(await findBlocksInParagraphs(src)).toEqual([]);
  });
});

const CONTENT_DIR = path.join(__dirname, '..', 'content', 'en');
const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

function mdxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return mdxFiles(full);
    return entry.name.endsWith('.mdx') ? [full] : [];
  });
}

// Only English: the other locales are copies Crowdin makes from it.
describe('English content', () => {
  it('has no block component inside a paragraph', async () => {
    const problems = [];
    for (const file of mdxFiles(CONTENT_DIR)) {
      const raw = fs.readFileSync(file, 'utf8');
      const frontmatter = raw.match(FRONTMATTER_RE)?.[0] ?? '';
      const offset = frontmatter.split('\n').length - 1;
      for (const { name, line } of await findBlocksInParagraphs(raw.slice(frontmatter.length))) {
        problems.push(`${path.relative(CONTENT_DIR, file)}:${line + offset} <${name}>`);
      }
    }
    // Fix: put a blank line before and after the tag, or use <MenuPath inline>
    // for a path inside a sentence.
    expect(problems).toEqual([]);
  });
});
