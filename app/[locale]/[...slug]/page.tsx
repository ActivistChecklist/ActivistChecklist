// @ts-nocheck
import Link from '@/components/Link';
import { unstable_noStore as noStore } from 'next/cache';
import { draftMode } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import Layout from '@/components/layout/Layout';
import Guide from '@/components/guides/Guide';
import ContentPage from '@/components/pages/Page';
import { ChecklistItemsProvider } from '@/contexts/ChecklistItemsContext';
import { serializeMdx } from '@/lib/serialize-mdx';
import { createTocState } from '@/lib/mdx-toc-headings';
import { firstChecklistSectionSlug, splitGuideBodyForCta } from '@/lib/inline-cta-split';
import {
  getRouteTranslationStatus,
  shouldShowTranslationUnreviewedNotice,
} from '@/lib/crowdin-translation-status';
import {
  getAllGuides,
  getAllPages,
  extractChecklistItems,
  serializeFrontmatter,
} from '@/lib/content';
import { resolveChecklistItem, resolveGuide, resolvePage } from '@/lib/content-draft';
import { getBaseUrl } from '@/lib/utils';
import { getGuideStaleness } from '@/lib/content-staleness';
import { getOgImagePathForSlug } from '@/lib/og-image';
import { LOCALES, DEFAULT_LOCALE } from '@/lib/i18n-config';
import JsonLd from '@/components/JsonLd';
import { buildContentPageGraph, buildHowTo, TOP_GUIDE_SLUGS } from '@/lib/structured-data';
import { getSectionReadMinutes } from '@/lib/section-reads';
import { getRelatedPages } from '@/lib/nav-copy';
import { parseRelatedGuides } from '@/lib/related-guides';

const DEFAULT_DESCRIPTION =
  'Plain language steps for digital security, because protecting yourself helps keep your whole community safer. Built by activists, for activists with field-tested, community-verified guides.';

/**
 * What the auto-generated OG card shows. Cards are English-only (the label and
 * button are English), so every locale uses the English title. Otherwise each
 * locale would ask for its own card and the share image would vary by language
 * while still reading "Read Guide".
 */
async function getOgCard(slug, locale, frontmatter, pageType) {
  if (locale === DEFAULT_LOCALE) return { title: frontmatter?.title, pageType };
  const english =
    pageType === 'guide'
      ? await resolveGuide(slug, DEFAULT_LOCALE)
      : await resolvePage(slug, DEFAULT_LOCALE);
  return { title: english?.frontmatter?.title ?? frontmatter?.title, pageType };
}

/**
 * Resolve the OG image URL for a content page. Used by both generateMetadata
 * (for <meta>/og:image) and the page render path (for JSON-LD Article.image)
 * so the two agree. Precedence: frontmatter.image > frontmatter.imageOverride
 * > auto-generated /images/og/<slug>-<hash>.png for `ogCard`.
 */
function resolveOgImageUrl(frontmatter, slug, baseUrl, ogCard) {
  const rawPageImage = frontmatter?.image || frontmatter?.imageOverride;
  const customOgImage = rawPageImage
    ? rawPageImage.startsWith('http://') || rawPageImage.startsWith('https://')
      ? rawPageImage
      : rawPageImage.startsWith('/')
        ? `${baseUrl}${rawPageImage}`
        : `${baseUrl}/${rawPageImage}`
    : undefined;
  return customOgImage ?? `${baseUrl}${getOgImagePathForSlug(slug, ogCard)}`;
}

/** Frontmatter `tocDepth`: 2 = ## in the left TOC, 3 = ## and ###. Default 2. */
function normalizeTocDepth(value) {
  const n = Number(value);
  if (n === 3) return 3;
  return 2;
}

