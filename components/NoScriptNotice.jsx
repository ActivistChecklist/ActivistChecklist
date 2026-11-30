import { useTranslations } from 'next-intl';
import { CodeXml } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Stands in for a tool that can't run without JavaScript (the passcode and
 * passphrase generators, the update checker). Only shows under `no-js:`, so
 * readers with scripts on never see it; the tool itself takes `no-js:hidden`.
 */
export default function NoScriptNotice({ className }) {
  const t = useTranslations();
  return (
    <p
      data-pagefind-ignore
      className={cn(
        'not-prose hidden no-js:flex print:hidden items-center gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground',
        className,
      )}
    >
      <CodeXml className="size-4 shrink-0" aria-hidden="true" />
      {t('noScript.toolNotice')}
    </p>
  );
}
