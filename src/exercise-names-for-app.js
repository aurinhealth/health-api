import { appApiLevel } from "./app-version.js";
import { RENAMED_EXERCISES } from "./strength-normalization.js";

// Aurin 1.1.2 (API 14) is the first app that knows the exercise names of
// 2026-12-21. An older one keeps its choices for each exercise (pounds, the
// bar, both sides, "Not sure" about the cable, the place's 1:1 or 2:1) under
// the old names, so it still gets those; what it sends back under an old name
// is read as the new one everywhere on the server.
export const NEW_NAMES_API = 14;

const oldNameOf = new Map(Object.entries(RENAMED_EXERCISES).filter(([from, to]) => from !== to).map(([from, to]) => [to, from]));

export function wantsOldNames(request) {
  const sent = appApiLevel(request);
  return sent !== null && !(Number(sent) >= NEW_NAMES_API);
}

// Whole JSON strings only (a value or a key): a name inside a sentence stays.
export const withOldNames = json => json.replace(/"([A-Z0-9][^"\\]*)"/g, (all, name) => oldNameOf.has(name) ? `"${oldNameOf.get(name)}"` : all);

export async function namesForApp(request, response) {
  if (!wantsOldNames(request) || !response.body) return response;
  const type = response.headers.get("Content-Type") || "";
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  const init = { status: response.status, statusText: response.statusText, headers };
  if (/^application\/json/i.test(type)) return new Response(withOldNames(await response.text()), init);
  if (!/^application\/x-ndjson/i.test(type)) return response;
  // The coach's answer as it is written: line by line.
  let rest = "";
  const lines = new TransformStream({
    transform(text, out) {
      const end = (rest + text).lastIndexOf("\n") + 1, all = rest + text;
      if (end) out.enqueue(withOldNames(all.slice(0, end)));
      rest = all.slice(end);
    },
    flush(out) { if (rest) out.enqueue(withOldNames(rest)); }
  });
  return new Response(response.body.pipeThrough(new TextDecoderStream()).pipeThrough(lines).pipeThrough(new TextEncoderStream()), init);
}
