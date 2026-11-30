import { describe, it, expect } from 'vitest';
import { serializeMdx } from '@/lib/serialize-mdx';
import { createTocState } from '@/lib/mdx-toc-headings';

// The compiled source passes the id as a JSX prop: `id: "notes"`.
const idsIn = (compiled) =>
  [...compiled.compiledSource.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);

describe('remarkTocHeadings (via serializeMdx)', () => {
  it('gives plain ## and ### headings the browser-style id and lists them in order', async () => {
    const toc = createTocState();
    const out = await serializeMdx('## What is Signal?\n\nText.\n\n### Set it up\n', { toc });
    expect(idsIn(out)).toEqual(['what-is-signal', 'set-it-up']);
    expect(toc.headings).toEqual([
      { id: 'what-is-signal', text: 'What is Signal?', level: 2 },
      { id: 'set-it-up', text: 'Set it up', level: 3 },
    ]);
  });

  it('keeps {#id} markers and Section slugs, and lists Section titles as h2s', async () => {
    const toc = createTocState();
    await serializeMdx(
      '## Downsides {#downsides}\n\n<Section title="Get started" slug="get-started">\n\nBody\n\n</Section>\n',
      { toc },
    );
    expect(toc.headings).toEqual([
      { id: 'downsides', text: 'Downsides', level: 2 },
      { id: 'get-started', text: 'Get started', level: 2 },
    ]);
  });

  it('does not reuse an id a later heading already has', async () => {
    const toc = createTocState();
    await serializeMdx('## Notes\n\n## Other {#notes}\n', { toc });
    expect(toc.headings.map((h) => h.id)).toEqual(['notes-2', 'notes']);
  });

  it('keeps ids unique across chunks that share one state', async () => {
    const toc = createTocState();
    const intro = await serializeMdx('## Overview\n', { toc });
    const body = await serializeMdx('## Overview\n', { toc });
    expect(idsIn(intro)).toEqual(['overview']);
    expect(idsIn(body)).toEqual(['overview-2']);
  });

  it('names h2s before h3s so a repeated name never moves an h2 anchor', async () => {
    const toc = createTocState();
    await serializeMdx('### Tips\n\n## Tips\n', { toc });
    expect(toc.headings).toEqual([
      { id: 'tips-2', text: 'Tips', level: 3 },
      { id: 'tips', text: 'Tips', level: 2 },
    ]);
  });

  it('uses the visible text of headings with links and code', async () => {
    const toc = createTocState();
    await serializeMdx('## Use [Signal](https://signal.org) with `PIN`\n', { toc });
    expect(toc.headings[0]).toEqual({
      id: 'use-signal-with-pin',
      text: 'Use Signal with PIN',
      level: 2,
    });
  });

  it('leaves headings alone without a toc state', async () => {
    const out = await serializeMdx('## Notes\n');
    expect(idsIn(out)).toEqual([]);
  });
});
