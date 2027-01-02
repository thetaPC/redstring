/**
 * Types and loader for redstring.config.json, the one file that holds every hard-coded
 * limit. When you add a setting there, add it to {@link RedstringConfig} too, with a doc
 * comment that says what it does and its unit.
 */
import { readFileSync } from 'node:fs';
import type { EvidenceType } from '../../app/src/data/types.generated.ts';
import { CONFIG_PATH } from './paths.ts';

/** A card's size in board units. */
export interface CardSize {
  /** Width. */
  width: number;
  /** Height. */
  height: number;
}

/** The contents of `redstring.config.json`: every hard-coded limit in the project. */
export interface RedstringConfig {
  /** Rules for pull request titles, checked by tools/ci/check-pr-title.ts. */
  prTitle: {
    /** Allowed Conventional Commits types, e.g. `feat`, `fix`, `docs`. */
    types: string[];
    /** Maximum title length in characters, so the squash commit's subject stays readable. */
    maxLength: number;
  };
  /** How values are shown in the app. */
  display: {
    /**
     * Locale for dates shown in the app: `en-US` gives "July 20, 2020"; `auto` follows each
     * visitor's browser language. Data always stores `yyyy-mm-dd`.
     */
    dateLocale: string;
  };
  /** Which layout a screen gets. */
  layout: {
    /**
     * Screens up to this wide, in CSS pixels, get the phone layout of an episode's page: the
     * player below the board, a one-line header, and no string numbers or keyboard hints.
     */
    phoneMaxWidthPx: number;
    /**
     * Touch screens held sideways (wider than tall) and at most this tall, in CSS pixels, get
     * the phone layout sideways: the header and player in a column beside the board. A short
     * computer window (no touch) keeps the computer layout.
     */
    phoneLandscapeMaxHeightPx: number;
  };
  /** Board layout and camera. Sizes are in board units (pixels at zoom 1). */
  board: {
    /**
     * Default card size for each evidence type (an item's `board.width` and `board.height`
     * override it). Cards don't grow to fit their content, so a face-down card is exactly
     * the size of its face. Images are cropped and long text fades out on the card; the
     * lightbox shows everything.
     */
    cardSizes: Record<EvidenceType, CardSize>;
    /**
     * Cork left around the outermost cards. The cork is drawn just big enough for the
     * episode's cards plus this margin.
     */
    boardPadding: number;
    /**
     * Tab order reads the board row by row: a card is in the same row as the row's highest
     * card if its middle is at most this far below that card's middle, in board units.
     */
    readingRowTolerance: number;
    /**
     * Average width of one character of a string label, used to estimate label sizes so
     * labels can be placed clear of cards without measuring the page.
     */
    labelCharWidth: number;
    /** Height of one line of label text. */
    labelLineHeight: number;
    /** Padding inside a label box, left and right. */
    labelPaddingX: number;
    /** Padding inside a label box, top and bottom. */
    labelPaddingY: number;
    /** Widest a label box gets before its text wraps. */
    labelMaxWidth: number;
    /** Space kept between a label and any card. */
    labelClearance: number;
    /** Space between a card being dragged in the editor and its position readout, under it. */
    dragReadoutGap: number;
    /**
     * Space to keep around a picked card or string label when the board centers it, in screen
     * pixels.
     */
    viewMargin: number;
    /**
     * How far out from a picked card its strings' numbers sit, in board units: far enough
     * that they don't crowd the card.
     */
    stringNumberGap: number;
    /** Room one string number needs, in board units: its width plus a little space. */
    stringNumberRoom: number;
    /**
     * In the lightbox, how far a string's tag stays from the screen's left/right (x) and
     * top/bottom (y) edges, in screen pixels, so the whole tag stays on screen.
     */
    lightboxTagMargin: { x: number; y: number };
    /**
     * In the lightbox, how far out along its string a tag sits: 0 at the item's panel, 1 at
     * the screen's edge.
     */
    lightboxTagAt: number;
    /** In the lightbox, the smallest space between two tags' boxes, in screen pixels. */
    lightboxTagGap: number;
    /** In the lightbox, the average width of one character of a tag's title, to size tags before they're measured. */
    lightboxTagCharWidth: number;
    /** In the lightbox, the widest a tag gets before its title wraps, in screen pixels. */
    lightboxTagMaxWidth: number;
    /** Distance from a card's top edge to its pushpin. Strings attach at the pin. */
    pinOffset: number;
    /**
     * Pushpin colors: each card's pin gets one, picked by its evidence ID. `head` is the
     * top of the pin, `side` the darker side seen at an angle.
     */
    pinColors: { head: string; side: string }[];
    /** Sticky-note colors for `note` cards, picked by evidence ID. */
    stickyNoteColors: string[];
    /** How long the pushpin takes to come out before a card turns over, in milliseconds. */
    pinOutMs: number;
    /** How long a card takes to turn over when its item is pinned, in milliseconds. */
    flipMs: number;
    /** How long the pushpin takes to go back in after the card has turned, in milliseconds. */
    pinInMs: number;
    /** How much a string sags, as a fraction of its length. */
    stringSagRatio: number;
    /** Smallest sag for short strings. */
    stringSagMin: number;
    /** Largest sag for long strings. */
    stringSagMax: number;
    /**
     * The zoom at which cards and labels are readable (1 = actual size). Picking a card or a
     * string centers it and zooms in at least this far.
     */
    readableZoom: number;
    /** How far out the viewer can zoom (1 = actual size). */
    minZoom: number;
    /** How far in the viewer can zoom. */
    maxZoom: number;
    /**
     * Zoom per pixel scrolled with a mouse wheel or two-finger scroll. Zoom is multiplied by
     * e^(−speed × pixels), so one wheel notch (about 100 px) zooms by the same percentage
     * at any zoom level: 0.0015 is about 14% a notch.
     */
    wheelZoomSpeed: number;
    /** Same as `wheelZoomSpeed`, for trackpad pinches (which report much smaller distances). */
    pinchZoomSpeed: number;
    /** How long camera moves take, in milliseconds (0 when the user prefers reduced motion). */
    cameraAnimationMs: number;
  };
  /** Limits for evidence images in `episodes/<slug>/img/`. */
  images: {
    /** File extensions an image may have, with the dot, e.g. `.webp`. */
    allowedExtensions: string[];
    /** Maximum length of the image's longer side, in pixels. */
    maxLongEdgePx: number;
    /** Maximum file size, in bytes. */
    maxBytes: number;
    /** Settings for the image tool, which finds pictures on Wikimedia Commons. */
    search: {
      /** The Commons API's address. */
      apiUrl: string;
      /** How many files to search for per card (before dropping those we can't use). */
      resultsPerCard: number;
      /** Width of the previews in the list of candidates, in pixels. */
      previewWidthPx: number;
      /** WebP quality a picture is saved at first, 0 to 100. */
      webpQuality: number;
      /** Lowest WebP quality tried to fit `maxBytes`. */
      minWebpQuality: number;
      /** How much the quality drops each try. */
      qualityStep: number;
    };
  };
  /** Defaults and limits for cues. */
  cues: {
    /** Maximum length of a `connect` cue's label, in characters. */
    connectLabelMaxLength: number;
  };
  /** Settings for the card tool (`npm run cards`), which draws typed cards for documents. */
  typedCards: {
    /** Image width, in pixels. */
    widthPx: number;
    /** Image height, in pixels. */
    heightPx: number;
    /** Blank space around the text, in pixels. */
    marginPx: number;
    /** Type size, in pixels. */
    fontSizePx: number;
    /** Line spacing, as a multiple of the type size. */
    lineHeight: number;
    /** The width every letter takes (a typewriter's fixed pitch), as a fraction of the type size. */
    charWidthEm: number;
    /** WebP quality, from 0 to 100. */
    webpQuality: number;
  };
  /** Settings for the map tool (`npm run map`), which makes still maps from OpenStreetMap. */
  maps: {
    /** Tile address, with `{z}`, `{x}` and `{y}` for the zoom, column and row. */
    tileUrl: string;
    /** Picture width, in pixels. */
    widthPx: number;
    /** Picture height, in pixels. */
    heightPx: number;
    /** The most tiles one picture may download (OpenStreetMap forbids bulk downloads). */
    maxTiles: number;
    /** WebP quality, from 0 to 100. */
    webpQuality: number;
  };
  /** Links to the project's GitHub repository. */
  repo: {
    /** The repository's home page, e.g. `https://github.com/<owner>/<repo>`. */
    url: string;
    /** The repository's "new issue" page, e.g. `https://github.com/<owner>/<repo>/issues/new`. */
    newIssueUrl: string;
    /** File name of the issue form (in `.github/ISSUE_TEMPLATE/`) for reporting a problem with an evidence item. */
    evidenceIssueTemplate: string;
    /** File name of the issue form (in `.github/ISSUE_TEMPLATE/`) for reporting a problem with the site itself. */
    siteIssueTemplate: string;
  };
  /** Timing for the player and the editor. */
  player: {
    /** How often the clock reads the YouTube player's current time while playing, in Hz. */
    clockSampleHz: number;
    /**
     * How far a player's reported length, or the main source's recorded length, may differ
     * from the expected length before timing is considered off, in seconds.
     */
    durationToleranceSec: number;
    /**
     * "Jump there" in the lightbox starts the episode this many seconds before the item is
     * pinned, so the viewer hears the lead-up and sees its card turn over.
     */
    jumpLeadSec: number;
    /**
     * How far off the position must be to count as the listener jumping with the player's
     * own controls, in seconds. Spotify reports its position only about once a second, and
     * the clock estimates the time in between: a report this far from the estimate is a
     * jump. YouTube reports it on every read: the position moving this far from where it
     * should be is a jump.
     */
    seekDetectSec: number;
    /** Height of the Spotify embed in pixels. Spotify's layouts are 80 (compact) and 152. */
    spotifyEmbedHeight: number;
    /**
     * How long a player may take to load before the dock says it's still loading and links
     * to the episode on Spotify or YouTube, in seconds.
     */
    slowLoadSec: number;
    /** A `focus` cue moves the camera only if the user hasn't moved it for this long, in seconds. */
    focusIdleSec: number;
    /** In review mode, how far before a cue the video jumps to, in seconds. */
    reviewPrerollSec: number;
    /** Editor nudge step for the Left and Right arrow keys, in seconds. */
    nudgeSmallSec: number;
    /** Editor nudge step for Shift with the Left and Right arrow keys, in seconds. */
    nudgeLargeSec: number;
  };
  /** The old computer on the home page. */
  home: {
    /** How many steps each monitor knob turns through, from all the way down (0) to all the way up. */
    knobSteps: number;
    /** How far a knob turns from all the way down to all the way up, in degrees. */
    knobTurnDegrees: number;
    /**
     * The lowest WCAG contrast ratio any text on the screen may have with what's behind it,
     * however the knobs are turned. 4.5 is WCAG's AA level for normal text.
     */
    minTextContrast: number;
  };
  /** The first-visit tours that show how each page works. */
  guide: {
    /**
     * How long a tour waits after its page appears before it starts, in milliseconds, so
     * the page has settled first (the home screen warms up for 700 ms).
     */
    startDelayMs: number;
  };
  /** Settings for the editor (`/edit/<slug>`, on the dev server only). */
  editor: {
    /** Reviewing a cue starts the episode this long before it, in seconds. */
    reviewLeadSec: number;
    /** How far the arrow keys move a cue's time, in seconds. */
    nudgeSec: number;
    /** How far Shift with the arrow keys moves it, in seconds. */
    bigNudgeSec: number;
    /** How far the pointer must go before a card starts to drag, in screen pixels. */
    dragThresholdPx: number;
    /** How much Alt+drag tilts a card, in degrees per pixel moved across. */
    tiltDegreesPerPx: number;
    /** How far below the lowest card a new card goes, in board units. */
    newCardGap: number;
    /** The longest ID made from a new card's title, before a number is added to make it unique. */
    evidenceIdMaxLength: number;
    /** How far an arrow key moves a card being moved with the keys, in board units. */
    moveStep: number;
    /** How far Shift with an arrow key moves it. */
    bigMoveStep: number;
    /** How far [ or ] tilts it, in degrees. */
    tiltStep: number;
    /** How far Shift with [ or ] tilts it. */
    bigTiltStep: number;
  };
  /** Settings for the `draft` tool, which checks an AI's draft of a board and writes it out. */
  draft: {
    /**
     * Fewest words a quote may have. Each item's quote says when it comes up, so it has to be
     * long enough to be found in only one place in the transcript.
     */
    minQuoteWords: number;
    /** A string goes up this long after the later of its two cards is pinned, in seconds. */
    connectAfterPinSec: number;
    /**
     * Most words in a row a caption or title may copy from the transcript. Captions are our
     * own words, never transcript excerpts.
     */
    maxCopiedCaptionWords: number;
    /** Space between the board's edge and the first row and column of new cards, in board units. */
    layoutMargin: number;
    /** Space between new cards side by side, in board units. */
    layoutGapX: number;
    /** Space between rows of new cards, in board units. */
    layoutGapY: number;
    /** New cards are tilted by up to this much either way, in degrees. */
    maxTiltDegrees: number;
    /**
     * `redstring-draft eval` matches a drafted card with a hand-tagged card that has another
     * ID only if they are pinned at most this far apart, in seconds.
     */
    evalWindowSec: number;
  };
  /** Settings for the `fetch` tool that downloads an episode's audio for transcribing. */
  fetch: {
    /** The podcast's public RSS feed. Episodes are found in it by title. */
    feedUrl: string;
    /** The User-Agent sent with feed and audio requests. Generic on purpose: no personal details. */
    userAgent: string;
  };
  /** Settings for the `transcribe` tool. */
  transcribe: {
    /** Spoken language, as an ISO 639-1 code (e.g. `en`). Setting it skips language detection. */
    language: string;
    /** Model used on Apple Silicon Macs (mlx-whisper, which runs on the Mac's GPU). */
    mlxModel: string;
    /** Model used everywhere else (faster-whisper). */
    fasterWhisperModel: string;
    /** The readable transcript starts a new paragraph after a pause this long, in seconds. */
    paragraphGapSec: number;
    /** The readable transcript starts a new paragraph after this much speech, in seconds. */
    paragraphMaxSec: number;
  };
}

/**
 * Reads `redstring.config.json`.
 *
 * @param file Path to the config file. Defaults to the one at the repo root.
 */
export function loadConfig(file = CONFIG_PATH): RedstringConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as RedstringConfig;
}
