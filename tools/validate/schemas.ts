/** Compiles the JSON schemas with Ajv and turns Ajv errors into readable messages. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { SCHEMA_DIR } from './paths.ts';

/** The `addFormats` function from ajv-formats. */
type AddFormats = typeof addFormatsModule.default;
/**
 * ajv-formats is CommonJS, so depending on the loader its default export may be nested
 * one level deeper. This picks the function either way.
 */
const addFormats: AddFormats =
  (addFormatsModule as unknown as { default?: AddFormats }).default ??
  (addFormatsModule as unknown as AddFormats);

/** The three schemas, by file name stem: `schema/<name>.schema.json`. */
export type SchemaName = 'episode' | 'evidence' | 'cues';

/** A compiled Ajv validator for each schema. */
export interface SchemaValidators {
  /** Validates `episode.json`. */
  episode: ValidateFunction;
  /** Validates `evidence.json`. */
  evidence: ValidateFunction;
  /** Validates `cues.json`. */
  cues: ValidateFunction;
}

/** Validators compiled on first use, so the schemas are only compiled once per process. */
let cached: SchemaValidators | undefined;

/**
 * Compiles the three schemas (JSON Schema 2020-12, strict mode, with formats and the
 * `discriminator` keyword). Cached after the first call.
 */
export function loadSchemaValidators(): SchemaValidators {
  if (cached) {
    return cached;
  }

  const ajv = new Ajv2020({ allErrors: true, discriminator: true, strict: true });

  addFormats(ajv);
  const load = (name: SchemaName) =>
    ajv.compile(JSON.parse(readFileSync(path.join(SCHEMA_DIR, `${name}.schema.json`), 'utf8')));

  cached = { episode: load('episode'), evidence: load('evidence'), cues: load('cues') };

  return cached;
}

/**
 * Turns Ajv errors into one readable line each, e.g.
 * `/0: "credit" is required when "src" is set`.
 *
 * @param errors The `errors` property of a validator after a failed call.
 * @returns One message per error, each starting with the JSON path it applies to.
 */
export function formatAjvErrors(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => {
    const where = e.instancePath || '(root)';

    if (e.keyword === 'additionalProperties') {
      return `${where}: unknown property "${String(e.params.additionalProperty)}"`;
    }

    if (e.keyword === 'dependentRequired') {
      return `${where}: "${String(e.params.missingProperty)}" is required when "${String(e.params.property)}" is set`;
    }

    if (e.keyword === 'discriminator') {
      return `${where}: unknown ${String(e.params.tag)} "${String(e.params.tagValue)}"`;
    }

    if (e.keyword === 'enum') {
      return `${where}: ${e.message} (${(e.params.allowedValues as unknown[]).join(', ')})`;
    }

    return `${where}: ${e.message ?? e.keyword}`;
  });
}
