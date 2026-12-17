'use client';
import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { MDXRemote } from 'next-mdx-remote';
import Markdown from '../Markdown';
import { Recommendations } from '@/components/guides/Recommendations';
import { IoInformationCircleOutline } from 'react-icons/io5';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import CopyLinkButton from '@/components/CopyLinkButton';
import { useAnalytics } from '@/hooks/use-analytics';
import { useTranslations } from 'next-intl';
import { useChecklistProgressActions } from '@/contexts/ChecklistProgressContext';
import { ChecklistItemProvider } from '@/contexts/ChecklistItemContext';
import { checklistItemAnchorId } from '@/lib/search';

const InfoItemIcon = () => {
  const t = useTranslations();
  return (
    <TooltipProvider>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <div className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2">
            <IoInformationCircleOutline
              className={cn(
                'h-[1.7rem] w-[1.7rem]',
                'text-primary',
                'transition-colors duration-300',
              )}
            />
          </div>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={5} className="z-100">
          {t('checklistItem.informationalItem')}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

/**
 * ChecklistItem — MDX-backed item (props from frontmatter + serialized body).
 * localStorage keys are slug-based.
 *
 * Expansion props:
 * - `defaultExpanded` opens the item initially; the reader can still collapse
 *   it, and their choice is remembered.
 * - `alwaysExpanded` removes collapsing entirely (no chevron, no expand button,
 *   header is not clickable, nothing persisted). Use when the item is embedded
 *   as the body of a page section rather than as one row in a checklist.
 *
 * `platform` ("iphone", "android", etc.) hides the parts of the body that are
 * for other platforms. See lib/platform-filter.js.
 *
 * `important` shows the Important badge before the title. It is set on the
 * `<ChecklistItem>` tag in each guide, so one item can be important in one
 * guide and not in another.
 */
const ChecklistItem = ({
  slug: itemSlug,
  title: itemTitle,
  type: itemType,
  why: itemWhy,
  tools: itemTools,
  stop: itemStop,
  important = false,
  serializedBody,
  bodyComponents,
  expandTrigger,
  index,
  editable = true,
  defaultExpanded = false,
  alwaysExpanded = false,
  platform,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded || alwaysExpanded);
  const [isChecked, setIsChecked] = useState(false);
  const [hasMounted, setHasMounted] = useState(false);
  const [enableTransitions, setEnableTransitions] = useState(false);
  const { trackEvent } = useAnalytics();
  const { setItemChecked } = useChecklistProgressActions();
  const t = useTranslations();
  const hasTrackedExpansion = useRef(false);
  const cardRef = useRef(null);
  // Use slug-based keys so progress persists across remigrations (not _uid)
  const storageKey = `checklist-checked-${itemSlug}`;
  const expandedStorageKey = `checklist-expanded-${itemSlug}`;
  const checkedOpacity = 60;
  // `alwaysExpanded` pins the body open: no toggle affordance, no persisted
  // expand state, and nothing (deep link, group trigger, marking as done) can
  // collapse it. Everything below renders off `expanded`, not `isExpanded`.
  const expanded = alwaysExpanded || isExpanded;

  const setExpandedWithStorage = (expanded) => {
    setIsExpanded(expanded);
    localStorage.setItem(expandedStorageKey, expanded);
  };

  const setCheckedWithStorage = (checked) => {
    setIsChecked(checked);
    localStorage.setItem(storageKey, checked);
  };

  // Mirror checked state into section progress (TOC sidebar, floating header)
  useEffect(() => {
    setItemChecked(itemSlug, isChecked);
  }, [itemSlug, isChecked, setItemChecked]);

  // Track when component has mounted (client-side only)
  // This prevents the browser from scrolling to the hash on initial page load
  // because the id attribute won't be rendered until after mount
  useEffect(() => {
    setHasMounted(true);
    // Enable transitions after a brief delay to allow initial state restoration
    // to happen without animation
    const timer = setTimeout(() => {
      setEnableTransitions(true);
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Load checked state
    const stored = localStorage.getItem(storageKey);
    if (stored !== null) {
      setCheckedWithStorage(stored === 'true');
    }

    // Load expanded state (skipped when the item can't collapse)
    if (!alwaysExpanded) {
      const storedExpanded = localStorage.getItem(expandedStorageKey);
      if (storedExpanded !== null) {
        setExpandedWithStorage(storedExpanded === 'true');
      }
    }

    // Auto expand items if they've been linked to directly with an anchor in the URL
    // and scroll to them AFTER all items have restored their expanded states
    const checkUrlHash = () => {
      if (alwaysExpanded) return;
      const hash = window.location.hash.slice(1); // Remove the # symbol
      if (hash === itemSlug && !isChecked) {
        setExpandedWithStorage(true);
      }
    };

    // Deep link: expand this row (Guide scrolls to hash after effects + paint)
    checkUrlHash();

    // Add hash change listener - also scroll on hash change
    const handleHashChange = () => checkUrlHash();
    window.addEventListener('hashchange', handleHashChange);

    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [storageKey, expandedStorageKey, itemSlug, isChecked, alwaysExpanded]);

  // Handle expand/collapse trigger
  useEffect(() => {
    if (expandTrigger?.timestamp && !isChecked && !alwaysExpanded) {
      setExpandedWithStorage(expandTrigger.shouldExpand);
    }
  }, [expandTrigger, isChecked, expandedStorageKey, alwaysExpanded]);

  const toggleExpanded = () => {
    if (alwaysExpanded) return;
    const newExpandedState = !isExpanded;
    setExpandedWithStorage(newExpandedState);

    if (newExpandedState && !hasTrackedExpansion.current) {
      trackEvent({
        name: 'checklist_item_expanded',
        data: {
          item_id: itemSlug,
        },
      });
      hasTrackedExpansion.current = true;
    }
  };

  const handleCheckboxChange = async (checked, shouldCollapseAfterDelay = false) => {
    setCheckedWithStorage(checked);

    if (checked) {
      // Track the checkbox being checked
      await trackEvent({
        name: 'checklist_item_checked',
        data: {
          item_id: itemSlug,
        },
      });

      // If requested, collapse after a delay to show completion state briefly
      if (shouldCollapseAfterDelay && expanded && !alwaysExpanded) {
        // Scroll to keep the collapsed item visible at the top with buffer
        if (cardRef.current) {
          const headerHeight = 80; // Approximate header/nav height buffer
          const cardTop = cardRef.current.getBoundingClientRect().top + window.scrollY;
          const targetScrollPosition = cardTop - headerHeight;

          window.scrollTo({
            top: Math.max(0, targetScrollPosition),
            behavior: 'smooth',
          });
        }

        setExpandedWithStorage(false);
      }
    }
  };

  // Add this function to handle link clicks
  const handleLinkClick = (e) => {
    if (e.target.tagName.toLowerCase() === 'a') {
      e.stopPropagation();
    }
  };

  const handleLinkCopy = (url) => {
    // Track the copy event
    trackEvent({
      name: 'checklist_item_link_copied',
      data: {
        item_id: itemSlug,
      },
    });
  };

  return (
    <Card
      ref={cardRef}
      // The open look lives on `item-open:` classes (styles/globals.css), which
      // also apply with scripts blocked, where every item shows open.
      data-item-open={expanded ? '' : undefined}
      className={cn(
        'checklist-item',
        'transform mb-0 shadow-none bg-none rounded-none border-muted border-b-0 border-r-0 border-l-0 border-t',
        'hover:z-20 relative',
        !expanded && !isChecked && 'hover:bg-muted/40',
        'item-open:mb-4 item-open:rounded-lg item-open:border-transparent item-open:bg-muted',
        '[transition:margin_300ms,border-radius_300ms,border_300ms,box-shadow_300ms]',
      )}
    >
      <CardHeader
        className={cn(
          'p-3 pl-3 md:pl-5 print:break-after-avoid',
          !alwaysExpanded && 'cursor-pointer no-js:cursor-auto',
          'in-item-open:rounded-t-lg',
        )}
        aria-expanded={alwaysExpanded ? undefined : expanded}
        onClick={alwaysExpanded ? undefined : toggleExpanded}
        onClickCapture={handleLinkClick}
      >
        <div className="flex gap-3 items-start">
          <div className={cn('w-5 h-5 shrink-0 relative', itemWhy ? 'mt-1' : 'mt-0.5')}>
            {itemType === 'info' ? (
              <InfoItemIcon />
            ) : (
              // Without scripts the box still shows but can't be ticked (it's a
              // plain button until React hydrates), so drop the pointer cursor
              <div onClick={(e) => e.stopPropagation()}>
                <Checkbox
                  checked={isChecked}
                  onCheckedChange={handleCheckboxChange}
                  className={cn(
                    'h-5 w-5 cursor-pointer no-js:cursor-default rounded-sm transition-colors duration-300 border-2',
                  )}
                />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 flex flex-col gap-2">
            <div
              className={cn('flex gap-3', itemWhy ? 'items-start' : 'items-start sm:items-center')}
            >
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <CardTitle
                  className={cn(
                    'min-w-0',
                    isChecked && 'text-muted-foreground',
                    isChecked && `opacity-${checkedOpacity}`,
                  )}
                >
                  {/* Before mount the id is a search-only anchor, so the static
                      HTML gives Pagefind one hit per item (see lib/search.js). */}
                  <h3
                    className="inline mt-0 text-lg"
                    id={hasMounted ? itemSlug : checklistItemAnchorId(itemSlug)}
                    data-slug={itemSlug}
                  >
                    {important && (
                      <Badge
                        variant="destructive"
                        data-pagefind-ignore
                        className={cn(
                          'text-xs inline mr-2 align-middle',
                          isChecked && 'opacity-50',
                        )}
                      >
                        {t('checklistItem.importantBadge')}
                      </Badge>
                    )}
                    {itemTitle}
                  </h3>
                </CardTitle>

                <CardDescription
                  className={cn(
                    isChecked && 'text-muted-foreground',
                    isChecked && `opacity-${checkedOpacity}`,
                  )}
                >
                  <Markdown content={itemWhy} isProse={false} />
                </CardDescription>
              </div>

              {!alwaysExpanded && (
                <span
                  className={cn(
                    'hidden sm:inline-flex shrink-0 items-center justify-center',
                    'h-8 w-8 mt-1 rounded-full bg-transparent p-1 hover:bg-primary/15',
                    'text-muted-foreground hover:text-primary',
                    expanded && 'text-primary',
                    'transition-[background-color,color] duration-300 ease-out',
                    'print:hidden no-js:hidden',
                    isChecked && `opacity-${checkedOpacity}`,
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-6 origin-center items-center justify-center transition-transform duration-300 ease-out',
                      expanded && 'rotate-180',
                    )}
                  >
                    <ChevronDown aria-hidden className="h-6 w-6" />
                  </span>
                </span>
              )}
            </div>

            {!alwaysExpanded && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-controls={`checklist-body-${itemSlug}`}
                data-pagefind-ignore
                className={cn(
                  'flex h-9 w-full justify-start gap-2 px-2 sm:hidden',
                  '-ml-2',
                  'text-muted-foreground hover:bg-primary/10 hover:text-muted-foreground',
                  'print:hidden no-js:hidden',
                  enableTransitions ? 'transition-colors duration-300' : 'transition-none',
                  isChecked && `opacity-${checkedOpacity}`,
                )}
              >
                <span
                  className={cn(
                    'inline-flex shrink-0 origin-center transition-transform duration-300 ease-out',
                    expanded && 'rotate-180',
                  )}
                >
                  <ChevronDown aria-hidden className="h-4 w-4" />
                </span>
                {expanded ? t('checklistItem.collapse') : t('checklistItem.expand')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <div
        id={`checklist-body-${itemSlug}`}
        className={cn(
          'grid mt-2',
          enableTransitions ? 'transition-all duration-300' : 'transition-none',
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          // Print every item open: a printed checklist is read, not clicked.
          // Same without scripts, since nothing could open it.
          'print:grid-rows-[1fr] no-js:grid-rows-[1fr]',
          isChecked && `opacity-${checkedOpacity}`,
        )}
      >
        <div className="overflow-hidden">
          <div className="ml-4 md:ml-9 pl-0 mb-6">
            <CardContent
              className={cn(
                'py-0 pt-0 pl-0 md:pl-4 pr-4 md:pr-6',
                'prose prose-slate max-w-none',
                isChecked && 'text-muted-foreground',
              )}
            >
              <Recommendations
                items={[
                  {
                    type: 'do',
                    content: itemTools,
                  },
                  {
                    type: 'dont',
                    content: itemStop,
                  },
                ]}
              />
              {serializedBody && (
                <ChecklistItemProvider value={{ expanded, platform }}>
                  <MDXRemote {...serializedBody} components={bodyComponents} />
                </ChecklistItemProvider>
              )}

              {/* Mark as done button row, with the copy-link icon beside it.
                  Info items have no button but keep the icon. */}
              <div
                data-pagefind-ignore
                className={cn(
                  'pt-4 border-muted-foreground/20 print:hidden no-js:hidden',
                  'flex flex-row items-center gap-3',
                  'w-full',
                )}
              >
                {itemType !== 'info' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCheckboxChange(!isChecked, !isChecked); // Collapse after delay only when marking as done
                    }}
                    className={cn(
                      'flex items-center justify-center sm:justify-start gap-3 transition-all duration-300',
                      'flex-1 sm:flex-none sm:min-w-[140px] py-3 sm:py-2',
                      // Primary outline styling for unchecked state
                      !isChecked &&
                        'border-primary text-primary hover:bg-primary/10 hover:text-primary hover:border-primary',
                      // Primary filled styling for checked state
                      isChecked &&
                        'bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:border-primary hover:text-primary-foreground',
                    )}
                  >
                    <Check
                      className={cn(
                        'h-4 w-4 transition-all duration-300 font-bold stroke-3',
                        // Unchecked state - primary checkmark
                        !isChecked && 'text-primary',
                        // Checked state - primary-foreground checkmark
                        isChecked && 'text-primary-foreground',
                      )}
                    />
                    {isChecked ? t('checklistItem.completed') : t('checklistItem.markAsDone')}
                  </Button>
                )}
                <CopyLinkButton slug={itemSlug} onCopy={handleLinkCopy} />
              </div>
            </CardContent>
          </div>
        </div>
      </div>
    </Card>
  );
};

export default ChecklistItem;
