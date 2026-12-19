#!/usr/bin/env node
/**
 * Audit translated <MenuPath> blocks against the English source.
 *
 *   pnpm menu-paths:audit                    report for every locale
 *   pnpm menu-paths:audit --locale es        one locale (repeatable)
 *   pnpm menu-paths:audit --glossary out.csv also write a glossary seed
 *   pnpm menu-paths:audit --json             machine-readable report
 *   pnpm menu-paths:audit --new-terms        labels missing from Crowdin's glossary
 *   pnpm menu-paths:audit --stale-terms      glossary translations due for a recheck
 *
 * Reports, per locale:
 *  - blocks still entirely in English (usually strings Crowdin has not
 *    translated yet)
 *  - English steps or bold labels left inside a translated block
 *  - English labels rendered more than one way in the same platform/app, such
 *    as iPhone "Settings" as both "Ajustes" and "Configuración"
 *
 * The glossary CSV has one row per bold label in the English menu paths, with
 * where it is used and each locale's current renderings. Those renderings are
 * what translators wrote, not checked against the real UI: correct them
 * before importing the file into Crowdin as a glossary.
 *
 * --new-terms reads the glossaries assigned to the Crowdin project and lists
 * the English menu labels none of them has yet, most used first. Run it after
 * merging new menu paths, then add the real localized label for each one.
 *
 * --stale-terms reads the "verified YYYY-MM-DD · <source>" stamp at the start
 * of each translated term's note and lists translations due for another
 * check: older than 365 days (180 for app sources such as Signal and
 * WhatsApp; --max-age <days> overrides both), or checked against an OS major
 * version older than one passed in --current (e.g. --current ios=27,macos=27
 * after a major release). It also lists menu-label concepts whose English
 * label no English menu path uses anymore, so they can be retired.
 *
 * Both Crowdin modes need CROWDIN_PERSONAL_TOKEN and CROWDIN_PROJECT_ID (read
 * from .env).
 *
 * Read-only: it never touches content files or Crowdin. Exit code is 0 even
 * when it finds problems.
 */

try {
  process.loadEnvFile();
} catch {}

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import {
  collectRenderings,
  csvField,
  findLeftovers,
  glossaryRows,
  inconsistentLabels,
  missingTerms,
  pairMenuPaths,
  parseCurrentVersions,
  parseMenuPaths,
  parseStamp,
  staleTerms,
} from './lib/menu-path-audit-core.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT = path.join(ROOT, 'content');

const { values: opts } = parseArgs({
  options: {
    locale: { type: 'string', multiple: true },
    glossary: { type: 'string' },
    json: { type: 'boolean', default: false },
    'new-terms': { type: 'boolean', default: false },
    'stale-terms': { type: 'boolean', default: false },
    current: { type: 'string' },
    'max-age': { type: 'string' },
    limit: { type: 'string', default: '15' },
  },
});

function mdxFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...mdxFiles(p));
    else if (entry.name.endsWith('.mdx')) out.push(p);
  }
  return out;
}

const enDir = path.join(CONTENT, 'en');
const enFiles = mdxFiles(enDir)
  .map((f) => ({ rel: path.relative(enDir, f), text: fs.readFileSync(f, 'utf8') }))
  .filter((f) => f.text.includes('<MenuPath'));

async function crowdinGet(apiPath) {
  const res = await fetch(`https://api.crowdin.com/api/v2${apiPath}`, {
    headers: { Authorization: `Bearer ${process.env.CROWDIN_PERSONAL_TOKEN}` },
  });
  if (!res.ok) throw new Error(`Crowdin API ${res.status} on ${apiPath.split('?')[0]}`);
  return res.json();
}

