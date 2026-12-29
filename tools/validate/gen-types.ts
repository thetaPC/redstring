/**
 * Generates app/src/data/types.generated.ts from the JSON schemas in schema/, so the app
 * and the tools share one definition of the data model.
 *
 * Usage:
 *
 *   npm run gen:types    write the file (run this after editing anything in schema/)
 *   npm run check:types  exit with code 1 if the file is out of date (CI runs this)
 *
 * Each schema property's `description` becomes a JSDoc comment on the generated field, so
 * write descriptions for contributors: they show up when hovering a field in the editor.
 *
 * To document a field that uses a named type from `$defs`, wrap the reference:
 *
 *   "status": { "description": "…", "allOf": [{ "$ref": "#/$defs/EpisodeStatus" }] }
 *
 * A `description` placed directly beside `$ref` makes json-schema-to-typescript emit a
 * duplicate type (e.g. `EpisodeStatus1`).
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { compile, type JSONSchema } from 'json-schema-to-typescript';
import { format, resolveConfig } from 'prettier';
import { GENERATED_TYPES_PATH, REPO_ROOT, SCHEMA_DIR } from './paths.ts';

/** Schemas to generate types from, in output order. */
const SCHEMAS = ['episode', 'evidence', 'cues'] as const;

/** Header written at the top of the generated file. */
const BANNER = `/* eslint-disable */
/**
 * GENERATED FILE: do not edit by hand.
 * Source: schema/*.schema.json. Regenerate with \`npm run gen:types\`.
 */
`;

/**
 * Generates the TypeScript source for all schemas, formatted with Prettier.
 * Schema `description`s become JSDoc comments, so they show on hover in the editor.
 *
 * @returns The full contents of `types.generated.ts`.
 */
async function generate(): Promise<string> {
  const parts: string[] = [];

  for (const name of SCHEMAS) {
    const file = path.join(SCHEMA_DIR, `${name}.schema.json`);
    const schema = JSON.parse(await readFile(file, 'utf8')) as JSONSchema;
    const ts = await compile(schema, schema.title ?? name, {
      /* We write one banner for the whole file instead of one per schema. */
      bannerComment: '',
      /* Match the schemas: objects don't allow unknown properties. */
      additionalProperties: false,
      /* Also emit `$defs` types no property refers to, so the app can import them. */
      unreachableDefinitions: true,
      declareExternallyReferenced: true,
      cwd: SCHEMA_DIR,
      /* Prettier formats the whole file at the end, with the repo's settings. */
      format: false,
    });

    parts.push(`/* ---- schema/${name}.schema.json ---- */\n\n${ts.trim()}\n`);
  }

  const source = BANNER + '\n' + parts.join('\n');
  const prettierConfig = (await resolveConfig(GENERATED_TYPES_PATH)) ?? {};

  return format(source, { ...prettierConfig, parser: 'typescript' });
}

/** True when run with `--check`: compare instead of writing. */
const check = process.argv.includes('--check');

/** What types.generated.ts should contain, given the current schemas. */
const next = await generate();

/** The output path relative to the repo root, for messages. */
const rel = path.relative(REPO_ROOT, GENERATED_TYPES_PATH);

if (check) {
  /* A missing file counts as out of date. */
  const current = await readFile(GENERATED_TYPES_PATH, 'utf8').catch(() => '');

  if (current !== next) {
    console.error(`${rel} is out of date. Run \`npm run gen:types\` and commit the result.`);
    process.exit(1);
  }

  console.log(`${rel} is up to date.`);
} else {
  await writeFile(GENERATED_TYPES_PATH, next);
  console.log(`Wrote ${rel}.`);
}
