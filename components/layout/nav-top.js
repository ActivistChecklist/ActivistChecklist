'use client';
import * as React from 'react';
import { useState, useEffect } from 'react';
import Link from '@/components/Link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Sheet, SheetTrigger, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Menu } from 'lucide-react';
import Search from '@/components/Search';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { DarkModeToggle } from '@/components/layout/DarkModeToggle';
import { navigationConfig, isNavItemActive, isSubItemActive } from '@/config/navigation';
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuContent,
  navigationMenuTriggerStyle,
} from '@/components/ui/navigation-menu';
import { cn } from '@/lib/utils';
import { createIntlTranslator, translateMainNavigation } from '@/lib/navigation-i18n';
import ChecklistsMenu from '@/components/layout/ChecklistsMenu';
import NewTabMarker from '@/components/layout/NewTabMarker';

const TopNav = ({ hideOnScroll = false, maxWidth }) => {
  const pathname = usePathname();
  const t = useTranslations();
  const [prevScrollPos, setPrevScrollPos] = useState(0);
  const [visible, setVisible] = useState(true);

  const translateText = createIntlTranslator(t);

  const translatedMainNav = translateMainNavigation(navigationConfig.mainNav, translateText);

  useEffect(() => {
    if (!hideOnScroll) {
      setVisible(true);
      return;
    }

    const handleScroll = () => {
      const currentScrollPos = window.scrollY;
      const isScrollingDown = prevScrollPos < currentScrollPos;
      const isScrolledPastThreshold = currentScrollPos > 10;

      setVisible(!isScrollingDown || !isScrolledPastThreshold);
      setPrevScrollPos(currentScrollPos);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [prevScrollPos, hideOnScroll]);

  return (
    <>
      {/* If printing, show the logo. Page titles reserve print:pr-[260px] so a long one never runs under it. */}
      <div className="hidden print:block print:relative">
        <Image
          className="print:absolute print:top-0 print:right-0 dark:hidden"
          src={navigationConfig.logo.image}
          alt={navigationConfig.logo.ariaLabel}
          width={250}
          height={20}
        />
        <Image
          className="print:absolute print:top-0 print:right-0 hidden dark:block"
          src="/images/logo-bg-white-transparent.png"
          alt={navigationConfig.logo.ariaLabel}
          width={250}
          height={20}
        />
      </div>
      <header
        className={cn(
          'not-annotatable',
          'sticky top-0 w-full border-b bg-background text-foreground z-50',
          hideOnScroll ? 'transition-transform duration-300' : '',
          visible ? 'translate-y-0' : '-translate-y-full',
          'print:hidden',
        )}
      >
        {/* Normal top nav bar. From `topnav:` up the logo keeps its full width and the
            search field is the only thing that narrows (see the breakpoint in globals.css).
            Below it the logo is the only thing that narrows: the icon group is shrink-0
            there, so its 40px+ tap targets never get pushed past the edge of a phone. The
            first and last buttons pull out by -ml-2 / -mr-2 so their icons line up with the
            page text, which gives the logo that much more room. */}
        <div className={cn(maxWidth, 'mx-auto px-4')}>
          <div className="flex h-14 items-center justify-between">
            <div className="flex min-w-0 items-center topnav:shrink-0">
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="topnav:hidden -ml-2 mr-2 shrink-0 text-foreground hover:text-foreground/80"
                    aria-label="Open navigation menu"
                  >
                    <Menu className="h-6 w-6" aria-hidden="true" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="overflow-y-auto">
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <div className="flex items-center gap-2 pr-10 mb-6">
                    {navigationConfig.socialLinks?.map((social) => (
                      <a
                        key={social.key}
                        href={social.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t(`footer.social.${social.key}AriaLabel`)}
                        className="inline-flex items-center justify-center h-9 w-9 rounded-md text-foreground/70 hover:text-foreground hover:bg-muted transition-colors"
                      >
                        <social.icon className="h-5 w-5" aria-hidden="true" />
                      </a>
                    ))}
                    <Search />
                    <LanguageSwitcher />
                    <DarkModeToggle className="h-9 w-9 hover:bg-muted" />
                  </div>
                  <nav className="flex flex-col">
                    {translatedMainNav.map((item) =>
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
                            <ChecklistsMenu
                              variant="mobile"
                              pathname={pathname}
                              footerLink={item.footerLink}
                            />
                          ) : (
                            item.items.map((subItem) => (
                              <Link
                                key={subItem.key}
                                href={subItem.href}
                                className={cn(
                                  'flex items-center gap-2 pl-4 py-1 text-md border-l-2 border-l-transparent hover:border-l-foreground/20',
                                  isSubItemActive(subItem, pathname) &&
                                    'border-link font-bold text-link',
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
                </SheetContent>
              </Sheet>
              <Link
                href={navigationConfig.logo.href}
                className="flex min-w-0 items-center font-bold text-xl"
                aria-label={navigationConfig.logo.ariaLabel}
              >
                {/* Eager because it's at the top of every page. Lazy loading left the
                    header blank for a moment, which is longer on slow connections like Tor. */}
                <Image
                  src={navigationConfig.logo.image}
                  alt={navigationConfig.logo.ariaLabel}
                  width={250}
                  height={30}
                  loading="eager"
                  className="dark:hidden"
                />
                <Image
                  src="/images/logo-bg-white-transparent.png"
                  alt={navigationConfig.logo.ariaLabel}
                  width={250}
                  height={30}
                  loading="eager"
                  className="hidden dark:block"
                />
              </Link>
            </div>
            <div className="flex shrink-0 items-center gap-4 topnav:min-w-0 topnav:shrink">
              <div className="hidden topnav:flex items-center space-x-4">
                <NavigationMenu>
                  <NavigationMenuList>
                    {translatedMainNav.map((item, mainIndex) => (
                      <NavigationMenuItem key={`desktop-${item.label}-${mainIndex}`}>
                        {item.type === 'dropdown' ? (
                          <>
                            <NavigationMenuTrigger
                              className={cn(
                                'px-4 py-2 h-auto',
                                isNavItemActive(item, pathname) && 'text-link font-bold',
                              )}
                            >
                              {item.label}
                            </NavigationMenuTrigger>
                            <NavigationMenuContent>
                              {item.key === 'checklists' ? (
                                <ChecklistsMenu pathname={pathname} footerLink={item.footerLink} />
                              ) : (
                                <ul
                                  className={cn(
                                    'grid w-[400px] gap-3 p-4',
                                    item.columns === 2
                                      ? 'md:w-[500px] md:grid-cols-2'
                                      : 'md:w-[260px]',
                                  )}
                                >
                                  {item.items.map((subItem) => (
                                    <li key={subItem.key}>
                                      <NavigationMenuLink asChild>
                                        <Link
                                          href={subItem.href}
                                          className={cn(
                                            'block select-none space-y-1 rounded-md p-3 leading-none no-underline outline-hidden transition-colors hover:bg-muted hover:text-link focus:bg-muted focus:text-link',
                                            isSubItemActive(subItem, pathname) && 'bg-muted',
                                          )}
                                        >
                                          <div className="flex items-center gap-2">
                                            {subItem.icon && <subItem.icon className="h-4 w-4" />}
                                            <div className="text-sm font-medium leading-none">
                                              {subItem.title}
                                            </div>
                                            {subItem.external && <NewTabMarker />}
                                          </div>
                                          {subItem.description && (
                                            <p className="line-clamp-2 text-sm leading-snug text-muted-foreground">
                                              {subItem.description}
                                            </p>
                                          )}
                                        </Link>
                                      </NavigationMenuLink>
                                    </li>
                                  ))}
                                  {item.footerLink && (
                                    <li
                                      className={cn(
                                        'col-span-1',
                                        item.footerLink.type === 'full-width' &&
                                          item.items.length % 2 === 0
                                          ? 'md:col-span-2'
                                          : '',
                                      )}
                                    >
                                      <NavigationMenuLink asChild>
                                        <Link
                                          href={item.footerLink.href}
                                          className={cn(
                                            'block select-none rounded-md p-2 no-underline outline-hidden transition-colors hover:bg-muted hover:text-link focus:bg-muted focus:text-link text-center',
                                            item.footerLink.type === 'full-width' &&
                                              item.items.length % 2 === 0
                                              ? 'bg-muted'
                                              : 'bg-muted h-full flex items-center justify-center',
                                            item.footerLink.className,
                                          )}
                                        >
                                          <div className="text-sm font-medium flex items-center justify-center w-full gap-2">
                                            {item.footerLink.title}
                                            {item.footerLink.icon && (
                                              <item.footerLink.icon
                                                className={item.footerLink.iconClassName}
                                              />
                                            )}
                                          </div>
                                        </Link>
                                      </NavigationMenuLink>
                                    </li>
                                  )}
                                </ul>
                              )}
                            </NavigationMenuContent>
                          </>
                        ) : (
                          <NavigationMenuLink asChild className={navigationMenuTriggerStyle()}>
                            <Link href={item.href}>{item.label}</Link>
                          </NavigationMenuLink>
                        )}
                      </NavigationMenuItem>
                    ))}
                  </NavigationMenuList>
                </NavigationMenu>
              </div>
              <div className="flex min-w-0 items-center md:gap-2">
                <Search variant="header" />
                <LanguageSwitcher className="h-10 w-10 shrink-0 topnav:h-9 topnav:w-9" />
                <DarkModeToggle className="-mr-2 h-10 w-10 shrink-0 hover:bg-muted topnav:mr-0 topnav:h-9 topnav:w-9" />
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
};

export default TopNav;
