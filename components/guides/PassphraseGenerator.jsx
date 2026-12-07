'use client';

import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Check, Copy, Info, Lock, RefreshCw, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import Link from '@/components/Link';
import GeneratorRefreshButton from '@/components/guides/GeneratorRefreshButton';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useChecklistItem } from '@/contexts/ChecklistItemContext';
import { useAnalytics } from '@/hooks/use-analytics';
import { useIsPrinting } from '@/hooks/use-is-printing';
import { cn } from '@/lib/utils';
import NoScriptNotice from '@/components/NoScriptNotice';
import {
  DEFAULT_OPTIONS,
  DEFAULT_WORD_COUNT,
  EMPTY_METER_BITS,
  FULL_METER_BITS,
  LIST_BITS_PER_LETTER,
  SEPARATORS,
  WEAK_BITS,
  WORD_COUNTS,
  drawPassphrase,
  formatWords,
  joinWords,
  meterFill,
  passphraseBits,
} from '@/lib/passphrase-generator';

// Neither list ships in the page's main JavaScript, so a slow phone can show
// the page before it has the words. The short list (about 7 KB) starts
// loading when the generator mounts. The long one (about 158 KB) only loads
// if the reader picks it in Options.
const WORDLISTS = {
  short: () => import('@/lib/wordlists/orchard-street-alpha').then((m) => m.default),
  long: () => import('@/lib/wordlists/orchard-street-long').then((m) => m.default),
};
const LIST_LABELS = {
  short: ['listShort', 'listShortDescription'],
  long: ['listLong', 'listLongDescription'],
};
const SEPARATOR_LABELS = {
  space: 'separatorSpace',
  hyphen: 'separatorHyphen',
  period: 'separatorPeriod',
  none: 'separatorNone',
};

// Holds the first passphrase's place until it is made, without putting
// stand-in words in the HTML where someone could mistake them for a real one.
const PENDING_PLACEHOLDER = ' '.repeat(28);
const PENDING_CLASSES = 'rounded-md bg-foreground/10 motion-safe:animate-pulse';
const NEW_PHRASE_CLASSES =
  'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-300';
// Where the inline generator's "More options" link goes: the hero on
// /passphrase/, with its Options panel already open.
const OPTIONS_PARAM = 'options';
const OPTIONS_PARAM_OPEN = 'open';
const MORE_OPTIONS_HREF = `/passphrase/?${OPTIONS_PARAM}=${OPTIONS_PARAM_OPEN}#generator`;
// The card around the inline generator. PasscodeGenerator's inline card uses
// the same classes, so the two look alike inside checklist items.
const INLINE_CARD_CLASSES =
  'grid gap-3 rounded-xl border border-primary/20 bg-card p-3 shadow-sm sm:p-4';
// Every control in the toolbar is the same height as the word count picker.
const TOOLBAR_BUTTON_CLASSES = 'h-10 px-4 font-heading text-[0.9375rem] font-semibold';
const SEGMENT_CLASSES =
  'grid h-10 min-w-11 place-items-center rounded-md px-2.5 font-heading font-bold text-foreground transition-colors peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-[:not(:checked):hover]:bg-muted';

// Same as PasscodeGenerator: without JavaScript no passphrase can be made, so
// the generator hides under `no-js:` and NoScriptNotice says why.
// The list size travels with the draw, so the strength shown always matches
// the words on screen, even while a newly picked list is still loading.
const makeDraw = (words, n) => ({ ...drawPassphrase(words, n), listSize: words.length });

/**
 * The words with their separators, as plain text so a selection copies
 * exactly what the reader should type. <wbr> lets a long passphrase wrap
 * between words without adding a character. With no separator, every other
 * word is tinted so the word boundaries are still easy to see.
 */
function PassphraseWords({ words, separator }) {
  const sep = SEPARATORS[separator];
  return words.map((word, i) => (
    <Fragment key={i}>
      {i > 0 && sep === ' ' && ' '}
      {i > 0 && sep && sep !== ' ' && <span className="text-primary">{sep}</span>}
      {i > 0 && sep !== ' ' && <wbr />}
      <span className={cn(separator === 'none' && i % 2 === 1 && 'text-primary')}>{word}</span>
    </Fragment>
  ));
}

