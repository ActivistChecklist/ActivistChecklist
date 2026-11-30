import { serialize } from 'next-mdx-remote/serialize';
import { mdxOptions } from './mdx-options';
import { applyHeadingIds } from './mdx-heading-ids';
import { remarkTocHeadings } from './mdx-toc-headings';

/**
 * Serialize MDX content for next-mdx-remote using our shared options.
 *
 * Prefer this over calling `serialize(source, mdxOptions)` directly: it also
 * applies the `{#custom-id}` heading-id preprocessing so custom heading anchors
 * work everywhere content is rendered (guides, pages, checklist items, preview).
 *
 * Pass `toc` (from createTocState in lib/mdx-toc-headings.js) for the chunks of
 * a page's own body: their h2/h3 headings get ids and are collected into
 * `toc.headings` for the "On this page" list.
 */
export function serializeMdx(source, { toc } = {}) {
  if (!toc) return serialize(applyHeadingIds(source), mdxOptions);
  return serialize(applyHeadingIds(source), {
    ...mdxOptions,
    mdxOptions: {
      ...mdxOptions.mdxOptions,
      remarkPlugins: [...mdxOptions.mdxOptions.remarkPlugins, [remarkTocHeadings, { state: toc }]],
    },
  });
}
