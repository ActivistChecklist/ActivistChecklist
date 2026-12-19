import { describe, expect, it } from 'vitest';
import {
  collectRenderings,
  contextOf,
  csvField,
  findLeftovers,
  glossaryRows,
  inconsistentLabels,
  missingTerms,
  parseCurrentVersions,
  parseStamp,
  staleReason,
  staleTerms,
  pairLabels,
  pairMenuPaths,
  parseMenuPaths,
} from '../scripts/lib/menu-path-audit-core.mjs';

const block = (inner, attrs = '') => `<MenuPath${attrs}>${inner}</MenuPath>`;

describe('parseMenuPaths', () => {
  it('reads the platform header, steps and bold labels', () => {
    const [p] = parseMenuPaths(
      `Text ${block('*iPhone:* **Settings** > **Face ID & Passcode** > Turn off **Unlock**')} more`,
    );
    expect(p.header).toBe('iPhone');
    expect(p.platform).toBe('iphone');
    expect(p.steps).toEqual(['Settings', 'Face ID & Passcode', 'Turn off Unlock']);
    expect(p.labels).toEqual(['Settings', 'Face ID & Passcode', 'Unlock']);
  });

  it('does not take a leading bold label for a header', () => {
    const [p] = parseMenuPaths(block('**Settings** > **Privacy**', ' inline'));
    expect(p.header).toBeNull();
    expect(p.labels).toEqual(['Settings', 'Privacy']);
  });

  it('accepts translated headers with a space or full-width colon', () => {
    const [fr, ja] = parseMenuPaths(
      block('*Sur iPhone :* **Réglages**') + block('*iPhone：* **設定**＞**プライバシー**'),
    );
    expect(fr.header).toBe('Sur iPhone');
    expect(ja.header).toBe('iPhone');
    expect(ja.steps).toEqual(['設定', 'プライバシー']);
  });
});

describe('pairMenuPaths', () => {
  it('pairs blocks by position', () => {
    const { pairs, mismatch } = pairMenuPaths(block('a') + block('b'), block('x') + block('y'));
    expect(mismatch).toBeNull();
    expect(pairs.map((p) => [p.en.body, p.loc.body])).toEqual([
      ['a', 'x'],
      ['b', 'y'],
    ]);
  });

  it('refuses to pair when the counts differ', () => {
    const { pairs, mismatch } = pairMenuPaths(block('a') + block('b'), block('x'));
    expect(pairs).toEqual([]);
    expect(mismatch).toEqual({ en: 2, loc: 1 });
  });
});

const pairOf = (en, loc) => pairMenuPaths(block(en), block(loc)).pairs[0];

describe('findLeftovers', () => {
  it('reports a block that is still entirely English', () => {
    expect(
      findLeftovers(pairOf('**Settings** > **Privacy**', '**Settings** > **Privacy**')),
    ).toEqual({ kind: 'untranslated', leftovers: ['Settings', 'Privacy'] });
  });

  it('ignores a block made only of names that never change', () => {
    expect(findLeftovers(pairOf('Open **Signal**', 'Open **Signal**'))).toEqual({
      kind: 'untranslated',
      leftovers: ['Open Signal'],
    });
    expect(findLeftovers(pairOf('**Signal**', '**Signal**'))).toBeNull();
  });

  it('reports English labels left inside a translated block', () => {
    expect(
      findLeftovers(
        pairOf(
          '*Mac:* **System Settings** > **Notifications** > **Signal**',
          '*Mac:* **Systemeinstellungen** > **Notifications** > **Signal**',
        ),
      ),
    ).toEqual({ kind: 'partial', leftovers: ['Notifications'] });
  });

  it('is case-insensitive and skips names and symbols', () => {
    expect(
      findLeftovers(pairOf('**Wi-Fi** > **Advanced** > **@**', '**Wi-Fi** > **advanced** > **@**')),
    ).toEqual({ kind: 'partial', leftovers: ['advanced'] });
  });

  it('accepts words the locale spells the same as English', () => {
    const pair = pairOf('**Settings** > **Notifications**', '**Réglages** > **Notifications**');
    expect(findLeftovers(pair, 'fr')).toBeNull();
    expect(findLeftovers(pair, 'es')).toEqual({ kind: 'partial', leftovers: ['Notifications'] });
  });

  it('returns null for a fully translated block', () => {
    expect(
      findLeftovers(pairOf('**Settings** > **Privacy**', '**Ajustes** > **Privacidad**')),
    ).toBeNull();
  });
});

