/**
 * Pure helpers for scripts/menu-path-audit.mjs, which compares the <MenuPath>
 * blocks in each translated MDX file with the English source.
 *
 * Crowdin keeps every <MenuPath> in a translated file, in the same order as the
 * English file, so the Nth block in content/es/x.mdx is the translation of the
 * Nth block in content/en/x.mdx. That lets us pair them without any IDs and ask
 * two questions:
 *
 *  - leftovers: which steps are still in English?
 *  - consistency: is the same English label (say iPhone "Settings") rendered
 *    the same way everywhere in a locale?
 *
 * It also lists every bold label in the English source as a glossary seed.
 */

import { parsePlatformHeader, splitOnChevron } from '../../lib/menu-path.js';

const MENU_PATH_RE = /<MenuPath\b[^>]*>([\s\S]*?)<\/MenuPath>/g;
// A leading italic run like "*iPhone:*" or "*En iPhone :*". Single asterisks,
// so "**Settings**" at the start is not taken for a header.
const HEADER_RE = /^\s*\*(?!\*)([^*]+?)\s*[:：]\s*\*(?!\*)\s*/;
const BOLD_RE = /\*\*(.+?)\*\*/g;

// Names that stay the same in every language, so an identical step is not a
// leftover. Compared case-insensitively against a whole step or bold label.
export const SAME_IN_EVERY_LANGUAGE = new Set(
  [
    '@',
    'App Store',
    'Apple Intelligence',
    'Bluetooth',
    'Brave',
    'Chrome',
    'FileVault',
    'Finder',
    'Firefox',
    'Gemini',
    'Google',
    'IVPN',
    'Realtor.com',
    'Recall',
    'OK',
    'Signal',
    'Signal Desktop',
    'Siri',
    'Time Machine',
    'WhatsApp',
    'Wi-Fi',
    'Windows Update',
  ].map((s) => s.toLowerCase()),
);

// Words the locale itself spells the same as English, so a match is not a
// leftover. This is a fact about the language, not about any menu: whether
// the real UI uses that word still needs checking against the platform.
export const SAME_IN_LOCALE = {
  de: ['Account', 'Apps', 'Audio', 'Start', 'Tracking', 'Video'],
  es: ['Apps', 'Audio', 'Chats', 'General', 'No', 'Video'],
  fr: ['Apps', 'Audio', 'Documents', 'Images', 'Notifications', 'Options', 'Photos'],
  it: ['Account', 'Audio', 'Chat', 'No', 'Password', 'Privacy', 'Start', 'Video'],
};
const sameInLocale = Object.fromEntries(
  Object.entries(SAME_IN_LOCALE).map(([l, words]) => [
    l,
    new Set(words.map((w) => w.toLowerCase())),
  ]),
);

// Apps whose own menus a path walks through. Used only to label context, so
// "Settings" inside Signal is not lumped in with the phone's Settings app.
const APPS = ['Signal', 'WhatsApp', 'Brave', 'Firefox', 'Chrome'];

// Bold text starting with one of these is an instruction, not a label the
// reader will see on screen, so a translator cannot match it to the real UI.
const ACTION_START_RE =
  /^(disable|enable|turn on|turn off|select|uncheck|tap|open|set|clear|delete|block)\b/i;

