'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Menu, X } from 'lucide-react';
import { usePathname } from '@/i18n/navigation';
import { DEFAULT_LOCALE, LOCALES } from '@/lib/i18n-config';
import { cn } from '@/lib/utils';
import MobileNavLinks from '@/components/layout/MobileNavLinks';

const iconButton =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted cursor-pointer';

/**
 * The site menu for readers with scripts blocked (NoScript, Tor Browser's
 * Safest level), where the Radix sheet and dropdowns can't open. It is a
 * native popover, which the browser opens and closes (Esc, click outside)
 * without JavaScript. The button only shows under `no-js:`, so readers with
 * scripts on never reach it; the popover stays hidden in their HTML.
 * Languages are plain links here, standing in for the language dropdown.
 * English has no prefix: next-intl's Link would write /en/…, which the
 * server answers with a redirect.
 */
export default function NoScriptMenu({ items, pathname }) {
  const t = useTranslations();
  const locale = useLocale();
  const localePath = usePathname();
  const menuId = useId();
  const locales = Object.keys(LOCALES);
  const path = localePath || '/';
  const hrefFor = (l) => (l === DEFAULT_LOCALE ? path : `/${l}${path}`);

  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        aria-label={t('nav.openMenu')}
        className={cn(iconButton, 'hidden no-js:inline-flex -ml-2 mr-2')}
      >
        <Menu className="h-6 w-6" aria-hidden="true" />
      </button>
      <div
        popover="auto"
        id={menuId}
        aria-label={t('nav.menuLabel')}
        className={cn(
          'fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-3/4 sm:max-w-sm',
          'overflow-y-auto border-0 border-r border-border bg-background p-6 text-foreground shadow-lg',
          'backdrop:bg-black/80',
        )}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          {locales.length > 1 && (
            <ul
              aria-label={t('languageSwitcher.ariaLabel')}
              className="flex flex-wrap gap-x-3 gap-y-1 text-sm"
            >
              {locales.map((l) => (
                <li key={l}>
                  <a
                    href={hrefFor(l)}
                    lang={l}
                    hrefLang={l}
                    aria-current={l === locale ? 'true' : undefined}
                    className={cn('link', l === locale && 'font-bold no-underline')}
                  >
                    {LOCALES[l].name}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            popoverTarget={menuId}
            popoverTargetAction="hide"
            aria-label={t('nav.closeMenu')}
            className={cn(iconButton, '-mr-2 -mt-2 ml-auto')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <MobileNavLinks items={items} pathname={pathname} />
      </div>
    </>
  );
}