describe('pairLabels', () => {
  it('pairs bold labels in order when the counts match', () => {
    expect(
      pairLabels(pairOf('**Settings** > **Privacy**', '**Ajustes** > **Privacidad**')),
    ).toEqual([
      { en: 'Settings', loc: 'Ajustes' },
      { en: 'Privacy', loc: 'Privacidad' },
    ]);
  });

  it('pairs nothing when the translator merged steps', () => {
    expect(pairLabels(pairOf('**Settings** > **Privacy**', '**Ajustes de privacidad**'))).toEqual(
      [],
    );
  });
});

describe('inconsistentLabels', () => {
  it('finds a label rendered two ways in the same context', () => {
    const r = new Map();
    collectRenderings(
      r,
      pairOf('*iPhone:* **Settings** > **Privacy**', '*iPhone:* **Ajustes** > **Privacidad**'),
    );
    collectRenderings(
      r,
      pairOf(
        '*iPhone:* **Settings** > **Privacy**',
        '*iPhone:* **Configuración** > **Privacidad**',
      ),
    );
    collectRenderings(r, pairOf('*iPhone:* **Settings**', '*iPhone:* **Ajustes**'));
    expect(inconsistentLabels(r)).toEqual([
      {
        context: 'iphone',
        en: 'Settings',
        variants: [
          ['Ajustes', 2],
          ['Configuración', 1],
        ],
      },
    ]);
  });

  it('keeps contexts apart and ignores case-only differences', () => {
    const r = new Map();
    collectRenderings(r, pairOf('*iPhone:* **Settings**', '*iPhone:* **Ajustes**'));
    collectRenderings(r, pairOf('*Android:* **Settings**', '*Android:* **Configuración**'));
    collectRenderings(r, pairOf('*iPhone:* **Settings**', '*iPhone:* **ajustes**'));
    collectRenderings(r, pairOf('*Android:* **Screen**', '*Android:* **l\u2019écran**'));
    collectRenderings(r, pairOf('*Android:* **Screen**', "*Android:* **l'écran**"));
    expect(inconsistentLabels(r)).toEqual([]);
  });
});

describe('contextOf', () => {
  it('combines platform and app, and falls back to general', () => {
    const [a, b, c] = parseMenuPaths(
      block('*Android:* Open Signal > **Settings**') +
        block('Open WhatsApp > **Settings**') +
        block('**Settings**'),
    );
    expect(contextOf(a)).toBe('android / Signal');
    expect(contextOf(b)).toBe('WhatsApp');
    expect(contextOf(c)).toBe('general');
  });

  it('does not tie a phone settings path to an app it passes through', () => {
    const [p] = parseMenuPaths(block('*iPhone:* **Settings** > **Apps** > **Signal**'));
    expect(contextOf(p)).toBe('iphone');
  });
});

describe('glossaryRows', () => {
  it('counts labels, lists contexts and flags instructions', () => {
    const rows = glossaryRows(
      parseMenuPaths(
        block('*iPhone:* **Settings** > **Disable iPhone Unlock**') +
          block('*Android:* **Settings** > **5 times**') +
          block('Open **Signal**'),
      ),
    );
    expect(rows[0]).toEqual({
      term: 'Settings',
      count: 2,
      contexts: ['android', 'iphone'],
      sameEverywhere: false,
      instruction: false,
    });
    const byTerm = Object.fromEntries(rows.map((r) => [r.term, r]));
    expect(byTerm['Disable iPhone Unlock'].instruction).toBe(true);
    expect(byTerm['5 times'].instruction).toBe(false);
    expect(byTerm.Signal.sameEverywhere).toBe(true);
  });
});

describe('csvField', () => {
  it('quotes only when needed', () => {
    expect(csvField('Settings')).toBe('Settings');
    expect(csvField('a, b')).toBe('"a, b"');
    expect(csvField('Select "Never"')).toBe('"Select ""Never"""');
  });
});

