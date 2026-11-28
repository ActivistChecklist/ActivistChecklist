'use client';
import { ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Goes after the label of a menu link that opens in a new tab (Link does that
 * for any external href). The icon is for sighted readers; the hidden text
 * tells screen readers the same thing.
 */
export default function NewTabMarker() {
  const t = useTranslations();
  return (
    <>
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t('nav.opensInNewTab')}</span>
    </>
  );
}
