/**
 * Writes the episode files' JSON as the repo keeps it, the way Prettier formats JSON: each
 * value on one line when it fits, spread over lines when it doesn't. The editor's export, the
 * card and picture tools and the draft tool (draft.py's `format_json`) all write it this way,
 * so a pull request's diff shows only real changes. Pure: it runs in the browser and in Node.
 */
/**
 * One JSON value on one line, spaced as Prettier spaces it: `{ "a": 1 }`, `[1, 2]`.
 *
 * @param value Any JSON value.
 */
function flat(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(flat).join(', ')}]`;
  }

  const isObject = typeof value === 'object' && value !== null;

  if (!isObject) {
    return JSON.stringify(value);
  }

  const entries = Object.entries(value);

  if (entries.length === 0) {
    return '{}';
  }

  return `{ ${entries.map(([key, entry]) => `${JSON.stringify(key)}: ${flat(entry)}`).join(', ')} }`;
}

/**
 * JSON formatted as Prettier formats it (and as the draft tool writes it): on one line when
 * it fits in `printWidth`, spread over lines, 2 spaces in, when it doesn't.
 *
 * @param value Any JSON value.
 * @param printWidth The longest a line may be (Prettier's `printWidth`).
 * @param indent How far the value's lines are indented.
 * @param column Where on its line the value starts (after a key, say). Defaults to `indent`.
 */
export function formatJson(
  value: unknown,
  printWidth: number,
  indent = 0,
  column = indent,
): string {
  const oneLine = flat(value);
  const fits = column + oneLine.length <= printWidth;
  const isList = Array.isArray(value);
  const isObject = typeof value === 'object' && value !== null;
  const empty = isObject && Object.keys(value).length === 0;

  if (fits || !isObject || empty) {
    return oneLine;
  }

  const inner = indent + 2;
  const pad = ' '.repeat(inner);
  const end = ' '.repeat(indent);

  if (isList) {
    const lines = value.map((entry) => pad + formatJson(entry, printWidth, inner));

    return `[\n${lines.join(',\n')}\n${end}]`;
  }

  const lines = Object.entries(value).map(([key, entry]) => {
    const prefix = `${JSON.stringify(key)}: `;

    return pad + prefix + formatJson(entry, printWidth, inner, inner + prefix.length);
  });

  return `{\n${lines.join(',\n')}\n${end}}`;
}

/**
 * Writes evidence.json as the repo keeps it, so a pull request's diff shows only real changes.
 *
 * @param items Every evidence item, in file order.
 * @param printWidth Prettier's `printWidth`.
 */
export function formatEvidenceFile(items: readonly unknown[], printWidth: number): string {
  return `${formatJson(items, printWidth)}\n`;
}
