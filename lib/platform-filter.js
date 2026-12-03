/**
 * Platform filtering for checklist items.
 *
 * A guide can show an item with only one platform's details:
 *   <ChecklistItem slug="ad-id" platform="android" />
 *
 * Item bodies don't need new markup for this. At compile time,
 * remarkPlatformBlocks finds the blocks that are already labelled for one
 * platform and marks them:
 *
 *   - <MenuPath> whose italic header names a platform ("*iPhone:*", "*On Android:*")
 *   - an italic-only note right after such a MenuPath ("*This setting is different...*")
 *   - <HowTo> / <Collapsible> whose title names exactly one platform
 *     ("How to review location permissions on iPhone", "(iPhone only)")
 *   - a paragraph or list item that leads with a platform label
 *     ("**iPhone locking tip:**", "***Android***", "For iPhone:")
 *   - a paragraph or list item that opens with "(Android-only)" / "(iPhone only)"
 *
 * Inside a container (an Alert, a HowTo, a list item), the blocks after a
 * platform lead-in belong to it until the next one, so an Alert that starts
 * with "**iPhone locking tip:**" is hidden as a whole. At the top level of an
 * item body, a lead-in only marks its own paragraph.
 *
 * Prose the rules can't see can be wrapped by hand:
 *   <PlatformOnly platform="iphone">...</PlatformOnly>
 *
 * The rendered markers are read by <PlatformOnly> (and the `li` override in
 * lib/mdx-components.js), which hide themselves when the surrounding checklist
 * item has a different `platform`.
 */

export const PLATFORMS = ['iphone', 'android', 'mac', 'windows'];

const PLATFORM_WORDS = [
  { key: 'iphone', re: /\biphones?\b|\bios\b/i },
  { key: 'android', re: /\bandroids?\b/i },
  { key: 'mac', re: /\bmacs?\b|\bmacos\b|\bmac\s*os\b/i },
  { key: 'windows', re: /\bwindows\b/i },
];

/** Platforms named anywhere in a string, in PLATFORMS order. */
export function platformsIn(text) {
  if (typeof text !== 'string') return [];
  return PLATFORM_WORDS.filter((p) => p.re.test(text)).map((p) => p.key);
}

/** The one platform a string names, or null when it names none or several. */
export function singlePlatformIn(text) {
  const found = platformsIn(text);
  return found.length === 1 ? found[0] : null;
}

// "iPhone", "On Android", "For iPhone", "iPhone locking tip", "Android (Pixel)"
const LABEL_RE = /^(?:on\s+|for\s+)?(?:an?\s+)?(iphones?|android|macos|mac\s*os|mac|windows)\b/i;

/**
 * Platform of a short lead-in label such as "iPhone locking tip:" or
 * "On Android". The platform has to come first, so "Disable Siri on iPhone:"
 * or "Note:" don't count.
 */
export function platformOfLabel(label) {
  if (typeof label !== 'string') return null;
  const trimmed = label.trim().replace(/:$/, '').trim();
  if (!trimmed || trimmed.length > 40) return null;
  const m = trimmed.match(LABEL_RE);
  return m ? singlePlatformIn(m[1]) : null;
}

const ONLY_RE = /\((iphones?|android|mac|macos|windows)[\s-]only\)/i;

/** "(Android-only)" or "(iPhone only)" near the start of a block. */
function platformOfOnlyMarker(text) {
  const m = text.slice(0, 80).match(ONLY_RE);
  return m ? singlePlatformIn(m[1]) : null;
}

/** Whether a checklist item filtered to `filter` should hide a block marked `blockPlatform`. */
export function isHiddenForPlatform(blockPlatform, filter) {
  // "all" is the Keystatic default for <ChecklistItem platform>
  if (!filter || filter === 'all' || !blockPlatform) return false;
  return blockPlatform !== filter;
}

// ─── mdast helpers ────────────────────────────────────────────

function textOf(node) {
  if (!node) return '';
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? '';
  if (Array.isArray(node.children)) return node.children.map(textOf).join('');
  return '';
}

function isJsx(node, name) {
  return (
    (node?.type === 'mdxJsxFlowElement' || node?.type === 'mdxJsxTextElement') &&
    (name ? node.name === name : true)
  );
}

function attr(node, name) {
  const a = node.attributes?.find((x) => x.type === 'mdxJsxAttribute' && x.name === name);
  if (!a) return undefined;
  if (a.value == null) return true; // bare attribute: <MenuPath inline>
  if (typeof a.value === 'string') return a.value;
  return a.value.value; // expression: inline={false}
}

function isWhitespaceText(node) {
  return node.type === 'text' && !node.value.trim();
}

function inlineChildren(node) {
  // A MenuPath or list item may hold its inline run directly or in a paragraph.
  const kids = (node.children ?? []).filter((c) => !isWhitespaceText(c));
  if (kids.length === 1 && kids[0].type === 'paragraph') return kids[0].children ?? [];
  return kids;
}

function isEmphasisLike(node) {
  return node?.type === 'emphasis' || node?.type === 'strong';
}

