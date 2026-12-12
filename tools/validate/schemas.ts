import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { SCHEMA_DIR } from './paths.ts';

// ajv-formats is CommonJS; depending on the loader its default export may be nested.
type AddFormats = typeof addFormatsModule.default;
const addFormats: AddFormats =
  (addFormatsModule as unknown as { default?: AddFormats }).default ??
  (addFormatsModule as unknown as AddFormats);

export type SchemaName = 'episode' | 'evidence' | 'cues';

export interface SchemaValidators {
  episode: ValidateFunction;
  evidence: ValidateFunction;
  cues: ValidateFunction;
}

let cached: SchemaValidators | undefined;

export function loadSchemaValidators(): SchemaValidators {
  if (cached) return cached;
  const ajv = new Ajv2020({ allErrors: true, discriminator: true, strict: true });
  addFormats(ajv);
  const load = (name: SchemaName) =>
    ajv.compile(JSON.parse(readFileSync(path.join(SCHEMA_DIR, `${name}.schema.json`), 'utf8')));
  cached = { episode: load('episode'), evidence: load('evidence'), cues: load('cues') };
  return cached;
}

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
