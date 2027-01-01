/**
 * Tag mode's steps for adding a cue at the moment the hosts bring something up:
 *
 * - P: the episode pauses and the card picker opens, listing the cards not on the board at
 *   that moment. Choosing one pins it then; a card pinned later has its pin moved instead.
 *   A new card made there is added to evidence.json and pinned then.
 * - C: the episode pauses, then the first card selected on the board is where the string
 *   starts, and the second where it goes; a label step adds it.
 *
 * Either way the moment is taken when the key is pressed, and the episode plays on after if
 * it was playing. Cancelling adds nothing.
 */
import { useMemo, useState } from 'react';
import type { BoardPlacement, Cue, Evidence } from '../data/types.generated.ts';
import type { NewCardFields } from './NewCardForm.tsx';
import type { PlaybackClock } from '../player/clock.ts';
import type { PinChoice } from './PinPicker.tsx';
import { cueTime, type ReviewAction } from './review.ts';

/** A moment held while a cue is being made. */
interface HeldMoment {
  /** The moment, in seconds, rounded as cues.json keeps it. */
  t: number;
  /** Whether the episode was playing, so it plays on after. */
  resume: boolean;
}

/** A string being made: its moment, and the cards chosen so far. */
export interface StringInProgress extends HeldMoment {
  /** The card it starts from, once chosen. */
  from: string | null;
  /** The card it goes to, once chosen: then the label step shows. */
  to: string | null;
}

/** What {@link useTagging} needs. */
export interface TaggingOptions {
  /** The episode's clock. */
  clock: PlaybackClock;
  /** Every evidence item. */
  evidence: readonly Evidence[];
  /** The cues kept, sorted by time. */
  kept: readonly Cue[];
  /** Where a new card goes. */
  placeNewCard: () => BoardPlacement;
  /** Changes the review without playing anything (the episode carries on where it was). */
  change: (action: ReviewAction) => void;
}

/** Tag mode's state and steps. */
export interface Tagging {
  /** The moment being pinned at, while the card picker is open. */
  pinAt: HeldMoment | null;
  /** The cards the picker lists: the next one pinned first, then those no cue pins. */
  pinChoices: PinChoice[];
  /** Holds the moment and opens the card picker. */
  startPin: () => void;
  /** Pins a card at the held moment. */
  choosePin: (choice: PinChoice) => void;
  /** Makes a new card and pins it at the held moment. */
  createCard: (fields: NewCardFields) => void;
  /** Closes the picker without pinning. */
  cancelPin: () => void;
  /** The string being made, or `null`. */
  string: StringInProgress | null;
  /** Holds the moment and starts a string (or, if one is being made, cancels it). */
  startString: () => void;
  /** A card selected on the board while a string is being made. */
  chooseCard: (item: Evidence) => void;
  /** Adds the string with its label (empty = none). */
  addString: (label: string) => void;
  /** Cancels the string. */
  cancelString: () => void;
}

/**
 * Tag mode's steps.
 *
 * @param options The clock, cards and cues, and how to change the review.
 */
export function useTagging(options: TaggingOptions): Tagging {
  const { clock, evidence, kept, placeNewCard, change } = options;
  const [pinAt, setPinAt] = useState<HeldMoment | null>(null);
  const [string, setString] = useState<StringInProgress | null>(null);

  const pinChoices = useMemo(() => {
    if (!pinAt) {
      return [];
    }

    const firstPins = new Map<string, number>();

    for (const cue of kept) {
      const firstPin = cue.action === 'pin' && !firstPins.has(cue.evidence);

      if (firstPin) {
        firstPins.set(cue.evidence, cue.t);
      }
    }

    const later = evidence
      .filter((item) => (firstPins.get(item.id) ?? -Infinity) > pinAt.t)
      .map((item) => ({ item, pinnedAt: firstPins.get(item.id) }))
      .sort((first, second) => (first.pinnedAt ?? 0) - (second.pinnedAt ?? 0));
    const never = evidence
      .filter((item) => !firstPins.has(item.id))
      .map((item) => ({ item, pinnedAt: undefined }));

    return [...later, ...never];
  }, [pinAt, evidence, kept]);

  /** Pauses the episode and notes the moment. */
  const hold = (): HeldMoment => {
    const { time, playing } = clock.now();

    clock.pause();

    return { t: cueTime(time), resume: playing };
  };

  /** Plays on after a step, if the episode was playing. */
  const playOn = (moment: HeldMoment) => {
    if (moment.resume) {
      clock.play();
    }
  };

  const startPin = () => {
    setString(null);
    setPinAt(hold());
  };

  const choosePin = (choice: PinChoice) => {
    if (!pinAt) {
      return;
    }

    const laterPin = kept.find(
      (cue) => cue.action === 'pin' && cue.evidence === choice.item.id && cue.t > pinAt.t,
    );

    if (laterPin) {
      change({ type: 'retime', id: laterPin.id, t: pinAt.t });
    } else {
      change({ type: 'add', cue: { t: pinAt.t, action: 'pin', evidence: choice.item.id } });
    }

    setPinAt(null);
    playOn(pinAt);
  };

  const createCard = (fields: NewCardFields) => {
    if (!pinAt) {
      return;
    }

    const { id, type, title, caption } = fields;
    /* Keys in the schema's order, so evidence.json's diff is only the new card. */
    const item: Evidence = {
      id,
      type,
      title,
      ...(caption === undefined ? {} : { caption }),
      board: placeNewCard(),
    };

    change({ type: 'addCard', item, t: pinAt.t });
    setPinAt(null);
    playOn(pinAt);
  };

  const cancelPin = () => {
    if (pinAt) {
      playOn(pinAt);
    }

    setPinAt(null);
  };

  const startString = () => {
    if (string) {
      playOn(string);
      setString(null);

      return;
    }

    setString({ ...hold(), from: null, to: null });
  };

  const chooseCard = (item: Evidence) => {
    if (!string) {
      return;
    }

    if (string.from === null) {
      setString({ ...string, from: item.id });

      return;
    }

    if (item.id !== string.from) {
      setString({ ...string, to: item.id });
    }
  };

  const addString = (label: string) => {
    const from = string?.from;
    const to = string?.to;

    if (!string || !from || !to) {
      return;
    }

    const labeled = label === '' ? {} : { label };

    change({ type: 'add', cue: { t: string.t, action: 'connect', from, to, ...labeled } });
    setString(null);
    playOn(string);
  };

  const cancelString = () => {
    if (string) {
      playOn(string);
    }

    setString(null);
  };

  return {
    pinAt,
    pinChoices,
    startPin,
    choosePin,
    createCard,
    cancelPin,
    string,
    startString,
    chooseCard,
    addString,
    cancelString,
  };
}