/** A paragraph that is nothing but italic text, e.g. "*(You can leave the rest enabled.)*" */
function isItalicNote(node) {
  if (node?.type !== 'paragraph') return false;
  const kids = node.children.filter((c) => !isWhitespaceText(c));
  return kids.length > 0 && kids.every((c) => c.type === 'emphasis');
}

function menuPathPlatform(node) {
  const inline = attr(node, 'inline');
  if (inline === true || inline === 'true') return null;
  const first = inlineChildren(node)[0];
  if (first?.type !== 'emphasis') return null;
  const label = textOf(first).trim();
  return label.endsWith(':') ? platformOfLabel(label) : null;
}

/** Platform a paragraph declares by its lead-in, or null. */
function paragraphPlatform(node) {
  const kids = node.children.filter((c) => !isWhitespaceText(c));
  if (!kids.length) return null;
  const first = kids[0];
  const text = textOf(node);

  if (isEmphasisLike(first)) {
    const lead = textOf(first).trim();
    // "**iPhone locking tip:** ..." or a heading-like "***iPhone***" on its own
    if (lead.endsWith(':') || kids.length === 1) {
      const p = platformOfLabel(lead);
      if (p) return p;
    }
  } else if (first.type === 'text') {
    // "For iPhone: Connect to computer..."
    const m = first.value.trimStart().match(/^([^:]{1,30}):/);
    if (m) {
      const p = platformOfLabel(m[1]);
      if (p) return p;
    }
  }
  return platformOfOnlyMarker(text);
}

/** Platform a block declares by itself, and whether later siblings may inherit it. */
function ownPlatform(node) {
  // Marked by hoisting: it covers itself only, so later siblings don't inherit.
  if (node.platform) return { platform: node.platform, kind: 'block' };
  if (isJsx(node, 'PlatformOnly')) {
    return null; // already marked by hand
  }
  if (isJsx(node, 'MenuPath')) {
    const p = menuPathPlatform(node);
    return p ? { platform: p, kind: 'menupath' } : null;
  }
  if (isJsx(node, 'HowTo') || isJsx(node, 'Collapsible')) {
    const title = attr(node, 'title');
    const p = typeof title === 'string' ? singlePlatformIn(title) : null;
    return p ? { platform: p, kind: 'block' } : null;
  }
  if (node.type === 'paragraph') {
    const p = paragraphPlatform(node);
    return p ? { platform: p, kind: 'lead' } : null;
  }
  return null;
}

const CONTAINER_TYPES = new Set(['list', 'listItem', 'blockquote']);

function isContainer(node) {
  return CONTAINER_TYPES.has(node.type) || isJsx(node);
}

/**
 * Mark blocks under `parent` with `node.platform`. Returns nothing; mutates.
 * Recurses first so a container's children are known before hoisting.
 */
function markChildren(parent, isRoot) {
  let run = null;
  for (const child of parent.children ?? []) {
    if (isWhitespaceText(child)) continue;

    if (isContainer(child) && !isJsx(child, 'PlatformOnly') && !isJsx(child, 'MenuPath')) {
      markChildren(child, false);
      hoist(child);
    }

    const own = ownPlatform(child);
    if (own) {
      child.platform = own.platform;
      run = own.kind === 'block' ? null : own;
      continue;
    }
    if (run?.kind === 'menupath' && isItalicNote(child)) {
      child.platform = run.platform;
      continue;
    }
    if (run?.kind === 'lead' && !isRoot) {
      child.platform = run.platform;
      continue;
    }
    run = null;
  }
}

/** When every child of a container has the same platform, the container has it too. */
function hoist(node) {
  if (node.platform) return;
  const kids = (node.children ?? []).filter((c) => !isWhitespaceText(c));
  if (!kids.length) return;
  const p = kids[0].platform;
  if (p && kids.every((k) => k.platform === p)) {
    node.platform = p;
    kids.forEach((k) => delete k.platform);
  } else if (node.type === 'listItem') {
    // A list item whose opening paragraph is a lead-in belongs to that platform
    // (its nested steps came along through the run).
    const first = kids[0];
    if (first.type === 'paragraph' && first.platform) {
      node.platform = first.platform;
      kids.forEach((k) => delete k.platform);
    }
  }
}

function platformOnlyElement(platform, child) {
  return {
    type: 'mdxJsxFlowElement',
    name: 'PlatformOnly',
    attributes: [{ type: 'mdxJsxAttribute', name: 'platform', value: platform }],
    children: [child],
  };
}

/**
 * Turn `node.platform` marks into rendered markers: list items get a
 * `data-platform` attribute (a wrapper would break the list), everything else
 * is wrapped in <PlatformOnly>.
 */
function applyMarks(parent) {
  if (!parent.children) return;
  parent.children = parent.children.map((child) => {
    applyMarks(child);
    const p = child.platform;
    if (!p) return child;
    delete child.platform;
    if (child.type === 'listItem') {
      child.data = child.data ?? {};
      child.data.hProperties = { ...(child.data.hProperties ?? {}), 'data-platform': p };
      return child;
    }
    return platformOnlyElement(p, child);
  });
}

/** Remark plugin: mark platform-specific blocks (see the header comment). */
export function remarkPlatformBlocks() {
  return (tree) => {
    markChildren(tree, true);
    applyMarks(tree);
  };
}
