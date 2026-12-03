'use client';

import React from 'react';
import { useChecklistItem } from '@/contexts/ChecklistItemContext';
import { isHiddenForPlatform } from '@/lib/platform-filter';

/**
 * Shows its children unless the surrounding checklist item is filtered to a
 * different platform (<ChecklistItem slug="..." platform="android" />).
 *
 * Most of these are added at compile time by remarkPlatformBlocks
 * (lib/platform-filter.js). Authors can also wrap prose by hand:
 *   <PlatformOnly platform="iphone">...</PlatformOnly>
 */
export default function PlatformOnly({ platform, children }) {
  const item = useChecklistItem();
  if (isHiddenForPlatform(platform, item?.platform)) return null;
  return <>{children}</>;
}

/** `li` override: remarkPlatformBlocks marks list items with data-platform. */
export function PlatformListItem({ 'data-platform': platform, ...props }) {
  const item = useChecklistItem();
  if (isHiddenForPlatform(platform, item?.platform)) return null;
  return <li data-platform={platform} {...props} />;
}