function buildContentNotices({ locale, isFallback, slug, t }) {
  const notices = [];
  if (isFallback) {
    notices.push({
      id: 'lang-fallback',
      type: 'info',
      message: t('translationFallback.message'),
    });
  }
  if (!isFallback && slug !== 'contribute' && shouldShowTranslationUnreviewedNotice(slug, locale)) {
    const routeStatus = getRouteTranslationStatus(slug, locale);
    const approvalPercent = routeStatus?.approvalPercent != null ? routeStatus.approvalPercent : 0;
    notices.push({
      id: 'translation-unreviewed',
      type: 'warning',
      message: (
        <span className="inline">
          <strong className="font-semibold">{t('pageNotices.translationUnreviewedTitle')}</strong>
          {': '}
          {t.rich('pageNotices.translationUnreviewed', {
            approvalPercent,
            link: (chunks) => (
              <Link href="/contribute/" className="inline">
                {chunks}
              </Link>
            ),
          })}
        </span>
      ),
    });
  }
  return notices;
}

export async function generateStaticParams() {
  // Return slugs for all locales — the parent [locale] layout handles the locale segment
  const allParams = [];
  for (const loc of Object.keys(LOCALES)) {
    const guides = getAllGuides(loc);
    const pages = getAllPages(loc);
    allParams.push(
      ...guides.map((g) => ({ slug: [g.frontmatter.slug || g.slug] })),
      ...pages.map((p) => ({ slug: [p.frontmatter.slug || p.slug] })),
    );
  }
  // Deduplicate by slug
  const seen = new Set();
  return allParams.filter((p) => {
    const key = p.slug.join('/');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function generateMetadata({ params }) {
  const { locale, slug: slugParts } = await params;
  const slug = slugParts?.join('/') || '';
  if ((await draftMode()).isEnabled) {
    noStore();
  }
  const baseUrl = getBaseUrl();

  const guide = await resolveGuide(slug, locale);
  const content = guide || (await resolvePage(slug, locale));
  if (!content) return {};

  const { frontmatter } = content;
  // seoTitle: full <title> override when set. Otherwise fall back to the
  // suffixed pattern that's been the site default.
  const pageTitle = frontmatter?.seoTitle
    ? frontmatter.seoTitle
    : frontmatter?.title
      ? `${frontmatter.title} | Digital Security Checklists for Activists`
      : 'Digital Security Checklists for Activists';
  const pageDescription =
    frontmatter?.seoDescription ||
    frontmatter?.excerpt ||
    frontmatter?.summary ||
    frontmatter?.description ||
    DEFAULT_DESCRIPTION;
  const ogCard = await getOgCard(slug, locale, frontmatter, guide ? 'guide' : 'page');
  const ogImageUrl = resolveOgImageUrl(frontmatter, slug, baseUrl, ogCard);

  const hrefLangLocales = Object.keys(LOCALES);
  const alternates = {};
  hrefLangLocales.forEach((loc) => {
    alternates[loc] = loc === DEFAULT_LOCALE ? `${baseUrl}/${slug}/` : `${baseUrl}/${loc}/${slug}/`;
  });

  const canonical =
    locale === DEFAULT_LOCALE ? `${baseUrl}/${slug}/` : `${baseUrl}/${locale}/${slug}/`;

  return {
    title: pageTitle,
    description: pageDescription,
    alternates: {
      canonical,
      languages: alternates,
    },
    openGraph: {
      title: pageTitle,
      description: pageDescription,
      url: canonical,
      type: 'article',
      siteName: 'Activist Checklist',
      images: [ogImageUrl],
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle,
      description: pageDescription,
      images: [ogImageUrl],
    },
  };
}

export default async function SlugPage({ params }) {
  const { locale, slug: slugParts } = await params;
  setRequestLocale(locale);
  const slug = slugParts?.join('/') || '';
  const isDraft = (await draftMode()).isEnabled;
  if (isDraft) {
    noStore();
  }

  const t = await getTranslations();
  const baseUrl = getBaseUrl();

  // ── Try guide ──────────────────────────────────────────────
  const guide = await resolveGuide(slug, locale);
  if (guide) {
    const { frontmatter, content, isFallback } = guide;
    const firstSectionIndex = content.indexOf('<Section');
    const introContent =
      firstSectionIndex === -1 ? content : content.slice(0, firstSectionIndex).trim();
    const sectionContent = firstSectionIndex === -1 ? '' : content.slice(firstSectionIndex).trim();

    // One state for the whole body, in page order, so heading ids stay unique
    // and toc.headings lists them as they appear (see lib/mdx-toc-headings.js).
    const toc = createTocState();
    const serializedIntro = introContent ? await serializeMdx(introContent, { toc }) : null;

    // Split body around the auto-inserted inline CTA. Suppressed when the
    // guide frontmatter opts out or the body already contains a manual <InlineCta />.
    const hideInlineCta = frontmatter?.hideInlineCta === true;
    const { beforeCta, afterCta, didSplit } = hideInlineCta
      ? { beforeCta: sectionContent, afterCta: '', didSplit: false }
      : splitGuideBodyForCta(sectionContent);
    const checklistAnchor = firstChecklistSectionSlug(sectionContent);
    const serializedBodyBeforeCta = beforeCta ? await serializeMdx(beforeCta, { toc }) : null;
    const serializedBodyAfterCta = afterCta ? await serializeMdx(afterCta, { toc }) : null;
    const showInlineCta = didSplit && !hideInlineCta;

    // Resolve all referenced checklist items
    const itemSlugs = extractChecklistItems(content);
    const checklistItems = {};
    // Raw items kept alongside serialized ones so HowTo JSON-LD can use the
    // pre-MDX body (HowToStep.text wants plain text, not a serialized bundle).
    const rawChecklistItems = {};
    await Promise.all(
      itemSlugs.map(async (itemSlug) => {
        const item = await resolveChecklistItem(itemSlug, locale);
        if (item) {
          try {
            const serializedItemBody = await serializeMdx(item.content);
            checklistItems[itemSlug] = {
              frontmatter: serializeFrontmatter(item.frontmatter),
              serializedBody: serializedItemBody,
            };
            rawChecklistItems[itemSlug] = {
              frontmatter: item.frontmatter,
              content: item.content,
            };
          } catch (err) {
            console.warn(`Failed to serialize checklist item "${itemSlug}":`, err.message);
          }
        } else {
          console.warn(`Checklist item not found: "${itemSlug}" (referenced in guide "${slug}")`);
        }
      }),
    );

    // Generate OG image at build time. Not in draft preview: preview content can come from a
    // contributor's fork and must not write or delete files under public/.
    const ogCard = await getOgCard(slug, locale, frontmatter, 'guide');
    if (!isDraft) {
      try {
        const { generateOgImageForRoute } = await import('@/lib/og-image');
        await generateOgImageForRoute({ ...ogCard, slug });
      } catch (err) {
        console.warn(`OG image skipped for guide "${slug}":`, err.message);
      }
    }

    const guideNotices = buildContentNotices({ locale, isFallback, slug, t });
    const staleness = getGuideStaleness(frontmatter.lastUpdated);
    if (staleness) {
      guideNotices.push({
        id: 'stale-guide',
        type: 'warning',
        message: t.rich('pageNotices.staleGuide', {
          years: staleness.yearsOld,
          b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
        }),
      });
    }

    const guideFm = serializeFrontmatter(frontmatter);
    const guideTocDepth = normalizeTocDepth(guideFm.tocDepth);

    const guideImageUrl = resolveOgImageUrl(guideFm, slug, baseUrl, ogCard);
    const howToGraph = TOP_GUIDE_SLUGS.includes(slug)
      ? buildHowTo({
          baseUrl,
          locale,
          slug,
          frontmatter: guideFm,
          checklistItemSlugs: itemSlugs,
          checklistItemsBySlug: rawChecklistItems,
        })
      : null;

    const guideGraph = buildContentPageGraph({
      baseUrl,
      locale,
      slug,
      frontmatter: guideFm,
      imageUrl: guideImageUrl,
      howTo: howToGraph,
    });

    return (
      <Layout
        sidebarType="toc"
        tocDepth={guideTocDepth}
        tocPageTitle={guideFm.title}
        initialHeaders={toc.headings.filter((h) => h.level <= guideTocDepth)}
      >
        <JsonLd data={guideGraph} />
        <Guide
          frontmatter={guideFm}
          serializedIntro={serializedIntro}
          serializedBodyBeforeCta={serializedBodyBeforeCta}
          serializedBodyAfterCta={serializedBodyAfterCta}
          showInlineCta={showInlineCta}
          checklistAnchor={checklistAnchor}
          checklistItems={checklistItems}
          slug={slug}
          locale={locale}
          notices={guideNotices}
          readMinutes={getSectionReadMinutes(locale)}
          relatedPages={getRelatedPages(parseRelatedGuides(guideFm.relatedGuides), locale)}
        />
      </Layout>
    );
  }

  // ── Try page ───────────────────────────────────────────────
  const page = await resolvePage(slug, locale);
  if (page) {
    const { frontmatter, content, isFallback } = page;

    // Pages do not get the auto-inserted newsletter CTA (guides do). Editors can
    // still place a manual <InlineCta /> in the page body if they want one.
    const toc = createTocState();
    const serializedBody = content ? await serializeMdx(content, { toc }) : null;

    // Resolve any checklist items embedded in the page via <ChecklistItem slug="…" />
    const pageItemSlugs = extractChecklistItems(content);
    const pageChecklistItems = {};
    await Promise.all(
      pageItemSlugs.map(async (itemSlug) => {
        const item = await resolveChecklistItem(itemSlug, locale);
        if (!item) {
          console.warn(`Checklist item not found: "${itemSlug}" (referenced in page "${slug}")`);
          return;
        }
        try {
          const serializedItemBody = await serializeMdx(item.content);
          pageChecklistItems[itemSlug] = {
            frontmatter: serializeFrontmatter(item.frontmatter),
            serializedBody: serializedItemBody,
          };
        } catch (err) {
          console.warn(`Failed to serialize checklist item "${itemSlug}":`, err.message);
        }
      }),
    );

    // Generate OG image at build time. Not in draft preview: preview content can come from a
    // contributor's fork and must not write or delete files under public/.
    const ogCard = await getOgCard(slug, locale, frontmatter, 'page');
    if (!isDraft) {
      try {
        const { generateOgImageForRoute } = await import('@/lib/og-image');
        await generateOgImageForRoute({ ...ogCard, slug });
      } catch (err) {
        console.warn(`OG image skipped for page "${slug}":`, err.message);
      }
    }

    const pageNotices = buildContentNotices({ locale, isFallback, slug, t });

    const fm = serializeFrontmatter(frontmatter);
    const pageSidebarType = fm.showToc === true ? 'toc' : 'navigation';
    const pageTocDepth = normalizeTocDepth(fm.tocDepth);

    const pageGraph = buildContentPageGraph({
      baseUrl,
      locale,
      slug,
      frontmatter: fm,
      imageUrl: resolveOgImageUrl(fm, slug, baseUrl, ogCard),
      howTo: null,
    });

    return (
      <Layout
        sidebarType={pageSidebarType}
        tocDepth={pageTocDepth}
        tocPageTitle={fm.title}
        initialHeaders={toc.headings.filter((h) => h.level <= pageTocDepth)}
      >
        <JsonLd data={pageGraph} />
        <ChecklistItemsProvider items={pageChecklistItems}>
          <ContentPage
            frontmatter={fm}
            serializedBody={serializedBody}
            locale={locale}
            slug={slug}
            notices={pageNotices}
            relatedPages={getRelatedPages(parseRelatedGuides(fm.relatedGuides), locale)}
          />
        </ChecklistItemsProvider>
      </Layout>
    );
  }

  notFound();
}
