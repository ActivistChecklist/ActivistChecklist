import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseFrontmatter } from '@/lib/frontmatter.cjs';
import { serialize } from 'next-mdx-remote/serialize';
import { mdxOptions } from '@/lib/mdx-options';
import { isHiddenForPlatform, platformOfLabel, singlePlatformIn } from '@/lib/platform-filter';

// Compiles MDX through the real pipeline and keeps the tree as it is after
// remarkPlatformBlocks, then reads it back the way the page renders it.
async function compileTree(source) {
  let captured;
  const capture = () => (tree) => {
    captured = tree;
  };
  await serialize(source, {
    ...mdxOptions,
    mdxOptions: {
      ...mdxOptions.mdxOptions,
      remarkPlugins: [...mdxOptions.mdxOptions.remarkPlugins, capture],
    },
  });
  return captured;
}

function nodePlatform(node) {
  if (node.type === 'mdxJsxFlowElement' && node.name === 'PlatformOnly') {
    return node.attributes.find((a) => a.name === 'platform')?.value;
  }
  return node.data?.hProperties?.['data-platform'];
}

/** Text a reader sees when the item is filtered to `filter`. */
function visibleText(node, filter) {
  if (isHiddenForPlatform(nodePlatform(node), filter)) return '';
  if (node.type === 'text') return node.value;
  if (node.type === 'mdxJsxFlowElement' && node.name === 'HowTo') {
    const title = node.attributes.find((a) => a.name === 'title')?.value ?? '';
    return `[${title}] ` + (node.children ?? []).map((c) => visibleText(c, filter)).join(' ');
  }
  return (node.children ?? []).map((c) => visibleText(c, filter)).join(' ');
}

async function render(source, filter) {
  return visibleText(await compileTree(source), filter).replace(/\s+/g, ' ');
}

function item(slug) {
  const file = path.join(process.cwd(), 'content/en/checklist-items', `${slug}.mdx`);
  return parseFrontmatter(fs.readFileSync(file, 'utf8')).content;
}

describe('platform labels', () => {
  it('reads a platform from a leading label only', () => {
    expect(platformOfLabel('iPhone:')).toBe('iphone');
    expect(platformOfLabel('On Android:')).toBe('android');
    expect(platformOfLabel('Android (Samsung):')).toBe('android');
    expect(platformOfLabel('iPhone locking tip:')).toBe('iphone');
    expect(platformOfLabel('macOS:')).toBe('mac');
    expect(platformOfLabel('Note:')).toBeNull();
    expect(platformOfLabel('Disable Siri on iPhone:')).toBeNull();
  });

  it('needs exactly one platform in a title', () => {
    expect(singlePlatformIn('How to review location permissions on iPhone')).toBe('iphone');
    expect(singlePlatformIn('How to set up Magic Earth (iPhone or Android)')).toBeNull();
    expect(singlePlatformIn('How to disable advertising ID')).toBeNull();
  });

  it('shows everything without a filter or with "all"', () => {
    expect(isHiddenForPlatform('iphone', undefined)).toBe(false);
    expect(isHiddenForPlatform('iphone', 'all')).toBe(false);
    expect(isHiddenForPlatform(undefined, 'android')).toBe(false);
    expect(isHiddenForPlatform('iphone', 'android')).toBe(true);
    expect(isHiddenForPlatform('android', 'android')).toBe(false);
  });
});

describe('remarkPlatformBlocks', () => {
  it('hides the other MenuPath and the italic note under it', async () => {
    const src = item('ad-id');
    const android = await render(src, 'android');
    expect(android).toContain('Delete advertising ID');
    expect(android).toContain('This setting is different on different phones');
    expect(android).not.toContain('Tracking');
    expect(android).not.toContain('iPhones already have this setting disabled');
    // Prose that mixes both platforms stays
    expect(android).toContain('On Android, it is on by default');

    const all = await render(src, undefined);
    expect(all).toContain('Tracking');
    expect(all).toContain('Delete advertising ID');
  });

  it('hides a HowTo whose title names another platform', async () => {
    const android = await render(item('location'), 'android');
    expect(android).toContain('How to review location permissions on Android');
    expect(android).not.toContain('on iPhone');
    expect(android).not.toContain('Significant Locations');
    // Text after the HowTos is for everyone
    expect(android).toContain('Apps that definitely do NOT need location access');
  });

  it('hides a whole Alert that opens with another platform tip, and keeps a mixed one', async () => {
    const android = await render(item('biometrics'), 'android');
    expect(android).toContain('Android locking tip');
    expect(android).not.toContain('iPhone locking tip');
    // The follow-up paragraphs in the iPhone alert go with it
    expect(android).not.toContain('Test first');
    expect(android).toContain('Android camera tip');
    expect(android).not.toContain('iPhone camera tip');
    // Top-level caveat is untouched
    expect(android).toContain('Caveat:');
  });

  it('follows heading-like platform labels until the next one', async () => {
    const android = await render(item('updates'), 'android');
    expect(android).toContain('Play Store');
    expect(android).not.toContain('App Store');
    expect(android).not.toContain('Windows Update');
    expect(android).toContain('If you prefer to run updates manually');
  });

  it('drops one list item marked (Android-only) without taking its siblings', async () => {
    const src = [
      '* **Enable screen lock:** do this',
      '* **Enable incognito keyboard (Android-only):** do that',
      '* **Disable link previews:** do the other',
    ].join('\n');
    const iphone = await render(src, 'iphone');
    expect(iphone).toContain('Enable screen lock');
    expect(iphone).not.toContain('incognito keyboard');
    expect(iphone).toContain('Disable link previews');
  });

  it('only marks the lead-in paragraph itself at the top level', async () => {
    const src = '**iPhone tip:** Swipe left.\n\nThis paragraph is for everyone.';
    const android = await render(src, 'android');
    expect(android).not.toContain('Swipe left');
    expect(android).toContain('for everyone');
  });

  it('respects a hand-written PlatformOnly wrapper', async () => {
    const src =
      '<PlatformOnly platform="iphone">\n  Apple Maps is good.\n</PlatformOnly>\n\nMagic Earth too.';
    const android = await render(src, 'android');
    expect(android).not.toContain('Apple Maps');
    expect(android).toContain('Magic Earth');
  });

  it('leaves inline menu paths alone', async () => {
    const src = 'Go to <MenuPath inline>*iPhone:* **Settings**</MenuPath> now.';
    expect(await render(src, 'android')).toContain('Settings');
  });

  it('lets a hand-placed PlatformOnly end the run before it', async () => {
    const src = `<HowTo title="How to do it">
  **iPhone:** Tap the iPhone thing.

  <PlatformOnly platform="android">
    Tap the Android thing.
  </PlatformOnly>
</HowTo>`;
    const android = await render(src, 'android');
    expect(android).toContain('Tap the Android thing');
    expect(android).not.toContain('Tap the iPhone thing');
    const iphone = await render(src, 'iphone');
    expect(iphone).toContain('Tap the iPhone thing');
    expect(iphone).not.toContain('Tap the Android thing');
  });

  it('keeps both platforms in a list item that has a paragraph for each', async () => {
    const src = `1. **iPhone:** Tap the iPhone thing.

   **Android:** Tap the Android thing.
2. Step two`;
    const android = await render(src, 'android');
    expect(android).toContain('Tap the Android thing');
    expect(android).not.toContain('Tap the iPhone thing');
    expect(android).toContain('Step two');
    const iphone = await render(src, 'iphone');
    expect(iphone).toContain('Tap the iPhone thing');
    expect(iphone).not.toContain('Tap the Android thing');
  });
});
