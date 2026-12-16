import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Loads environment variables from the monorepo root `.env` first, then any
 * `apps/api/.env` override. Imported as the very first module in every entry
 * point so other modules see `process.env` fully populated at import time.
 */
const here = dirname(fileURLToPath(import.meta.url));

// apps/api/src -> repo root
config({ path: resolve(here, '../../../.env') });
// apps/api/.env (wins over root when both define a key)
config({ path: resolve(here, '../.env'), override: true });