// Every term in the glossaries assigned to the project, optionally one language.
async function glossaryTerms(languageId) {
  const projectId = process.env.CROWDIN_PROJECT_ID;
  if (!projectId || !process.env.CROWDIN_PERSONAL_TOKEN) {
    throw new Error('Set CROWDIN_PERSONAL_TOKEN and CROWDIN_PROJECT_ID (in .env)');
  }
  const project = (await crowdinGet(`/projects/${projectId}`)).data;
  const ids = new Set([...(project.assignedGlossaries ?? []), project.defaultGlossaryId]);
  ids.delete(undefined);
  ids.delete(null);
  if (ids.size === 0) throw new Error('No glossary is assigned to the Crowdin project');
  const lang = languageId ? `&languageId=${encodeURIComponent(languageId)}` : '';
  const terms = [];
  for (const id of ids) {
    const limit = 500;
    for (let offset = 0; ; offset += limit) {
      const page = await crowdinGet(
        `/glossaries/${id}/terms?limit=${limit}&offset=${offset}${lang}`,
      );
      // conceptId is per glossary, so key it by glossary too.
      terms.push(...page.data.map((t) => ({ ...t.data, conceptId: `${id}:${t.data.conceptId}` })));
      if (page.data.length < limit) break;
    }
  }
  return { ids: [...ids], terms };
}

// process.exit() can cut off output still queued for a pipe, so wait for it.
async function exitAfterFlush() {
  await new Promise((resolve) => process.stdout.write('', resolve));
  process.exit(0);
}

const enRows = () => glossaryRows(enFiles.flatMap((f) => parseMenuPaths(f.text)));

if (opts['stale-terms']) {
  const current = parseCurrentVersions(opts.current);
  const maxAge = opts['max-age'];
  if (maxAge !== undefined && !/^\d+$/.test(maxAge)) {
    throw new Error('--max-age takes a whole number of days');
  }
  const maxAgeDays = maxAge === undefined ? undefined : Number(maxAge);
  // Local date, the same calendar the stamps were written in.
  const today = new Date().toLocaleDateString('en-CA');
  const { ids, terms } = await glossaryTerms();
  const stampedPlatforms = new Set(terms.map((t) => parseStamp(t.note)?.platform).filter(Boolean));
  for (const platform of Object.keys(current)) {
    if (!stampedPlatforms.has(platform)) {
      console.error(
        `Warning: no term is stamped with platform "${platform}" (have: ${[...stampedPlatforms].sort().join(', ')})`,
      );
    }
  }
  const labels = enRows().map((r) => r.term);
  const { due, retired, unstamped } = staleTerms(terms, labels, { today, current, maxAgeDays });
  if (opts.json) {
    console.log(JSON.stringify({ glossaries: ids, due, retired, unstamped }, null, 2));
  } else {
    console.log(`Glossary ${ids.join(', ')}: ${terms.length} terms, checked on ${today}`);
    console.log(`\n${due.length} translations are due for another check:`);
    for (const d of due) console.log(`  ${d.en} [${d.languageId}] ${d.text}: ${d.reason}`);
    console.log(`\n${retired.length} menu-label concepts no English menu path uses anymore:`);
    for (const r of retired) console.log(`  ${r}`);
    if (unstamped) {
      console.log(
        `\n${unstamped} menu-label translations have no "verified" stamp (added by hand?).`,
      );
    }
  }
  await exitAfterFlush();
}

if (opts['new-terms']) {
  const { ids, terms: enTerms } = await glossaryTerms('en');
  const terms = enTerms.map((t) => t.text);
  const { missing, instructions } = missingTerms(enRows(), terms);
  if (opts.json) {
    console.log(JSON.stringify({ glossaries: ids, missing, instructions }, null, 2));
  } else {
    console.log(`Glossary ${ids.join(', ')}: ${terms.length} English terms`);
    console.log(`${missing.length} menu labels are not in it yet, most used first:\n`);
    for (const r of missing) {
      console.log(`${String(r.count).padStart(4)}  ${r.term}  (${r.contexts.join(', ')})`);
    }
    if (instructions.length) {
      console.log(
        `\n${instructions.length} more bold labels read as instructions rather than on-screen text.`,
      );
      console.log('Fix those in the English source first:');
      for (const r of instructions) console.log(`      ${r.term}`);
    }
  }
  await exitAfterFlush();
}

const allLocales = fs
  .readdirSync(CONTENT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && /^[a-z]{2}$/.test(d.name) && d.name !== 'en')
  .map((d) => d.name)
  .sort();
const locales = opts.locale?.length ? opts.locale : allLocales;
for (const l of locales) {
  if (!allLocales.includes(l)) {
    console.error(`No content/${l}/ folder. Known locales: ${allLocales.join(', ')}`);
    process.exit(1);
  }
}

const report = {};
const renderingsByLocale = {};

