/**
 * Generates app/src/data/types.generated.ts from the JSON schemas.
 *
 *   node tools/validate/gen-types.ts          write the file
 *   node tools/validate/gen-types.ts --check  fail if the file is out of date (used by CI)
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
 * @returns The full contents of `types.generated.ts`.
 */
async function generate(): Promise<string> {
  const parts: string[] = [];
  for (const name of SCHEMAS) {
    const file = path.join(SCHEMA_DIR, `${name}.schema.json`);
    const schema = JSON.parse(await readFile(file, 'utf8')) as JSONSchema;
    const ts = await compile(schema, schema.title ?? name, {
      bannerComment: '',
      additionalProperties: false,
      unreachableDefinitions: true,
      declareExternallyReferenced: true,
      cwd: SCHEMA_DIR,
      format: false,
    });
    parts.push(`// ---- schema/${name}.schema.json ----\n\n${ts.trim()}\n`);
  }
  const source = BANNER + '\n' + parts.join('\n');
  const prettierConfig = (await resolveConfig(GENERATED_TYPES_PATH)) ?? {};
  return format(source, { ...prettierConfig, parser: 'typescript' });
}

const check = process.argv.includes('--check');
const next = await generate();
const rel = path.relative(REPO_ROOT, GENERATED_TYPES_PATH);

if (check) {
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