/** Strip Markdown emphasis and surrounding whitespace from one step. */
export function plainText(s) {
  return s.replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Parse every <MenuPath> in an MDX string.
 * Each result: { header, platform, body, steps, labels }.
 */
export function parseMenuPaths(mdx) {
  const out = [];
  for (const m of mdx.matchAll(MENU_PATH_RE)) {
    const inner = m[1];
    const hm = inner.match(HEADER_RE);
    const header = hm ? hm[1].trim() : null;
    const body = hm ? inner.slice(hm[0].length) : inner;
    const platform = header ? (parsePlatformHeader(header)?.key ?? header) : null;
    out.push({
      header,
      platform,
      body: body.trim(),
      steps: splitOnChevron(body).map(plainText).filter(Boolean),
      labels: [...body.matchAll(BOLD_RE)].map((b) => plainText(b[1])).filter(Boolean),
    });
  }
  return out;
}

/**
 * Platform and app a path belongs to, read from the English block. The app
 * counts only when the first step opens it ("Open Signal", "WhatsApp"), so a
 * phone path like Settings > Apps > Signal stays with the phone's labels.
 */
export function contextOf(enPath) {
  const first = enPath.steps[0] ?? '';
  const app = APPS.find((a) => new RegExp(`\\b${a}\\b`).test(first));
  return [enPath.platform, app].filter(Boolean).join(' / ') || 'general';
}

const hasLetters = (s) => /\p{L}/u.test(s);
const isSameEverywhere = (s) => SAME_IN_EVERY_LANGUAGE.has(s.toLowerCase());
const isSameIn = (locale, s) =>
  isSameEverywhere(s) || Boolean(sameInLocale[locale]?.has(s.toLowerCase()));
// Case and apostrophe style do not make two renderings different.
const fold = (s) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'");

/**
 * Compare one locale file's menu paths with the English file's.
 * Returns { pairs, mismatch } where mismatch is set when the block counts
 * differ (pairing would be wrong, so nothing is compared).
 */
export function pairMenuPaths(enMdx, locMdx) {
  const en = parseMenuPaths(enMdx);
  const loc = parseMenuPaths(locMdx);
  if (en.length !== loc.length) {
    return { pairs: [], mismatch: { en: en.length, loc: loc.length } };
  }
  return { pairs: en.map((e, i) => ({ en: e, loc: loc[i], index: i })), mismatch: null };
}

/**
 * Find English left in one paired block of the given locale.
 * Returns null when nothing is left, else
 * { kind: 'untranslated' | 'partial', leftovers: string[] }.
 */
export function findLeftovers({ en, loc }, locale) {
  if (plainText(en.body) === plainText(loc.body)) {
    // A path made only of names (say "**Signal**") is the same in every language.
    const meaningful = en.steps.filter((s) => hasLetters(s) && !isSameEverywhere(s));
    return meaningful.length ? { kind: 'untranslated', leftovers: meaningful } : null;
  }
  const enSteps = new Set(en.steps.map((s) => s.toLowerCase()));
  const enLabels = new Set(en.labels.map((s) => s.toLowerCase()));
  const seen = new Set();
  const leftovers = [];
  for (const s of [...loc.steps, ...loc.labels]) {
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (!hasLetters(s) || isSameIn(locale, s)) continue;
    if (enSteps.has(key) || enLabels.has(key)) leftovers.push(s);
  }
  return leftovers.length ? { kind: 'partial', leftovers } : null;
}

/**
 * Pair the bold labels of a block, in order. Only when both sides have the
 * same number of bold labels; otherwise the translator merged or split steps
 * and a positional pairing would be wrong.
 */
export function pairLabels({ en, loc }) {
  if (en.labels.length !== loc.labels.length) return [];
  return en.labels.map((label, i) => ({ en: label, loc: loc.labels[i] }));
}

/**
 * Add one block's label pairs to a renderings map:
 *   Map<"context\u0000english label", Map<rendering, count>>
 */
export function collectRenderings(renderings, pair) {
  const context = contextOf(pair.en);
  for (const { en, loc } of pairLabels(pair)) {
    if (isSameEverywhere(en)) continue;
    const key = `${context}\u0000${en}`;
    if (!renderings.has(key)) renderings.set(key, new Map());
    const counts = renderings.get(key);
    counts.set(loc, (counts.get(loc) ?? 0) + 1);
  }
  return renderings;
}

/**
 * Labels rendered more than one way in the same context.
 * Variants that differ only in case or apostrophe style count as one.
 */
export function inconsistentLabels(renderings) {
  const out = [];
  for (const [key, counts] of renderings) {
    const byFold = new Map();
    for (const [r, n] of counts) {
      const k = fold(r);
      byFold.set(k, (byFold.get(k) ?? 0) + n);
    }
    if (byFold.size < 2) continue;
    const [context, en] = key.split('\u0000');
    const variants = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    out.push({ context, en, variants });
  }
  return out.sort((a, b) => a.context.localeCompare(b.context) || a.en.localeCompare(b.en));
}

/** True when a bold label reads as an instruction rather than on-screen text. */
export function looksLikeInstruction(label) {
  return ACTION_START_RE.test(label) || /^[a-z]/.test(label);
}

/**
 * Glossary seed rows from every English block: one row per distinct bold
 * label, with where it is used and how often.
 */
export function glossaryRows(enPaths) {
  const rows = new Map();
  for (const p of enPaths) {
    const context = contextOf(p);
    for (const label of p.labels) {
      if (!rows.has(label)) rows.set(label, { term: label, count: 0, contexts: new Set() });
      const row = rows.get(label);
      row.count += 1;
      row.contexts.add(context);
    }
  }
  return [...rows.values()]
    .map((r) => ({
      term: r.term,
      count: r.count,
      contexts: [...r.contexts].sort(),
      sameEverywhere: isSameEverywhere(r.term),
      instruction: looksLikeInstruction(r.term),
    }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));
}

/** Quote one CSV field (RFC 4180). */
export function csvField(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Glossary seed rows whose term is not yet in the Crowdin glossary.
 * `glossaryTerms` is the English text of every glossary term. Names that
 * never change are left out, and so are labels that read as instructions,
 * since those belong in the English source as real on-screen labels first;
 * they come back separately so the caller can mention them.
 */
export function missingTerms(rows, glossaryTerms) {
  const have = new Set(glossaryTerms.map(fold));
  const missing = [];
  const instructions = [];
  for (const row of rows) {
    if (row.sameEverywhere || have.has(fold(row.term))) continue;
    (row.instruction ? instructions : missing).push(row);
  }
  return { missing, instructions };
}
