#!/usr/bin/env node
/**
 * Moves FAITH's whole database to another Postgres (for example from Render's expiring free
 * database to Supabase or Neon), checks every table's row count, and changes nothing on the source.
 *
 *   node scripts/move-database.mjs --env .env.migrate
 *
 * .env.migrate (ignored by Git, delete it afterwards) holds two lines:
 *   SOURCE_DATABASE_URL=postgresql://...   Render > faith-db > Connect > External Database URL
 *   TARGET_DATABASE_URL=postgresql://...   Supabase > Connect > Session pooler (or Neon's string)
 * The two can also come from the environment. Passwords are never printed.
 *
 * Steps: apply the migrations to the target, check that it is empty, then copy one consistent
 * snapshot of the source (REPEATABLE READ, read only) table by table, parents first, in a single
 * transaction on the target: it either completes or leaves the target empty. The ledger's checks
 * and every foreign key run on the copied rows, counters continue after them, and finally each
 * table's rows are counted on both sides.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dbPackage = join(root, 'packages/database/package.json');
const requireDb = createRequire(dbPackage);
const { Client } = requireDb('pg');
const BATCH = 500;

const fail = (message) => {
  console.error(`[move] ${message}`);
  process.exit(1);
};
const quote = (name) => `"${name.replace(/"/g, '""')}"`;
const where = (url) => {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname}`;
  } catch {
    return '(not a URL)';
  }
};

const envAt = process.argv.indexOf('--env');
if (envAt > 0) {
  const file = process.argv[envAt + 1];
  if (!file) fail('--env needs a file name.');
  for (const line of readFileSync(resolve(file), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) process.env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const SOURCE = process.env.SOURCE_DATABASE_URL;
const TARGET = process.env.TARGET_DATABASE_URL;
if (!SOURCE || !TARGET) fail('Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL (or pass --env .env.migrate).');
if (where(SOURCE) === where(TARGET)) fail('Source and target are the same database.');

// TLS as the API uses it (Supabase's own CA, system CAs elsewhere); Render's external URL needs TLS too.
let poolTarget;
try {
  ({ poolTarget } = requireDb('./dist/tls.js'));
} catch {
  fail('Build the database package first: pnpm --filter @faith/database build');
}
// Each side may set its own mode (SOURCE_DATABASE_SSL, TARGET_DATABASE_SSL); otherwise it follows the host.
const connect = async (url, label) => {
  const host = new URL(url).hostname;
  const local = /^(localhost|127\.0\.0\.1)$/.test(host);
  const t = poolTarget(url, process.env[`${label.toUpperCase()}_DATABASE_SSL`] ?? '');
  const ssl = t.ssl === undefined && !local ? { rejectUnauthorized: true, servername: host } : t.ssl;
  const client = new Client({ connectionString: t.connectionString, ssl, connectionTimeoutMillis: 20_000 });
  try {
    await client.connect();
  } catch (err) {
    const hint = /certificate|self[- ]signed/i.test(err.message) ? ` (if this provider uses its own CA, set ${label.toUpperCase()}_DATABASE_SSL=no-verify)` : '';
    fail(`Cannot reach the ${label} database at ${where(url)}: ${err.message}${hint}`);
  }
  return client;
};

/** Tables ordered parents first (same rule as BackupService.parentsFirst). */
function parentsFirst(names, edges) {
  const known = new Set(names);
  const needs = new Map(names.map((n) => [n, new Set()]));
  for (const e of edges) if (e.child !== e.parent && known.has(e.child) && known.has(e.parent)) needs.get(e.child).add(e.parent);
  const out = [];
  const placed = new Set();
  while (out.length < names.length) {
    const ready = names.filter((n) => !placed.has(n) && [...needs.get(n)].every((p) => placed.has(p)));
    const next = ready.length ? ready : names.filter((n) => !placed.has(n)).slice(0, 1);
    for (const n of next) {
      placed.add(n);
      out.push(n);
    }
  }
  return out;
}

console.log(`[move] from ${where(SOURCE)}`);
console.log(`[move] to   ${where(TARGET)}`);

// 1. The target gets the schema of this checkout (the same migrations the live API runs).
const migrateUrl = (() => {
  const u = new URL(TARGET);
  if (!u.searchParams.has('sslmode') && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) u.searchParams.set('sslmode', 'require');
  return u.toString();
})();
const prisma = requireDb.resolve('prisma/build/index.js');
console.log('[move] applying migrations to the target');
const migrated = spawnSync(process.execPath, [prisma, 'migrate', 'deploy'], {
  cwd: join(root, 'packages/database'),
  env: { ...process.env, DATABASE_URL: migrateUrl },
  encoding: 'utf8',
});
if (migrated.status !== 0) fail(`Migrations failed on the target:\n${(migrated.stdout + migrated.stderr).replace(/postgres(ql)?:\/\/[^\s'"]+/g, '<url>')}`);

