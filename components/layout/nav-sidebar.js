'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { navigationConfig, findActiveSection, isSubItemActive } from '@/config/navigation';
import { createIntlTranslator, getTranslatedNavItemFields } from '@/lib/navigation-i18n';
import { cn } from '@/lib/utils';
import Link from '@/components/Link';
import NewTabMarker from '@/components/layout/NewTabMarker';

export function NavSidebar() {
  const pathname = usePathname();
  const t = useTranslations();
  const translateText = createIntlTranslator(t);

  // Find the current section based on the pathname
  const currentSection = findActiveSection(pathname);

  // If we're in a section with items, show those items
  const items = currentSection?.items || [];
  const hasItems = items.length > 0;

  if (!hasItems) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarMenu>
        {items.map((item) => (
          <SidebarMenuItem key={item.key}>
            <SidebarMenuButton
              asChild
              size="lg"
              className={cn(
                'font-normal relative pl-4 py-0 border-l-2 border-l-transparent hover:border-l-foreground/20',
                'transition-all duration-200',
                'hover:bg-accent rounded-l-none rounded-r-lg h-10 my-0',
                isSubItemActive(item, pathname) &&
                  'border-link font-bold text-link hover:text-link hover:border-link',
              )}
            >
              <Link href={item.href}>
                {getTranslatedNavItemFields(item.key, item, translateText).title}
                {item.external && <NewTabMarker />}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