for (const locale of locales) {
  const r = {
    blocks: 0,
    untranslated: [],
    partial: [],
    missingFiles: [],
    mismatchedFiles: [],
    inconsistent: [],
  };
  const renderings = new Map();
  for (const { rel, text } of enFiles) {
    const locPath = path.join(CONTENT, locale, rel);
    if (!fs.existsSync(locPath)) {
      r.missingFiles.push(rel);
      continue;
    }
    const { pairs, mismatch } = pairMenuPaths(text, fs.readFileSync(locPath, 'utf8'));
    if (mismatch) {
      r.mismatchedFiles.push({ file: rel, ...mismatch });
      continue;
    }
    for (const pair of pairs) {
      r.blocks += 1;
      const found = findLeftovers(pair, locale);
      if (found) {
        r[found.kind].push({ file: rel, block: pair.index + 1, leftovers: found.leftovers });
      }
      // Only translated blocks say anything about how a label is rendered.
      if (found?.kind !== 'untranslated') collectRenderings(renderings, pair);
    }
  }
  r.inconsistent = inconsistentLabels(renderings);
  report[locale] = r;
  renderingsByLocale[locale] = renderings;
}

if (opts.glossary) {
  const enPaths = enFiles.flatMap((f) => parseMenuPaths(f.text));
  const rows = glossaryRows(enPaths);
  const header = ['Term', 'Description', 'Count', ...locales.map((l) => `current_${l}`)];
  const lines = [header.map(csvField).join(',')];
  for (const row of rows) {
    const notes = [`Used in: ${row.contexts.join(', ')}`];
    if (row.sameEverywhere) notes.push('Name; keep as is');
    if (row.instruction) notes.push('Reads as an instruction, not on-screen text');
    const current = locales.map((l) => {
      const merged = new Map();
      for (const [key, counts] of renderingsByLocale[l]) {
        if (key.split('\u0000')[1] !== row.term) continue;
        for (const [v, n] of counts) merged.set(v, (merged.get(v) ?? 0) + n);
      }
      return [...merged.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([v]) => v)
        .join(' | ');
    });
    lines.push([row.term, notes.join('. '), row.count, ...current].map(csvField).join(','));
  }
  fs.writeFileSync(opts.glossary, `${lines.join('\n')}\n`);
}

if (opts.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const limit = Number(opts.limit) || 15;
  console.log(`English source: ${enFiles.length} files with menu paths\n`);
  console.log('locale  blocks  untranslated  partial  inconsistent labels');
  for (const [l, r] of Object.entries(report)) {
    console.log(
      `${l.padEnd(8)}${String(r.blocks).padStart(6)}${String(r.untranslated.length).padStart(14)}${String(r.partial.length).padStart(9)}${String(r.inconsistent.length).padStart(21)}`,
    );
  }
  for (const [l, r] of Object.entries(report)) {
    console.log(`\n=== ${l} ===`);
    if (r.missingFiles.length) console.log(`Missing files: ${r.missingFiles.join(', ')}`);
    for (const m of r.mismatchedFiles) {
      console.log(`Block count differs, skipped: ${m.file} (en ${m.en}, ${l} ${m.loc})`);
    }
    if (r.untranslated.length) {
      const files = [...new Set(r.untranslated.map((u) => u.file))];
      console.log(`Untranslated blocks: ${r.untranslated.length} in ${files.length} files`);
      for (const f of files.slice(0, limit)) console.log(`  ${f}`);
      if (files.length > limit) console.log(`  ... ${files.length - limit} more`);
    }
    if (r.partial.length) {
      console.log(`English left in translated blocks:`);
      for (const p of r.partial.slice(0, limit)) {
        console.log(`  ${p.file} #${p.block}: ${p.leftovers.join(' | ')}`);
      }
      if (r.partial.length > limit) console.log(`  ... ${r.partial.length - limit} more`);
    }
    if (r.inconsistent.length) {
      console.log(`Labels rendered more than one way:`);
      for (const i of r.inconsistent.slice(0, limit)) {
        const v = i.variants.map(([t, n]) => `${t} (${n})`).join(', ');
        console.log(`  [${i.context}] ${i.en}: ${v}`);
      }
      if (r.inconsistent.length > limit) console.log(`  ... ${r.inconsistent.length - limit} more`);
    }
  }
  if (opts.glossary) console.log(`\nGlossary seed written to ${opts.glossary}`);
}