const source = await connect(SOURCE, 'source');
const target = await connect(TARGET, 'target');
const started = Date.now();
try {
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const sourceMigrations = (await source.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`)).rows.map((r) => r.migration_name);
  const targetMigrations = new Set((await target.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`)).rows.map((r) => r.migration_name));
  const missing = sourceMigrations.filter((m) => !targetMigrations.has(m));
  if (missing.length) throw new Error(`The source has migrations this checkout lacks (${missing.join(', ')}): pull the latest code first.`);

  const names = (await source.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY table_name`)).rows.map((r) => r.table_name);
  const edges = (await source.query(`
    SELECT cl.relname AS child, pl.relname AS parent FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid JOIN pg_class pl ON pl.oid = c.confrelid
    WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`)).rows;
  const tables = parentsFirst(names, edges);

  const targetColumns = new Map();
  for (const r of (await target.query(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`)).rows) {
    if (!targetColumns.has(r.table_name)) targetColumns.set(r.table_name, new Set());
    targetColumns.get(r.table_name).add(r.column_name);
  }
  const busy = [];
  for (const t of targetColumns.keys()) {
    if (t === '_prisma_migrations') continue;
    if ((await target.query(`SELECT EXISTS (SELECT 1 FROM ${quote(t)}) AS has`)).rows[0].has) busy.push(t);
  }
  if (busy.length) throw new Error(`The target already holds rows (${busy.slice(0, 8).join(', ')}). Use a fresh, empty database.`);

  await target.query('BEGIN');
  const fks = (await target.query(`
    SELECT c.conrelid::regclass::text AS tbl, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`)).rows;
  for (const fk of fks) await target.query(`ALTER TABLE ${fk.tbl} DROP CONSTRAINT ${quote(fk.conname)}`);

  const copied = new Map();
  for (const table of tables) {
    const known = targetColumns.get(table);
    if (!known) throw new Error(`The target has no table ${table}.`);
    await source.query(`DECLARE faith_move NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS j FROM ${quote(table)} t`);
    let cols = null;
    let n = 0;
    for (;;) {
      const rows = (await source.query(`FETCH ${BATCH} FROM faith_move`)).rows;
      if (!rows.length) break;
      // Only columns both sides know; a column added by a newer migration takes its default.
      cols ??= Object.keys(JSON.parse(rows[0].j)).filter((c) => known.has(c));
      const list = cols.map(quote).join(', ');
      await target.query(`INSERT INTO ${quote(table)} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${quote(table)}, $1::json)`, [`[${rows.map((r) => r.j).join(',')}]`]);
      n += rows.length;
    }
    await source.query('CLOSE faith_move');
    copied.set(table, n);
    if (n) process.stdout.write(`[move] ${table}: ${n}\n`);
  }

  await target.query('SET CONSTRAINTS ALL IMMEDIATE');
  for (const fk of fks) await target.query(`ALTER TABLE ${fk.tbl} ADD CONSTRAINT ${quote(fk.conname)} ${fk.def}`);
  const serials = (await target.query(`
    SELECT table_name, column_name, pg_get_serial_sequence(format('%I', table_name), column_name) AS seq
    FROM information_schema.columns WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`)).rows;
  for (const s of serials) {
    if (s.seq) await target.query(`SELECT setval($1, (SELECT COALESCE(MAX(${quote(s.column_name)}), 0) + 1 FROM ${quote(s.table_name)}), false)`, [s.seq]);
  }
  await target.query('COMMIT');
  await source.query('COMMIT');

  // Every table, counted on both sides.
  const wrong = [];
  for (const table of tables) {
    const [a, b] = await Promise.all([
      source.query(`SELECT count(*)::int AS n FROM ${quote(table)}`),
      target.query(`SELECT count(*)::int AS n FROM ${quote(table)}`),
    ]);
    if (b.rows[0].n < copied.get(table) || a.rows[0].n < copied.get(table)) wrong.push(`${table}: copied ${copied.get(table)}, source now ${a.rows[0].n}, target ${b.rows[0].n}`);
  }
  const total = [...copied.values()].reduce((x, y) => x + y, 0);
  if (wrong.length) throw new Error(`Row counts differ after the copy:\n  ${wrong.join('\n  ')}`);
  console.log(`[move] done: ${tables.length} tables, ${total} rows in ${((Date.now() - started) / 1000).toFixed(1)} s; every count matches.`);
  console.log('[move] Next: put TARGET_DATABASE_URL on Render as DATABASE_URL, then delete the .env file with both addresses.');
} catch (err) {
  await target.query('ROLLBACK').catch(() => {});
  await source.query('ROLLBACK').catch(() => {});
  fail(err.message);
} finally {
  await source.end().catch(() => {});
  await target.end().catch(() => {});
}
