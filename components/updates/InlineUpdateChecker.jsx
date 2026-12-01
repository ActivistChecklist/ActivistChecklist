'use client';

import { useEffect, useState } from 'react';

import Link from '@/components/Link';
import NoScriptNotice from '@/components/NoScriptNotice';
import { useChecklistItem } from '@/contexts/ChecklistItemContext';
import { UpdateChecker } from './UpdatesPage';

/**
 * The /updates/ checker, inline in a checklist item (the `<UpdateChecker />` MDX
 * tag). It renders the page's own components in their compact variant, so both
 * stay in step.
 *
 * Checklist item bodies stay mounted while collapsed, so the checker waits until
 * its item has been opened before it loads the device list. Otherwise every guide
 * view would download it.
 */
export default function InlineUpdateChecker() {
  const item = useChecklistItem();
  // Outside a checklist item there is nothing to wait for.
  const expanded = item ? item.expanded : true;
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (expanded) setActive(true);
  }, [expanded]);

  return (
    <>
      {/* A printed guide can't run the checker, so point readers at it instead. */}
      <p className="hidden print:block">
        <Link href="/updates/">activistchecklist.org/updates/</Link>
      </p>
      {/* The checker needs JavaScript to load its device list, so without it
          the notice takes its place (see the no-js variant in globals.css). */}
      <NoScriptNotice className="my-4" />
      <div
        data-update-checker
        data-pagefind-ignore
        className="not-prose my-4 print:hidden no-js:hidden"
      >
        {active ? <UpdateChecker inline /> : null}
      </div>
    </>
  );
}
