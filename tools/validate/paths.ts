import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SCHEMA_DIR = path.join(REPO_ROOT, 'schema');
export const EPISODES_DIR = path.join(REPO_ROOT, 'episodes');
export const CONFIG_PATH = path.join(REPO_ROOT, 'redstring.config.json');
export const GENERATED_TYPES_PATH = path.join(REPO_ROOT, 'app/src/data/types.generated.ts');
