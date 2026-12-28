import { closeSync, mkdtempSync, openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type ManualPaymentTestTarget = {
  url: string;
  postgres: boolean;
  directory?: string;
};

/** Never accept a caller-selected SQLite file: this suite applies migrations and failure triggers. */
export function createManualPaymentTestTarget(override?: string): ManualPaymentTestTarget {
  if (override !== undefined) {
    let url: URL;
    try { url = new URL(override); }
    catch { throw new Error('Use a fresh local manual_qa_ PostgreSQL database, or omit MANUAL_QA_DATABASE_URL for temporary SQLite.'); }
    const parameters = [...url.searchParams.keys()];
    const validParameters = parameters.every(key => key === 'schema' || key === 'sslmode') &&
      url.searchParams.getAll('schema').length <= 1 &&
      (!url.searchParams.has('schema') || url.searchParams.get('schema') === 'public') &&
      url.searchParams.getAll('sslmode').length <= 1 &&
      (!url.searchParams.has('sslmode') || ['disable', 'prefer', 'require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode')!));
    if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      !/^\/manual_qa_[a-z0-9_]+$/.test(url.pathname) || url.hash || !validParameters)
      throw new Error('Use a fresh loopback manual_qa_ PostgreSQL database with the public schema and no connection-routing overrides.');
    return { url: override, postgres: true };
  }

  const directory = mkdtempSync(join(tmpdir(), 'zawana-manual-payment-qa-'));
  const file = join(directory, 'qa.db');
  // Exclusive creation cannot truncate an existing file or follow an existing symlink.
  closeSync(openSync(file, 'wx', 0o600));
  return { url: `file:${file.replaceAll('\\', '/')}`, postgres: false, directory };
}

/** Read metadata only; refuse migrations if any user-owned schema or object already exists. */
export async function assertEmptyManualPaymentPostgres(
  readCatalog: (query: TemplateStringsArray) => Promise<unknown>,
) {
  const rows = await readCatalog`
    SELECT (
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_namespace
        WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND nspname !~ '^pg_'
      ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_'
      ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_'
      ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_'
      )
    ) AS "inUse"
  `;
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.inUse !== false)
    throw new Error('Manual payment QA requires an empty PostgreSQL database; existing user schemas or objects must not be modified.');
}