describe('missingTerms', () => {
  const rows = glossaryRows(
    parseMenuPaths(
      block('*iPhone:* **Settings** > **Screen Lock** > **Disable iPhone Unlock**') +
        block('Open **Signal** > **Privacy**'),
    ),
  );

  it('lists labels the glossary lacks, ignoring case and apostrophe style', () => {
    const { missing, instructions } = missingTerms(rows, ['settings', 'Signal']);
    expect(missing.map((r) => r.term)).toEqual(['Privacy', 'Screen Lock']);
    expect(instructions.map((r) => r.term)).toEqual(['Disable iPhone Unlock']);
  });

  it('skips names even when the glossary is empty', () => {
    const { missing } = missingTerms(rows, []);
    expect(missing.map((r) => r.term)).not.toContain('Signal');
  });
});

describe('parseStamp', () => {
  it('reads the date and an OS version', () => {
    expect(parseStamp('verified 2026-12-18 · ios 26. Latin America: Configuración')).toEqual({
      date: '2026-12-18',
      source: 'ios 26',
      platform: 'ios',
      major: 26,
    });
  });

  it('reads a source with no version', () => {
    expect(
      parseStamp('verified 2026-12-18 · signal app strings (SETTINGS_PINS_ITEM)'),
    ).toMatchObject({
      source: 'signal app strings (SETTINGS_PINS_ITEM)',
      platform: null,
      major: null,
    });
  });

  it('returns null for notes without a stamp', () => {
    expect(parseStamp('Keep the English word "Cops".')).toBeNull();
    expect(parseStamp(null)).toBeNull();
  });
});

describe('parseCurrentVersions', () => {
  it('parses platform=major pairs', () => {
    expect(parseCurrentVersions('ios=27,macos=27')).toEqual({ ios: 27, macos: 27 });
    expect(parseCurrentVersions(undefined)).toEqual({});
  });

  it('rejects a malformed pair', () => {
    expect(() => parseCurrentVersions('ios27')).toThrow(/Bad --current/);
  });
});

describe('staleReason', () => {
  const today = '2027-01-01';

  it('flags a term checked against an older OS major', () => {
    const stamp = parseStamp('verified 2026-12-18 · ios 26');
    expect(staleReason(stamp, { today, current: { ios: 27 } })).toMatch(/ios 26, current is 27/);
    expect(staleReason(stamp, { today, current: { ios: 26 } })).toBeNull();
  });

  it('gives app sources a shorter default age than OS sources', () => {
    const app = parseStamp('verified 2026-06-01 · whatsapp help center');
    const os = parseStamp('verified 2026-06-01 · android help center');
    expect(staleReason(app, { today })).toMatch(/214 days ago \(limit 180\)/);
    expect(staleReason(os, { today })).toBeNull();
  });

  it('flags a stamp date that is invalid or in the future', () => {
    expect(staleReason(parseStamp('verified 2026-13-01 · ios 26'), { today })).toMatch(
      /not a valid/,
    );
    expect(staleReason(parseStamp('verified 2062-01-01 · ios 26'), { today })).toMatch(
      /not a valid/,
    );
  });

  it('lets --max-age override both defaults', () => {
    const os = parseStamp('verified 2026-06-01 · android help center');
    expect(staleReason(os, { today, maxAgeDays: 30 })).toMatch(/limit 30/);
  });
});

describe('staleTerms', () => {
  const terms = [
    { conceptId: 'g:1', languageId: 'en', text: 'Settings', description: 'Menu label (iphone).' },
    {
      conceptId: 'g:1',
      languageId: 'de',
      text: 'Einstellungen',
      note: 'verified 2026-12-18 · ios 26',
    },
    { conceptId: 'g:1', languageId: 'fr', text: 'Réglages', note: 'added by a translator' },
    { conceptId: 'g:2', languageId: 'en', text: 'Old Label', description: 'Menu label (android).' },
    { conceptId: 'g:3', languageId: 'en', text: 'the cops', description: 'Informal term' },
  ];

  it('lists due translations, retired menu labels and unstamped ones', () => {
    const out = staleTerms(terms, ['Settings'], { today: '2027-01-01', current: { ios: 27 } });
    expect(out.due).toEqual([
      {
        en: 'Settings',
        languageId: 'de',
        text: 'Einstellungen',
        reason: expect.stringMatching(/current is 27/),
      },
    ]);
    expect(out.retired).toEqual(['Old Label']);
    expect(out.unstamped).toBe(1);
  });
});