function Segments({ name, choices, value, onChange, labelClassName, className, ...props }) {
  return (
    <div
      {...props}
      className={cn(
        'inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-background p-0.5',
        className,
      )}
    >
      {choices.map((choice) => (
        <label key={choice.value} className="relative">
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
          />
          <span className={cn(SEGMENT_CLASSES, labelClassName)}>{choice.label}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Random passphrase. Laid out like the hero PasscodeGenerator so the two pages
 * feel the same: a large result, a New passphrase button and a word count
 * picker, with everything else behind Options.
 *
 * - `variant="hero"` is the centered card at the top of /passphrase/.
 *   `variant="inline"` (the default) sits inside a checklist item as
 *   <PassphraseGenerator />: a slim card like the inline PasscodeGenerator,
 *   with no strength meter or Options panel and a one-sentence privacy note.
 *   Its "More options" link goes to /passphrase/ with the Options panel open.
 * - Made only in the reader's browser, once the word list has loaded after
 *   mount, for the same reasons as the passcode: no passphrase in the static
 *   HTML or the search index. Inside a checklist item, the list doesn't load
 *   (and no passphrase is made) until the item is opened, so a guide view
 *   that never opens it downloads nothing.
 * - `words` sets the word count it starts at (5 to 8, default 7), and
 *   `hideWarning` drops the "much easier to crack" note for short
 *   passphrases. Both are for one embed: the phone passphrase item starts at
 *   5 words, and the warning is pitched at laptops, where 5 words is weak.
 *   A phone only allows a few guesses a second, so 5 words is plenty there.
 * - Renders nothing while printing.
 * - Unlike the passcode, this one can be copied, since password managers and
 *   laptop setup screens accept paste: with the Copy button, or by clicking
 *   the passphrase. Both hide in a browser with no clipboard API (or outside a
 *   secure context).
 * - Changing the separator, capitals, number or symbol rewrites the same
 *   draw. Only New passphrase, a new word count or a new list draws again.
 * - Each new draw the reader asks for sends one `passphrase_generated` event
 *   with the settings that made it (see `generate`), so we can count New
 *   passphrase presses and see which word counts and lists people use. Unlike
 *   the passcode's event, which carries no data. The first passphrase, made
 *   on load, isn't counted.
 */
export default function PassphraseGenerator({
  variant = 'inline',
  anchorId,
  words,
  hideWarning = false,
}) {
  const isHero = variant === 'hero';
  // MDX passes words as a string; anything outside the picker's counts falls
  // back to the default
  const startCount = WORD_COUNTS.includes(Number(words)) ? Number(words) : DEFAULT_WORD_COUNT;
  const t = useTranslations();
  const isPrinting = useIsPrinting();
  const { trackEvent } = useAnalytics();
  const id = useId();
  const [count, setCount] = useState(startCount);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [loadedLists, setLoadedLists] = useState({});
  const [draw, setDraw] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [clipboardMissing, setClipboardMissing] = useState(false);
  // The text last copied, so "Copied" goes away as soon as the passphrase
  // changes, and on its own after a couple of seconds.
  const [copiedText, setCopiedText] = useState(null);
  const copiedTimer = useRef(null);
  const phraseRef = useRef(null);
  // The list the reader picked last, so a slow load for a list they have
  // already switched away from doesn't replace the passphrase.
  const chosenList = useRef(DEFAULT_OPTIONS.list);
  // The word count picked last, for a list that finishes loading after the
  // reader changed the count
  const countRef = useRef(startCount);
  // How the last press on the passphrase was made: "mouse", "touch" or "pen"
  const pointerType = useRef(null);
  const [listError, setListError] = useState(false);

  // Undefined until the chosen list has loaded
  const wordlist = loadedLists[options.list];

  // Checklist item bodies stay mounted while collapsed, so inside one, wait
  // until the item is opened before loading the word list, like
  // InlineUpdateChecker. Once started it stays started, so closing and
  // reopening the item keeps the same passphrase.
  const item = useChecklistItem();
  const itemExpanded = item ? item.expanded : true;
  const [started, setStarted] = useState(itemExpanded);
  useEffect(() => {
    if (itemExpanded) setStarted(true);
  }, [itemExpanded]);

  useEffect(() => {
    if (!navigator.clipboard?.writeText) setClipboardMissing(true);
    return () => clearTimeout(copiedTimer.current);
  }, []);

  // The inline generator's "More options" link (MORE_OPTIONS_HREF) asks the
  // hero to open its Options panel. Read in the browser: the site is a static
  // export, so the query string never reaches the page's HTML.
  useEffect(() => {
    if (!isHero) return;
    const value = new URLSearchParams(window.location.search).get(OPTIONS_PARAM);
    if (value === OPTIONS_PARAM_OPEN) setOptionsOpen(true);
  }, [isHero]);

  // `started` only ever turns on, so the cleanup runs on unmount only
  useEffect(() => {
    if (!started) return;
    let unmounted = false;
    const list = DEFAULT_OPTIONS.list;
    WORDLISTS[list]()
      .then((words) => {
        if (unmounted) return;
        setLoadedLists((lists) => ({ ...lists, [list]: words }));
        // The reader may have picked the other list while this one loaded
        if (chosenList.current === list) setDraw(makeDraw(words, countRef.current));
      })
      .catch(() => {
        // No crypto.getRandomValues, or the list couldn't be downloaded.
        // Either way there's no passphrase to show, so hide the generator
        // rather than leave a placeholder that never fills in.
        if (!unmounted) setUnavailable(true);
      });
    return () => {
      unmounted = true;
    };
  }, [started]);

  useEffect(() => {
    // Same as PasscodeGenerator: don't let Back show the same passphrase again
    // from the back/forward cache. This only covers full page loads. Client
    // navigations unmount the page, so Back draws a new one, but turning on
    // `cacheComponents` in next.config.js would change that: Next would keep
    // the page alive in <Activity> and Back would show the same passphrase,
    // with no pagehide. Reset the draw when the page is hidden before turning
    // it on (see "Preserving UI state" in node_modules/next/dist/docs).
    const replaceOnPageHide = (event) => {
      if (!event.persisted) return;
      flushSync(() =>
        setDraw((current) =>
          current && wordlist ? makeDraw(wordlist, current.words.length) : current,
        ),
      );
    };
    window.addEventListener('pagehide', replaceOnPageHide);
    return () => window.removeEventListener('pagehide', replaceOnPageHide);
  }, [wordlist]);

  if (isPrinting || unavailable) return null;

  // `trigger` says which control asked for the passphrase: 'button' (New
  // passphrase), 'word_count' or 'word_list'. The event carries settings only,
  // never the passphrase: the trigger, how many words and which list. Anyone
  // can see those options on the page, so they say nothing about which words
  // came up.
  const generate = (n, trigger, fromList = wordlist, listKey = options.list) => {
    // Nothing to draw from until the list has loaded
    if (!fromList) return;
    countRef.current = n;
    setCount(n);
    setDraw(makeDraw(fromList, n));
    trackEvent({ name: 'passphrase_generated', data: { trigger, words: n, list: listKey } });
  };

  const refresh = () => {
    setRefreshes((n) => n + 1);
    generate(count, 'button');
  };

  const chooseList = async (key) => {
    const previous = chosenList.current;
    chosenList.current = key;
    setListError(false);
    setOptions((o) => ({ ...o, list: key }));
    let words = loadedLists[key];
    if (!words) {
      try {
        words = await WORDLISTS[key]();
      } catch {
        // The list couldn't be downloaded (a dropped connection, or a deploy
        // since the page loaded removed the old file). Go back to the list
        // the passphrase on screen came from, and say so, so the reader
        // doesn't think they have the longer words.
        if (chosenList.current === key) {
          chosenList.current = previous;
          setOptions((o) => ({ ...o, list: previous }));
          setListError(true);
        }
        return;
      }
    }
    if (chosenList.current !== key) return;
    setLoadedLists((lists) => ({ ...lists, [key]: words }));
    generate(countRef.current, 'word_list', words, key);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // The browser refused (some embedded browsers always do). Select the
      // passphrase instead, so the reader can copy it with their keyboard.
      if (phraseRef.current) window.getSelection()?.selectAllChildren(phraseRef.current);
      return;
    }
    setCopiedText(text);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedText(null), 2000);
  };

  const setOption = (name, value) => setOptions((o) => ({ ...o, [name]: value }));

  const resetOptions = () => {
    if (options.list !== DEFAULT_OPTIONS.list) chooseList(DEFAULT_OPTIONS.list);
    setOptions(DEFAULT_OPTIONS);
  };

  const shownWords = draw ? formatWords(draw, options) : null;
  const text = shownWords ? joinWords(shownWords, options.separator) : '';
  const bits = draw ? passphraseBits(draw.listSize, draw.words.length, options) : null;
  const copied = draw !== null && copiedText === text;
  const clickToCopy = draw !== null && !clipboardMissing;
  // A tap on a phone fires click too, and a tap is often just to look or
  // zoom. Copying then would put the passphrase on the clipboard (and into
  // keyboard clipboard history, or a synced clipboard) without the reader
  // asking. So only a mouse click copies; everyone else uses the Copy button.
  const copyOnMouseClick = () => {
    if (pointerType.current === 'mouse') copy();
  };

  const refreshIcon = (
    <RefreshCw
      key={refreshes}
      aria-hidden="true"
      className={cn(!isHero && 'h-5 w-5', refreshes > 0 && 'motion-safe:animate-half-turn')}
    />
  );

  // translate="no" so browser translation never sends the passphrase off to be
  // translated. Some things outside the page still see it and can't be
  // switched off from here: app switcher snapshots, Windows Recall, screen
  // reader speech history and AI assistants that read the page. Only mounted once there is a passphrase, so the first one
  // isn't announced on page load.
  const announcement = draw && (
    <span translate="no" className="sr-only" aria-live="polite">
      {text}
    </span>
  );

  const countPicker = (
    <fieldset className="m-0 flex min-w-0 items-center gap-2 border-0 p-0">
      <legend className="sr-only">{t('passphraseGenerator.numberOfWords')}</legend>
      <Segments
        name={`${id}-count`}
        choices={WORD_COUNTS.map((n) => ({ value: n, label: n }))}
        value={count}
        onChange={(n) => generate(n, 'word_count')}
        labelClassName="h-full min-w-9 px-2 text-[0.9375rem] tabular-nums"
        className="h-10 flex-nowrap"
      />
      <span aria-hidden="true" className="text-sm text-muted-foreground">
        {t('passphraseGenerator.words')}
      </span>
    </fieldset>
  );

  const strongPhraseLink = (chunks) => (
    <a href="https://strongphrase.net/" target="_blank" rel="noopener noreferrer" className="link">
      {chunks}
    </a>
  );

  const fill = bits === null ? 0 : meterFill(bits);

  // The bar only shows strength. The details open from the "i" button next to
  // it, on click, tap or Enter, never on hover.
  const strengthMeter = (
    <div className="flex w-full items-center gap-2.5 px-1 text-muted-foreground">
      <span aria-hidden="true" className="font-heading text-xs font-bold uppercase tracking-wider">
        {t('passphraseGenerator.strength')}
      </span>
      <div
        role="meter"
        aria-label={t('passphraseGenerator.strength')}
        aria-valuemin={EMPTY_METER_BITS}
        aria-valuemax={FULL_METER_BITS}
        aria-valuenow={bits ?? EMPTY_METER_BITS}
        aria-valuetext={
          bits === null ? undefined : t('passphraseGenerator.strengthLabel', { bits })
        }
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width,background-color] duration-300',
            bits !== null && bits < WEAK_BITS ? 'bg-warning' : 'bg-success',
          )}
          // Width follows the passphrase's bits, so it can't be a class
          style={{ width: `${fill * 100}%` }}
        />
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={bits === null}
            aria-label={
              bits === null
                ? t('passphraseGenerator.strength')
                : t('passphraseGenerator.strengthLabel', { bits })
            }
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-primary/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default"
          >
            <Info aria-hidden="true" className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          alignOffset={-8}
          collisionPadding={16}
          className="grid w-80 gap-2.5 text-sm"
        >
          {bits !== null && (
            <p className="m-0 font-heading text-base font-semibold leading-snug text-foreground">
              {t.rich('passphraseGenerator.strengthBits', {
                bits,
                // The number is what changes with each option, so it gets the
                // highlight rather than the whole line
                num: (chunks) => (
                  <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-bold tabular-nums text-primary">
                    {chunks}
                  </span>
                ),
              })}
            </p>
          )}
          <p className="m-0 text-muted-foreground">
            {t.rich('passphraseGenerator.strengthExplainer', { link: strongPhraseLink })}
          </p>
          <div className="grid gap-1">
            <p className="m-0 font-semibold text-foreground">
              {t('passphraseGenerator.perLetter')}
            </p>
            <dl className="m-0 grid grid-cols-[auto_auto] justify-start gap-x-3 gap-y-0.5 text-muted-foreground">
              {Object.keys(WORDLISTS).map((key) => (
                <Fragment key={key}>
                  <dt className={cn(key === options.list && 'font-semibold text-foreground')}>
                    {t(`passphraseGenerator.optionsPanel.${LIST_LABELS[key][0]}`)}
                  </dt>
                  <dd
                    className={cn(
                      'm-0 tabular-nums',
                      key === options.list && 'font-semibold text-foreground',
                    )}
                  >
                    {t('passphraseGenerator.bitsPerLetter', { bits: LIST_BITS_PER_LETTER[key] })}
                  </dd>
                </Fragment>
              ))}
            </dl>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );

  const shortWarning = !hideWarning && bits !== null && bits < WEAK_BITS && (
    <p className="m-0 flex items-start gap-2 justify-self-stretch rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <span>{t('passphraseGenerator.shortWarning', { count })}</span>
    </p>
  );

  const optionLabelClasses =
    'font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground';

  const copyButton = !clipboardMissing && (
    <Button
      type="button"
      variant="outline"
      onClick={copy}
      disabled={!draw}
      title={t('passphraseGenerator.copy')}
      className={cn(TOOLBAR_BUTTON_CLASSES, 'px-3 sm:px-3.5')}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {/* The label stays "Copy" so the button never changes width and wraps
          the toolbar. The pill on the passphrase says "Copied", and the live
          region announces it. */}
      <span className="sr-only sm:not-sr-only">{t('passphraseGenerator.copy')}</span>
    </Button>
  );

  const copiedAnnouncement = (
    <span className="sr-only" aria-live="polite">
      {copied ? t('passphraseGenerator.copied') : ''}
    </span>
  );

  // Straddles the top edge of the passphrase box so it never covers the
  // words. It fades back out when `copied` turns off two seconds later.
  const copiedPill = (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 font-heading text-sm font-semibold text-primary-foreground shadow-sm transition-opacity duration-500',
        copied ? 'opacity-100' : 'opacity-0',
      )}
    >
      <Check className="h-3.5 w-3.5" />
      {t('passphraseGenerator.copied')}
    </span>
  );

  const phrase = (className) => (
    <span
      key={text || 'pending'}
      ref={phraseRef}
      translate="no"
      aria-hidden="true"
      className={cn(
        'max-w-full text-balance break-words font-mono font-semibold leading-snug text-foreground',
        className,
        draw ? NEW_PHRASE_CLASSES : PENDING_CLASSES,
      )}
    >
      {shownWords ? (
        <PassphraseWords words={shownWords} separator={options.separator} />
      ) : (
        PENDING_PLACEHOLDER
      )}
    </span>
  );

  // Clicking the passphrase copies it too. This is for mice only (see
  // copyOnMouseClick): the Copy button is the way in for touch, keyboards and
  // screen readers, so the passphrase doesn't add a second tab stop that does
  // the same thing.
  const clickToCopyProps = {
    onPointerDown: (event) => (pointerType.current = event.pointerType),
    onClick: clickToCopy ? copyOnMouseClick : undefined,
    title: clickToCopy ? t('passphraseGenerator.copy') : undefined,
  };

  const label = (
    <span
      id={`${id}-label`}
      className="font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground"
    >
      {t('passphraseGenerator.label')}
    </span>
  );

  // Opens under the toolbar, inside the card, so the passphrase and strength
  // bar stay in view while the reader changes options. Labels sit to the left
  // of each control on wider screens and above it on phones. The panel has to
  // clip for its open and close animation, so the inner padding leaves room
  // for focus outlines and hover backgrounds on the controls at its edges.
  const optionsPanel = (
    <CollapsibleContent className="w-full overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
      <div className="grid gap-x-4 gap-y-3 border-t border-border px-1 pb-1 pt-4 text-sm sm:grid-cols-[auto_1fr] sm:items-baseline">
        <span id={`${id}-list-label`} className={optionLabelClasses}>
          {t('passphraseGenerator.optionsPanel.wordList')}
        </span>
        <div className="grid gap-1.5">
          <Segments
            name={`${id}-list`}
            role="radiogroup"
            aria-labelledby={`${id}-list-label`}
            choices={Object.keys(WORDLISTS).map((key) => ({
              value: key,
              label: t(`passphraseGenerator.optionsPanel.${LIST_LABELS[key][0]}`),
            }))}
            value={options.list}
            onChange={chooseList}
            labelClassName="h-9 text-sm"
            className="justify-self-start"
          />
          {/* Only the chosen list's description, to keep the panel short */}
          <p className="m-0 text-muted-foreground">
            {t(`passphraseGenerator.optionsPanel.${LIST_LABELS[options.list][1]}`, {
              bits: LIST_BITS_PER_LETTER[options.list],
            })}
          </p>
          {/* Always in the tree so screen readers announce the error when it
              appears */}
          <p role="status" className={cn('m-0 text-destructive', !listError && 'sr-only')}>
            {listError ? t('passphraseGenerator.optionsPanel.listLoadError') : ''}
          </p>
        </div>

        <span id={`${id}-separator-label`} className={optionLabelClasses}>
          {t('passphraseGenerator.optionsPanel.separator')}
        </span>
        <Segments
          name={`${id}-separator`}
          role="radiogroup"
          aria-labelledby={`${id}-separator-label`}
          choices={Object.keys(SEPARATORS).map((key) => ({
            value: key,
            label: t(`passphraseGenerator.optionsPanel.${SEPARATOR_LABELS[key]}`),
          }))}
          value={options.separator}
          onChange={(key) => setOption('separator', key)}
          labelClassName="h-9 text-sm"
          className="justify-self-start"
        />

        {/* The checkbox labels say what each one does, so the group's name is
            for screen readers only, which saves a row */}
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-x-5 gap-y-2 border-0 p-0 sm:col-start-2">
          <legend className="sr-only">{t('passphraseGenerator.optionsPanel.extras')}</legend>
          {['capitalize', 'addNumber', 'addSymbol'].map((name) => (
            <div key={name} className="flex items-center gap-2">
              <Checkbox
                id={`${id}-${name}`}
                checked={options[name]}
                onCheckedChange={(checked) => setOption(name, checked === true)}
              />
              <label htmlFor={`${id}-${name}`} className="cursor-pointer text-foreground">
                {t(`passphraseGenerator.optionsPanel.${name}`)}
              </label>
            </div>
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 sm:col-span-2">
          <p className="m-0 text-xs text-muted-foreground">
            {t.rich('passphraseGenerator.optionsPanel.listCredit', {
              link: (chunks) => (
                <a
                  href="https://sts10.github.io/2023/04/03/orchard-street-wordlists.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetOptions}
            className="text-muted-foreground"
          >
            {t('passphraseGenerator.optionsPanel.reset')}
          </Button>
        </div>
      </div>
    </CollapsibleContent>
  );

  // Inline, inside a checklist item step: the same card as the inline
  // PasscodeGenerator. New passphrase is an icon inside the passphrase box,
  // with the word count, Copy and a link to the full generator on
  // /passphrase/ under it. No strength meter or Options panel, to keep the
  // step short.
  if (!isHero) {
    return (
      <>
        <NoScriptNotice className="mb-1 mt-3 max-w-xl" />
        <div
          data-passphrase-generator
          data-pagefind-ignore
          className="not-prose mb-1 mt-3 grid w-full max-w-xl gap-2 print:hidden no-js:hidden"
        >
          {/* A group, not a section: a landmark for every generator in a
            guide would crowd the page's landmark list */}
          <div role="group" aria-labelledby={`${id}-label`} className={INLINE_CARD_CLASSES}>
            {label}
            <div className="relative flex min-h-12 items-center gap-1 rounded-lg border border-primary/20 bg-muted pl-3.5">
              {copiedPill}
              <div
                {...clickToCopyProps}
                className={cn('min-w-0 flex-1 py-2.5', clickToCopy && 'cursor-pointer')}
              >
                {phrase('block min-h-7 text-lg sm:text-xl')}
              </div>
              {announcement}
              <GeneratorRefreshButton
                label={t('passphraseGenerator.newPassphrase')}
                onClick={refresh}
                disabled={!draw}
              >
                {refreshIcon}
              </GeneratorRefreshButton>
            </div>
            {shortWarning}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
              {countPicker}
              {copyButton}
              <Link href={MORE_OPTIONS_HREF} className="link text-sm">
                {t('passphraseGenerator.moreOptions')}
              </Link>
            </div>
            {copiedAnnouncement}
          </div>
          <p className="m-0 flex items-start gap-2 px-1 text-sm text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('passphraseGenerator.privacyInline')}</span>
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <NoScriptNotice className="mx-auto max-w-2xl" />
      <div
        id={anchorId}
        data-passphrase-generator
        data-pagefind-ignore
        className="not-prose mx-auto grid w-full max-w-2xl gap-3.5 print:hidden no-js:hidden"
      >
        <section
          aria-labelledby={`${id}-label`}
          className="grid justify-items-center gap-4 rounded-2xl border border-primary/20 bg-card p-4 shadow-sm sm:p-6"
        >
          {label}
          <div
            {...clickToCopyProps}
            className={cn(
              'relative grid min-h-[6.25rem] w-full place-items-center rounded-xl border border-primary/20 bg-muted px-3 py-4 transition-colors sm:min-h-[7.5rem] sm:px-6',
              clickToCopy && 'cursor-pointer hover:border-primary/60',
            )}
          >
            {copiedPill}
            {phrase('text-center text-2xl sm:text-[2rem]')}
            {announcement}
          </div>
          {strengthMeter}
          {shortWarning}
          <Collapsible
            open={optionsOpen}
            onOpenChange={setOptionsOpen}
            className="grid w-full justify-items-center gap-4"
          >
            {/* One row: actions on the left, settings on the right. On phones it
            wraps into those two groups, with Copy and Options as icons. */}
            <div className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={refresh}
                  disabled={!draw}
                  className={TOOLBAR_BUTTON_CLASSES}
                >
                  {refreshIcon}
                  {t('passphraseGenerator.newPassphrase')}
                </Button>
                {copyButton}
              </div>
              <div aria-hidden="true" className="hidden h-6 w-px bg-border md:block" />
              <div className="flex flex-wrap items-center gap-2">
                {countPicker}
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    title={t('passphraseGenerator.options')}
                    className={cn(
                      TOOLBAR_BUTTON_CLASSES,
                      'px-3 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground sm:px-3.5',
                    )}
                  >
                    <SlidersHorizontal aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">
                      {t('passphraseGenerator.options')}
                    </span>
                  </Button>
                </CollapsibleTrigger>
              </div>
              {copiedAnnouncement}
            </div>
            {optionsPanel}
          </Collapsible>
        </section>
        <p className="m-0 flex items-start gap-2 px-1 text-sm text-muted-foreground">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t.rich('passphraseGenerator.privacy', {
              // The password manager checklist item is pinned open further down
              // /passphrase/, so jump to it there. A bare hash keeps the reader
              // on the current page in every locale, so this isn't the Link
              // component.
              link: (chunks) => (
                <a href="#password-manager" className="link">
                  {chunks}
                </a>
              ),
            })}
          </span>
        </p>
      </div>
    </>
  );
}
