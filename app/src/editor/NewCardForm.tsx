/**
 * A new card, made from the pin picker ("+ New card…") when the hosts bring up something the
 * draft has no card for. It asks for what evidence.json needs: a title, a type and an ID (made
 * from the title, and changeable), plus an optional caption. The limits come from the schema.
 *
 * Types that show a picture (photo, document, map, clipping, location) get one later: the
 * form says how. Note and person cards are typed and need nothing else.
 */
import { useId, useMemo, useState, type FormEvent } from 'react';
import config from '../../../redstring.config.json';
import evidenceSchema from '../../../schema/evidence.schema.json';
import type { EvidenceType } from '../data/types.generated.ts';
import { evidenceId } from './evidenceFile.ts';
import styles from './editor.module.css';

/** What the form makes: the fields of a new card that aren't about where it sits. */
export interface NewCardFields {
  /** Its ID, unique in the episode. */
  id: string;
  /** What kind of item it is. */
  type: EvidenceType;
  /** Its title. */
  title: string;
  /** A short note of our own, or `undefined` for none. */
  caption: string | undefined;
}

/** Props for {@link NewCardForm}. */
export interface NewCardFormProps {
  /** What to start the title with (what was typed in the picker's search). */
  initialTitle: string;
  /** The IDs already used in the episode. */
  takenIds: ReadonlySet<string>;
  /** The episode's slug, for the picture command. */
  slug: string;
  /** Makes the card (and pins it). */
  onCreate: (fields: NewCardFields) => void;
  /** Goes back to the list of cards. */
  onBack: () => void;
}

/** The evidence schema's definitions, for its limits and patterns. */
const { $defs } = evidenceSchema;

/** An evidence item's fields in the schema. */
const { properties } = $defs.Evidence;

/** The longest a title may be. */
const TITLE_MAX = properties.title.maxLength;

/** The longest a caption may be. */
const CAPTION_MAX = properties.caption.maxLength;

/** What an ID must look like. */
const ID_PATTERN = new RegExp($defs.EvidenceId.pattern);

/** The types, each with what it means for the card. */
const TYPES: readonly { type: EvidenceType; note: string }[] = [
  { type: 'note', note: 'typed card' },
  { type: 'person', note: 'typed card' },
  { type: 'photo', note: 'needs a picture' },
  { type: 'document', note: 'needs a picture' },
  { type: 'map', note: 'needs a picture' },
  { type: 'clipping', note: 'needs a picture' },
  { type: 'location', note: 'needs a picture' },
];

/** The form for a new card. */
export function NewCardForm(props: NewCardFormProps) {
  const { initialTitle, takenIds, slug, onCreate, onBack } = props;
  const [title, setTitle] = useState(initialTitle);
  const [type, setType] = useState<EvidenceType>('note');
  const [caption, setCaption] = useState('');
  /** The ID typed by hand, or `null` while it follows the title. */
  const [ownId, setOwnId] = useState<string | null>(null);
  const idHelpId = useId();
  const madeId = useMemo(
    () => evidenceId(title, takenIds, config.editor.evidenceIdMaxLength),
    [title, takenIds],
  );
  const id = ownId ?? madeId;
  const idTaken = takenIds.has(id);
  const idWellFormed = ID_PATTERN.test(id);
  const needsPicture = TYPES.find((entry) => entry.type === type)?.note === 'needs a picture';
  const ready = title.trim() !== '' && idWellFormed && !idTaken;

  /** "Pin new card", or Enter. */
  const submit = (event: FormEvent) => {
    const trimmedCaption = caption.trim();

    event.preventDefault();

    if (!ready) {
      return;
    }

    onCreate({
      id,
      type,
      title: title.trim(),
      caption: trimmedCaption === '' ? undefined : trimmedCaption,
    });
  };

  return (
    <form onSubmit={submit}>
      <label className={styles.field}>
        Title
        <input
          className={styles.search}
          value={title}
          maxLength={TITLE_MAX}
          required
          autoFocus
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
      </label>
      <label className={styles.field}>
        Type
        <select
          className={styles.search}
          value={type}
          onChange={(event) => setType(event.currentTarget.value as EvidenceType)}
        >
          {TYPES.map((entry) => (
            <option key={entry.type} value={entry.type}>
              {entry.type} ({entry.note})
            </option>
          ))}
        </select>
      </label>
      {needsPicture && (
        <p className={styles.dialogNote}>
          Until it has a picture the card shows a placeholder, and the episode has to stay
          "drafted". Find one with: npm run images -- suggest {slug}
        </p>
      )}
      <label className={styles.field}>
        ID
        <input
          className={styles.search}
          value={id}
          aria-describedby={idHelpId}
          aria-invalid={!idWellFormed || idTaken}
          onChange={(event) => setOwnId(event.currentTarget.value)}
        />
      </label>
      <p id={idHelpId} className={styles.dialogNote}>
        {idTaken && 'Another card has this ID. '}
        {!idWellFormed && 'Lower-case letters and numbers, with dashes between words. '}
        Cues refer to the card by it.
      </p>
      <label className={styles.field}>
        Caption (optional, in our own words)
        <textarea
          className={styles.search}
          value={caption}
          maxLength={CAPTION_MAX}
          rows={2}
          onChange={(event) => setCaption(event.currentTarget.value)}
        />
      </label>
      <div className={styles.dialogButtons}>
        <button type="button" className={styles.ghostButton} onClick={onBack}>
          Back
        </button>
        <button type="submit" className={styles.button} disabled={!ready}>
          Pin new card
        </button>
      </div>
    </form>
  );
}
