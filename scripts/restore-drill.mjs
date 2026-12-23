// The rehearsal of a restore on real D1 (.github/workflows/restore-drill.yml), only in the
// test account and only with made-up data: a new database is filled, backed up exactly as
// db-backup.yml does (export, gzip, age), restored with restore-database.mjs into a second
// new database, and both exports must be the same byte for byte. Then rows are deleted and
// Time Travel brings them back. Prints how long each step took and deletes both databases.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { encryptBackup } from './backup-databases.mjs';
import { importableSql } from './restore-database.mjs';

const text = value => value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value.replaceAll("'", "''")}'`;

// Rows like a real user database holds: readings with Czech, emoji, quotes and random
// decimals, plus rows longer than a D1 statement (a long workout, a profile photo).
export function* madeUpRows(count) {
  const from = Date.UTC(2026, 0, 1);
  for (let i = 0; i < count; i++) {
    const at = new Date(from + i * 60000).toISOString();
    const payload = { note: `Ranní běh č. ${i}: "it's" 🏃; -- ok`, m: Array.from({ length: 60 }, (_, k) => (i * k) % 97) };
    yield ['health_datapoints', ['user_id', 'source_family', 'data_type', 'external_id', 'sample_time', 'value_numeric', 'value_unit', 'payload_json'],
      [1 + i % 25, 'google-wearables', ['steps', 'heart-rate', 'sleep', 'hrv'][i % 4], 'drill-' + i, at, i % 9 ? Math.random() * 200 : null, 'count', JSON.stringify(payload)]];
  }
  for (const kb of [95, 150, 700, 1500]) yield ['health_datapoints', ['user_id', 'source_family', 'data_type', 'external_id', 'payload_json'],
    [1, 'drill', 'session', 'long-' + kb, JSON.stringify({ s: "it's ž".repeat(kb * 125) })]];
  yield ['profile_photos', ['user_id', 'jpeg', 'updated_at'], [1, 'Qk1B'.repeat(80000), '2026-01-01']];
}

export function madeUpSql(schema, count) {
  const lines = [schema, 'CREATE TABLE IF NOT EXISTS profile_photos (user_id INTEGER PRIMARY KEY, jpeg TEXT NOT NULL, updated_at TEXT NOT NULL);'];
  for (const [table, columns, values] of madeUpRows(count)) lines.push(`INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(',')}) VALUES(${values.map(text).join(',')});`);
  return importableSql(Buffer.from(lines.join('\n') + '\n')).sql;
}

function wrangler(...args) {
  return execFileSync('npx', ['--yes', 'wrangler@4.147.0', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
}

function main() {
  const count = Math.max(1000, Math.min(300000, Number(process.env.DRILL_ROWS) || 20000));
  const names = JSON.parse(wrangler('d1', 'list', '--json')).map(db => db.name);
  // The test account only: its token must not see the live databases.
  if (!names.includes('health-data-staging') || names.some(name => name === 'health-data' || name.startsWith('health-data-users-'))) throw new Error('This is not the test account');
  const dir = mkdtempSync(join(tmpdir(), 'restore-drill-')), file = name => join(dir, name);
  const source = `restore-drill-${process.env.GITHUB_RUN_ID || Date.now()}-a`, target = source.slice(0, -1) + 'b';
  const steps = [], made = [];
  const step = (name, run) => { const from = Date.now(), result = run(); steps.push([name, ((Date.now() - from) / 1000).toFixed(1) + ' s']); console.log(...steps.at(-1)); return result; };
  const create = name => { wrangler('d1', 'create', name, '--jurisdiction', 'eu'); made.push(name); };
  const rows = name => JSON.parse(wrangler('d1', 'execute', name, '--remote', '--json', '--command=SELECT COUNT(*) AS n FROM health_datapoints'))[0].results[0].n;
  try {
    create(source);
    writeFileSync(file('fill.sql'), madeUpSql(readFileSync('staging/schema.sql', 'utf8'), count));
    step('fill the made-up database', () => wrangler('d1', 'execute', source, '--remote', '--yes', '--file', file('fill.sql')));
    execFileSync('age-keygen', ['-o', file('key.txt')], { stdio: 'ignore' });
    const recipient = execFileSync('age-keygen', ['-y', file('key.txt')], { encoding: 'utf8' }).trim();
    step('back up: export', () => wrangler('d1', 'export', source, '--remote', '--output', file('a.sql')));
    const original = readFileSync(file('a.sql'));
    step('back up: gzip and encrypt', () => writeFileSync(file('a.sql.gz.age'), encryptBackup(gzipSync(original), [recipient])));
    step('restore: new database', () => create(target));
    step('restore: decrypt and prepare', () => execFileSync('node', ['scripts/restore-database.mjs', file('a.sql.gz.age'), file('key.txt'), file('b.sql')], { stdio: 'inherit' }));
    step('restore: import', () => wrangler('d1', 'execute', target, '--remote', '--yes', '--file', file('b.sql')));
    wrangler('d1', 'export', target, '--remote', '--output', file('c.sql'));
    if (!readFileSync(file('c.sql')).equals(original)) throw new Error('The restored database differs from the backed up one');
    console.log(`Same byte for byte: ${original.length} bytes of SQL, ${readFileSync(file('a.sql.gz.age')).length} encrypted`);
    const before = rows(target), { bookmark } = JSON.parse(wrangler('d1', 'time-travel', 'info', target, '--json'));
    wrangler('d1', 'execute', target, '--remote', '--yes', "--command=DELETE FROM health_datapoints WHERE data_type = 'steps'");
    const damaged = rows(target);
    step('Time Travel: restore', () => wrangler('d1', 'time-travel', 'restore', target, '--bookmark', bookmark, '--json'));
    const after = rows(target);
    if (!(damaged < before) || after !== before) throw new Error(`Time Travel: ${before} rows, ${damaged} after the damage, ${after} after the restore`);
    console.log(`Time Travel: ${before} rows, ${damaged} after the damage, ${after} after the restore`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`# Restore rehearsal, ${before} rows, ${(original.length / 1e6).toFixed(0)} MB of SQL`, '', '| Step | Time |', '|---|---|', ...steps.map(([name, time]) => `| ${name} | ${time} |`), '', 'The restored database is the same byte for byte; Time Travel brought back every deleted row.', ''].join('\n'));
  } finally {
    for (const name of made) { try { wrangler('d1', 'delete', name, '--skip-confirmation'); } catch { console.error('Delete by hand: ' + name); process.exitCode = 1; } }
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
