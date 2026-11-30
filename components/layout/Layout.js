'use client';
import { Suspense } from 'react';
import TopNav from './nav-top';
import Footer from './Footer';
import Debug from '../development/Debug';
import { DebugProvider } from '@/contexts/DebugContext';
import { NavigationSidebar } from '@/components/layout/sidebar';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ThemeProvider } from '@/components/layout/ThemeProvider';
import { TableOfContentsProvider } from '@/contexts/TableOfContentsContext';
import { ChecklistProgressProvider } from '@/contexts/ChecklistProgressContext';
import { TableOfContentsSidebar } from '@/components/layout/TableOfContentsSidebar';
import { LayoutProvider, useLayout } from '@/contexts/LayoutContext';
import SkipLink from './SkipLink';
import PrintEndnotes from '@/components/PrintEndnotes';
import PageCounter from './PageCounter';
import AnnouncementBar from './AnnouncementBar';
import LanguageDetectionBanner from '@/components/LanguageDetectionBanner';
import { cn } from '@/lib/utils';

const LayoutContent = ({
  children,
  className,
  fullWidthMain = false,
  searchable = true,
  tocDepth = 2,
  tocPageTitle,
  // Headings the server found while compiling the page's MDX (see
  // lib/mdx-toc-headings.js). They fill "On this page" in the HTML, so it works
  // with scripts blocked; in the browser the list is rebuilt from the page.
  // A fresh [] each render on purpose: the sidebar re-reads the page whenever
  // this changes, which is how it notices a client-side navigation.
  initialHeaders = [],
}) => {
  const { sidebarType } = useLayout();
  const maxWidth = 'max-w-5xl';

  return (
    <ThemeProvider>
      <DebugProvider>
        <SidebarProvider>
          <TableOfContentsProvider initialHeaders={initialHeaders}>
            <ChecklistProgressProvider>
              <div className="flex flex-col min-h-screen">
                <SkipLink />
                <LanguageDetectionBanner />
                <AnnouncementBar />
                <TopNav maxWidth={maxWidth} />
                <div className="flex-1">
                  <div className={`${maxWidth} mx-auto px-4`}>
                    <div
                      className={`flex gap-4 py-6 print:py-1 ${!sidebarType ? 'justify-center' : ''}`}
                    >
                      {sidebarType === 'toc' && (
                        <aside
                          className={`not-annotatable w-60 hidden md:block`}
                          role="complementary"
                          aria-label="Sidebar navigation"
                        >
                          {/* {sidebarType === 'navigation' && <NavigationSidebar />} */}
                          {sidebarType === 'toc' && (
                            <TableOfContentsSidebar
                              initialHeaders={initialHeaders}
                              tocDepth={tocDepth}
                              tocPageTitle={tocPageTitle}
                            />
                          )}
                        </aside>
                      )}
                      <main
                        id="main-content"
                        className={cn(
                          // print scales the rem root down, which would shrink this column too
                          'flex-1 min-w-0 m-auto mb-12 print:max-w-none',
                          fullWidthMain ? 'max-w-full' : 'max-w-3xl',
                          className,
                        )}
                        aria-label="Main content"
                        role="main"
                        {...(searchable && { 'data-pagefind-body': true })}
                      >
                        {children}
                        <PrintEndnotes />
                      </main>
                    </div>
                  </div>
                </div>
                <Suspense>
                  <Debug />
                </Suspense>
                <Footer />
                <PageCounter />
              </div>
            </ChecklistProgressProvider>
          </TableOfContentsProvider>
        </SidebarProvider>
      </DebugProvider>
    </ThemeProvider>
  );
};

const Layout = ({
  children,
  sidebarType: initialSidebarType = 'navigation',
  tocDepth = 2,
  tocPageTitle,
  ...props
}) => {
  return (
    <LayoutProvider initialSidebarType={initialSidebarType}>
      <LayoutContent tocDepth={tocDepth} tocPageTitle={tocPageTitle} {...props}>
        {children}
      </LayoutContent>
    </LayoutProvider>
  );
};

export default Layout;
