'use client';

import { useTranslations } from 'next-intl';
import Link from '@/components/Link';
import { cn } from '@/lib/utils';
import { READ_KIND_ICONS } from '@/config/icons';
import { createIntlTranslator, getTranslatedNavItemFields } from '@/lib/navigation-i18n';

/**
 * Explainers and printables listed under a group of checklists. Deliberately
 * quieter than a card: a small green icon, an underlined title in the body
 * color, and a muted read time, so they sit below the checklists instead of
 * competing with them. A checklist listed here (see `homepageLink` in
 * config/navigation.js) keeps its own icon in the primary color, like its menu
 * row, and shows its estimated time.
 *
 * @param {object[]} items - resolved navigation items (see CHECKLIST_SECTIONS)
 * @param {Record<string, number>} readMinutes - from getSectionReadMinutes
 * @param {Record<string, string>} estimatedTimes - checklists' estimatedTime
 */
export default function SectionReadLinks({
  items,
  readMinutes = {},
  estimatedTimes = {},
  className,
}) {
  const t = useTranslations();
  const translateText = createIntlTranslator(t);

  if (!items?.length) return null;

  return (
    <ul className={cn('flex flex-wrap items-baseline gap-x-6 gap-y-2', className)}>
      {items.map((item) => {
        const { label: title } = getTranslatedNavItemFields(item.key, item, translateText);
        // Checklists have no kind; everything else here is reading material,
        // a printable or a tool
        const isChecklist = !item.kind;
        const Icon =
          (isChecklist && item.icon) || READ_KIND_ICONS[item.kind] || READ_KIND_ICONS.explainer;
        const minutes = readMinutes[item.key];
        // Only checklists and reading material get a label. A printable or
        // tool says what it is through its icon and title ("Printable flyer").
        let meta = null;
        if (isChecklist) meta = estimatedTimes[item.key] || null;
        else if ((item.kind === 'explainer' || item.kind === 'howto') && minutes) {
          meta = t('checklistSections.readMinutes', { minutes });
        }
        return (
          <li key={item.key}>
            <Link href={item.href} className="group inline-flex items-baseline gap-2">
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0 self-center',
                  isChecklist ? 'text-primary' : 'text-success',
                )}
                aria-hidden="true"
              />
              <span className="font-medium underline underline-offset-4 decoration-1 decoration-muted-foreground/50 transition-colors group-hover:decoration-2 group-hover:text-link">
                {title || item.label}
              </span>
              {meta && <span className="text-sm text-muted-foreground">{meta}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
