/**
 * Heading ids and the "On this page" list, worked out while MDX compiles.
 *
 * Without this, `## Heading` lines get no id in the HTML: the table of
 * contents assigns ids in the browser (see components/layout/TableOfContentsSidebar.js).
 * Readers with scripts blocked then get no anchors and an empty table of
 * contents. This plugin gives every h2 and h3 an id at build time and records
 * the headings in page order, so the server can render the list.
 *
 * Ids follow the browser's rules (lib/heading-anchor.js): an existing id wins
 * (a `{#id}` marker or a <Section slug>), otherwise headingAnchorId(text), with
 * "-2", "-3" for repeats. The browser keeps ids that are already there, so
 * readers with scripts on see the same ids too.
 *
 * One `state` is shared by every chunk of a page (a guide's intro and the
 * parts of its body on either side of the newsletter box), so ids stay unique
 * across chunks and `state.headings` ends up in page order. Checklist item
 * bodies are left out: they compile on their own, the browser still names
 * their headings, and the server list never includes them.
 */

import { headingAnchorId } from './heading-anchor';

const JSX_ELEMENT = new Set(['mdxJsxFlowElement', 'mdxJsxTextElement']);

/** @returns {{ used: Set<string>, headings: { id: string, text: string, level: number }[] }} */
export function createTocState() {
  return { used: new Set(), headings: [] };
}

function nodeText(node) {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value;
  if (!node.children) return '';
  return node.children.map(nodeText).join('');
}

function jsxAttribute(node, name) {
  const attr = node.attributes?.find((a) => a.type === 'mdxJsxAttribute' && a.name === name);
  return typeof attr?.value === 'string' ? attr.value : undefined;
}

/**
 * Headings in document order. A heading is a markdown `##`/`###`, an
 * <h2>/<h3> tag (what a `{#id}` marker becomes), or a <Section>, whose title
 * renders as an h2 with its slug as the id.
 */
function collectHeadings(tree) {
  const found = [];
  const walk = (node) => {
    if (node.type === 'heading' && (node.depth === 2 || node.depth === 3)) {
      found.push({ node, level: node.depth, text: nodeText(node).trim() });
      return;
    }
    if (JSX_ELEMENT.has(node.type)) {
      if (node.name === 'Section') {
        const slug = jsxAttribute(node, 'slug');
        const title = jsxAttribute(node, 'title');
        if (slug && title) found.push({ level: 2, id: slug, text: title.trim() });
      } else if (node.name === 'h2' || node.name === 'h3') {
        found.push({
          node,
          level: Number(node.name[1]),
          id: jsxAttribute(node, 'id'),
          text: nodeText(node).trim(),
        });
        return;
      }
    }
    node.children?.forEach(walk);
  };
  walk(tree);
  return found;
}

function setId(node, id) {
  if (JSX_ELEMENT.has(node.type)) {
    node.attributes = [
      ...(node.attributes || []),
      { type: 'mdxJsxAttribute', name: 'id', value: id },
    ];
  } else {
    node.data = node.data || {};
    node.data.hProperties = { ...node.data.hProperties, id };
  }
}

function uniqueId(base, used) {
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * Remark plugin. Pass the same `state` for every chunk of one page.
 * @param {{ state: ReturnType<typeof createTocState> }} options
 */
export function remarkTocHeadings({ state }) {
  return (tree) => {
    const found = collectHeadings(tree);
    // Existing ids are taken before any are generated, as in assignHeadingIds.
    for (const heading of found) if (heading.id) state.used.add(heading.id);
    // h2s are named before h3s so a repeated name never moves an h2's anchor:
    // most pages only list h2s, which the browser named on their own.
    for (const level of [2, 3]) {
      for (const heading of found) {
        if (heading.level !== level || heading.id) continue;
        const base = headingAnchorId(heading.text) || `section-${state.used.size + 1}`;
        heading.id = uniqueId(base, state.used);
        state.used.add(heading.id);
        setId(heading.node, heading.id);
      }
    }
    for (const { id, text, level } of found) {
      if (id && text) state.headings.push({ id, text, level });
    }
  };
}
