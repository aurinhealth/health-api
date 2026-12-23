import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { importableSql, MAX_STATEMENT, PARTS_TABLE } from '../scripts/restore-database.mjs';

const quoted = text => "'" + text.replaceAll("'", "''") + "'";
const SCHEMA = `PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE notes ( -- the user's own; one a day
  id INTEGER PRIMARY KEY, body TEXT CHECK(json_valid(body)), "odd;name" TEXT);
CREATE TRIGGER keep BEFORE DELETE ON notes BEGIN SELECT RAISE(ABORT, 'no; never'); END;
`;
const statements = sql => { const out = []; let rest = sql.toString(); for (const line of rest.split(/;\n/)) out.push(Buffer.byteLength(line)); return out; };

test('a row longer than D1 takes is put together from parts, exactly as it was', () => {
  // Quotes and two- to four-byte characters fall on every possible cut.
  const bodies = ['a', 'ab', 'abc', 'abcd'].map(shift => JSON.stringify({ s: shift + "''ž🏃'".repeat(30000), nl: 'a\nb;\n' }));
  const raw = 'line one;\nINSERT INTO notes VALUES(9);\n' + "it's ".repeat(30000);
  const dump = Buffer.from(SCHEMA + bodies.map((b, i) => `INSERT INTO "notes" ("id","body","odd;name") VALUES(${i + 1},${quoted(b)},${quoted(raw)});\n`).join('')
    + `INSERT INTO "notes" ("id","body","odd;name") VALUES(50,'{}',NULL);\n`);
  const { sql, long, rows } = importableSql(dump);
  assert.equal(long, 4);
  assert.deepEqual(rows, { notes: 5 });
  const db = new DatabaseSync(':memory:');
  db.exec(sql.toString());
  assert.deepEqual(db.prepare('SELECT id, body, "odd;name" t FROM notes ORDER BY id').all().map(r => ({ ...r })),
    [...bodies.map((body, i) => ({ id: i + 1, body, t: raw })), { id: 50, body: '{}', t: null }]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sqlite_master WHERE name = ?').get(PARTS_TABLE).n, 0, 'the helper table is gone');
  assert.ok(Math.max(...statements(sql)) <= 100000);
});

test('a backup without long rows stays byte for byte', () => {
  const dump = Buffer.from(SCHEMA + `INSERT INTO "notes" ("id","body","odd;name") VALUES(1,'"${'x'.repeat(MAX_STATEMENT - 200)}"',NULL);\n`);
  const { sql, long } = importableSql(dump);
  assert.equal(long, 0);
  assert.ok(sql.equals(dump));
});

test('a binary value too long to import stops the restore instead of changing it', () => {
  assert.throws(() => importableSql(Buffer.from(`INSERT INTO "t" ("b") VALUES(X'${'ab'.repeat(60000)}');\n`)), /binary/);
});
