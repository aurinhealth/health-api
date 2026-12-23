// Makes a backup from R2 (scripts/backup-databases.mjs) ready for D1:
//   node scripts/restore-database.mjs <backup.sql.gz.age> <age key file> <out.sql>
// then `wrangler d1 execute <new database> --remote --file <out.sql>`.
// Steps for the owner: navody/obnova-databaze.md in the project files.
//
// D1 takes a statement of at most 100 000 bytes, but its own export writes each row as one
// INSERT however long it is. One long row (a profile photo of 75 kB, a long workout) and the
// import of the whole backup fails with "statement too long" (found in the rehearsal
// 2026-12-23). Here the long texts go in parts to a helper table and the row is put
// together from them.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_STATEMENT = 90000;
const PART = 80000;
export const PARTS_TABLE = '_restore_parts';
const QUOTE = 39, SEMICOLON = 59, NEWLINE = 10, DASH = 45, SLASH = 47, STAR = 42;

// The position after the quoted text, name or comment that starts at i; i itself when none does.
function skip(sql, i) {
  const c = sql[i], end = (found, length) => found < 0 ? sql.length : found + length;
  if (c === QUOTE || c === 34 || c === 96) {
    for (let j = i + 1; ;) {
      j = sql.indexOf(c, j);
      if (j < 0) return sql.length;
      if (sql[j + 1] !== c) return j + 1;
      j += 2;
    }
  }
  if (c === 91) return end(sql.indexOf(93, i), 1);
  if (c === DASH && sql[i + 1] === DASH) return end(sql.indexOf(NEWLINE, i), 1);
  if (c === SLASH && sql[i + 1] === STAR) return end(sql.indexOf('*/', i + 2), 2);
  return i;
}

// The text between two quotes in pieces of at most PART bytes, never cut inside a
// character or between the two quotes of an escaped one.
function pieces(text) {
  const out = [];
  for (let from = 0; from < text.length;) {
    let to = Math.min(text.length, from + PART);
    if (to < text.length) {
      while ((text[to] & 0xc0) === 0x80) to--;
      let quotes = 0;
      while (text[to - 1 - quotes] === QUOTE) quotes++;
      if (quotes % 2) to--;
    }
    out.push(text.subarray(from, to));
    from = to;
  }
  return out;
}

// One long INSERT: its long texts go to the helper table first.
function splitInsert(statement, id) {
  const before = [], row = [];
  let kept = 0;
  for (let i = 0; i < statement.length;) {
    const next = skip(statement, i);
    if (next === i) { i++; continue; }
    if (statement[i] === QUOTE && next - i > 2000) {
      const key = id.next++;
      // A blob is written as X'…' and cannot be joined from texts.
      if (/[xX]/.test(String.fromCharCode(statement[i - 1]))) throw new Error('A binary value is too long for D1');
      pieces(statement.subarray(i + 1, next - 1)).forEach((piece, n) => before.push(Buffer.from(`INSERT INTO ${PARTS_TABLE} VALUES(${key},${n},'`), piece, Buffer.from("');\n")));
      row.push(statement.subarray(kept, i), Buffer.from(`(SELECT group_concat(part,'') FROM (SELECT part FROM ${PARTS_TABLE} WHERE id=${key} ORDER BY n))`));
      kept = next;
    }
    i = next;
  }
  row.push(statement.subarray(kept));
  const short = Buffer.concat(row);
  if (short.length > MAX_STATEMENT) throw new Error('A row is too long for D1 even without its long texts');
  return Buffer.concat([...before, short]);
}

// The export as D1 can import it, how many long rows were split, and the rows of each table.
export function importableSql(sql) {
  const out = [], rows = {}, id = { next: 1 };
  let start = 0, kept = 0, long = 0;
  for (let i = 0; i < sql.length;) {
    const next = skip(sql, i);
    if (next !== i) { i = next; continue; }
    if (sql[i++] !== SEMICOLON) continue;
    while (sql[start] === NEWLINE || sql[start] === 13 || sql[start] === 32) start++;
    const table = /^INSERT INTO "?([^"\s(]+)"?/i.exec(sql.toString('latin1', start, Math.min(i, start + 200)))?.[1];
    if (table) {
      rows[table] = (rows[table] || 0) + 1;
      if (i - start > MAX_STATEMENT) {
        out.push(sql.subarray(kept, start), splitInsert(sql.subarray(start, i), id));
        kept = i;
        long++;
      }
    }
    start = i;
  }
  out.push(sql.subarray(kept));
  if (long) {
    out.unshift(Buffer.from(`CREATE TABLE ${PARTS_TABLE}(id INTEGER, n INTEGER, part TEXT, PRIMARY KEY(id, n));\n`));
    out.push(Buffer.from(`\nDROP TABLE ${PARTS_TABLE};\n`));
  }
  return { sql: Buffer.concat(out), long, rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [backup, key, target] = process.argv.slice(2);
  if (!target) { console.error('Use: node scripts/restore-database.mjs <backup.sql.gz.age> <age key file> <out.sql>'); process.exit(1); }
  const packed = execFileSync('age', ['--decrypt', '-i', key, backup], { maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
  const { sql, long, rows } = importableSql(gunzipSync(packed));
  // People's health data: a file only its owner reads, never written over an existing one.
  writeFileSync(target, sql, { mode: 0o600, flag: 'wx' });
  for (const [table, n] of Object.entries(rows).sort((a, b) => b[1] - a[1])) console.log(`${table}: ${n} rows`);
  console.log(`Ready to import: ${target}${long ? ` (${long} long rows split for D1)` : ''}. Delete it and the key once the import is checked.`);
}
