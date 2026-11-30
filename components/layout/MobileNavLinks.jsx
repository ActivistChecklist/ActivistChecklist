import Link from '@/components/Link';
import { isNavItemActive, isSubItemActive } from '@/config/navigation';
import { cn } from '@/lib/utils';
import ChecklistsMenu from '@/components/layout/ChecklistsMenu';
import NewTabMarker from '@/components/layout/NewTabMarker';

/**
 * Every main nav link as one column, for the mobile sheet and for the menu
 * readers get when scripts are blocked (NoScriptMenu). Plain links only, so it
 * works in both.
 */
export default function MobileNavLinks({ items, pathname }) {
  return (
    <nav className="flex flex-col">
      {items.map((item) =>
        item.type === 'link' ? (
          <Link
            key={item.key}
            href={item.href}
            className={cn(
              'text-lg font-semibold border-l-2 border-l-transparent hover:border-l-foreground/20 pl-2 py-2',
              isNavItemActive(item, pathname) && 'border-primary',
            )}
          >
            {item.label}
          </Link>
        ) : (
          <div key={item.key} className="space-y-2">
            {item.href ? (
              <Link
                href={item.href}
                className={cn(
                  'block text-lg font-semibold pl-2 py-2 border-l-2 border-l-transparent hover:border-l-foreground/20',
                  isNavItemActive(item, pathname) && 'border-link text-link',
                )}
              >
                {item.label}
              </Link>
            ) : (
              // A menu with no landing page of its own (Resources) gets a plain
              // heading, in the body font so it matches the linked labels.
              <h3
                className={cn(
                  'font-body text-lg font-semibold pl-2 py-2 border-l-2 border-l-transparent',
                  isNavItemActive(item, pathname) && 'border-link text-link',
                )}
              >
                {item.label}
              </h3>
            )}
            {item.key === 'checklists' ? (
              <ChecklistsMenu variant="mobile" pathname={pathname} footerLink={item.footerLink} />
            ) : (
              item.items.map((subItem) => (
                <Link
                  key={subItem.key}
                  href={subItem.href}
                  className={cn(
                    'flex items-center gap-2 pl-4 py-1 text-md border-l-2 border-l-transparent hover:border-l-foreground/20',
                    isSubItemActive(subItem, pathname) && 'border-link font-bold text-link',
                  )}
                >
                  {subItem.icon && <subItem.icon className="h-4 w-4" />}
                  {subItem.title}
                  {subItem.external && <NewTabMarker />}
                </Link>
              ))
            )}
          </div>
        ),
      )}
    </nav>
  );
}
