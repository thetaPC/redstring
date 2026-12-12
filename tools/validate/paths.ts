/** Absolute paths to the repo's well-known folders and files, shared by the tools. */
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** Absolute path to the repository root. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Folder holding the JSON schemas (`schema/`). */
export const SCHEMA_DIR = path.join(REPO_ROOT, 'schema');
/** Folder holding one subfolder per episode (`episodes/`). */
export const EPISODES_DIR = path.join(REPO_ROOT, 'episodes');
/** The shared limits file, `redstring.config.json`. */
export const CONFIG_PATH = path.join(REPO_ROOT, 'redstring.config.json');
/** Where `npm run gen:types` writes the TypeScript types generated from the schemas. */
export const GENERATED_TYPES_PATH = path.join(REPO_ROOT, 'app/src/data/types.generated.ts');
