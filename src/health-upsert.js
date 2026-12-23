// Many health rows stored with few statements (apple-health.js, index.js saveGooglePointsBatch).
//
// A new iPhone sends its 90 days at once, some 4 500 rows. One statement a row meant
// 4 500 copies of a 12 kB statement (KEEP_TYPE_SQL): 54 MB of text for one new user, in a
// Worker with 128 MB, each parsed by the user's single-threaded database. Forty new users at
// the same moment got HTTP 503 (load test 2026-11-25). Here the rows travel as one JSON
// parameter and the statement is sent once for up to MAX_ROWS of them.
import { KEEP_TYPE_SQL } from "./activity-type.js";

const FIELDS = ["data_type", "external_id", "sample_time", "start_time", "end_time", "value_numeric", "value_unit", "payload_json"];
const SQL = `INSERT INTO health_datapoints (user_id, source_family, ${FIELDS.join(", ")}, record_role)
   SELECT ?, ?, ${FIELDS.map((_, i) => `json_extract(value, '$[${i}]')`).join(", ")}, 'primary' FROM json_each(?) WHERE true
   ON CONFLICT (user_id, source_family, data_type, external_id) DO UPDATE SET
     sample_time = excluded.sample_time, start_time = excluded.start_time, end_time = excluded.end_time,
     value_numeric = excluded.value_numeric, value_unit = excluded.value_unit, ${KEEP_TYPE_SQL}, updated_at = CURRENT_TIMESTAMP
   WHERE health_datapoints.sample_time IS NOT excluded.sample_time
     OR health_datapoints.start_time IS NOT excluded.start_time
     OR health_datapoints.end_time IS NOT excluded.end_time
     OR health_datapoints.value_numeric IS NOT excluded.value_numeric
     OR health_datapoints.value_unit IS NOT excluded.value_unit
     OR health_datapoints.payload_json IS NOT excluded.payload_json
   RETURNING data_type, external_id`;

// D1 takes a parameter of at most 2 MB; a character is at most 3 bytes in UTF-8.
export const MAX_ROWS = 500;
export const MAX_CHARS = 600000;

const keyOf = row => row.data_type + "\u0000" + row.external_id;

// rows: { data_type, external_id, sample_time, start_time, end_time, value_numeric, value_unit,
// payload_json } of one source, payload_json as text. All of them go in one trip (one
// transaction), with `extra` statements after them. Returns the rows D1 really wrote (one
// that changed nothing is left alone) and the results of `extra`.
export async function upsertHealthRows(db, userId, source, rows, extra = []) {
  const parts = [];
  let part = [], chars = 0;
  for (const row of rows) {
    const text = JSON.stringify(FIELDS.map(field => row[field] ?? null));
    if (part.length && (part.length >= MAX_ROWS || chars + text.length > MAX_CHARS)) { parts.push(part); part = []; chars = 0; }
    part.push(text);
    chars += text.length + 1;
  }
  if (part.length) parts.push(part);
  if (!parts.length && !extra.length) return { written: [], extra: [] };
  const results = await db.batch([...parts.map(texts => db.prepare(SQL).bind(userId, source, "[" + texts.join(",") + "]")), ...extra]) || [];
  const wrote = new Set(results.slice(0, parts.length).flatMap(result => result?.results || []).map(keyOf));
  return { written: rows.filter(row => wrote.has(keyOf(row))), extra: results.slice(parts.length) };
}
