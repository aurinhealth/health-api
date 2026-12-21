import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withLang } from "../src/lang.js";
import {
  FORM_REVIEW_SCHEMA,
  MAX_FRAME_CHARS,
  parseFormReview,
  reviewFormSet,
  validFormFrame
} from "../src/form-review.js";

const TINY_JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

test("FORM_REVIEW_SCHEMA is strict with all fields required", () => {
  assert.equal(FORM_REVIEW_SCHEMA.strict, true);
  assert.equal(FORM_REVIEW_SCHEMA.schema.additionalProperties, false);
  const props = Object.keys(FORM_REVIEW_SCHEMA.schema.properties);
  assert.deepEqual([...FORM_REVIEW_SCHEMA.schema.required].sort(), [...props].sort());
});

test("validFormFrame checks image data URL, size and optional label", () => {
  assert.equal(validFormFrame({ image: TINY_JPEG, label: "setup" }), true);
  assert.equal(validFormFrame({ image: "https://example.com/a.jpg" }), false);
  assert.equal(validFormFrame({ image: "data:image/gif;base64,AAAA" }), false);
  assert.equal(validFormFrame({ image: "data:image/jpeg;base64," + "A".repeat(MAX_FRAME_CHARS) }), false);
  assert.equal(validFormFrame({ image: TINY_JPEG, label: 123 }), false);
});

test("parseFormReview normalizes, trims and caps counts and lengths", () => {
  const parsed = parseFormReview(JSON.stringify({
    seen: true,
    confidence: "high",
    summary: "  " + "x".repeat(250),
    setup: ["  Sedák níž  ", "", "Opěrka blíž", "Třetí bod se zahodí"],
    fixes: ["  Lokty u těla  ", "Druhý bod", "Třetí bod"],
    good: "  Stabilní trup  ",
    nextNote: "  " + "n".repeat(120),
    limitation: "  "
  }));
  assert.equal(parsed.seen, true);
  assert.equal(parsed.confidence, "high");
  assert.equal(parsed.summary.length, 220);
  assert.deepEqual(parsed.setup, ["Sedák níž", "Opěrka blíž"]);
  assert.deepEqual(parsed.fixes, ["Lokty u těla", "Druhý bod"]);
  assert.equal(parsed.good, "Stabilní trup");
  assert.equal(parsed.nextNote.length, 90);
  assert.equal(parsed.limitation, "");
  assert.equal(parseFormReview("not json"), null);
});

test("reviewFormSet validates input count and exercise", async () => {
  await assert.rejects(() => reviewFormSet({}, { exercise: "", frames: [{ image: TINY_JPEG }, { image: TINY_JPEG }] }), /cvik|Exercise/i);
  await assert.rejects(() => reviewFormSet({}, { exercise: "Seated Cable Row", frames: [{ image: TINY_JPEG }] }), /2/);
  await assert.rejects(() => reviewFormSet({}, { exercise: "Seated Cable Row", frames: Array(7).fill({ image: TINY_JPEG }) }), /6/);
});

test("reviewFormSet uses zero D1 reads, injects catalog context and caps high-detail frames to 2", async () => {
  let captured = null;
  const env = { DB: null, USER_ID: 1 };
  const frames = [
    { label: "setup", image: TINY_JPEG },
    { label: "early_peak", image: TINY_JPEG },
    { label: "late_peak", image: TINY_JPEG },
    { label: "late_end", image: TINY_JPEG }
  ];
  const res = await withLang("cs", () => reviewFormSet(env, {
    exercise: "Seated Cable Row",
    setLine: "Série 2, 50 kg × 10",
    view: "side",
    reps: 10,
    tempo: { toWork: 1.4, back: 2.1 },
    onDeviceNote: "Trup se ti hýbe v 2 z 10 opakování.",
    frames
  }, async (_env, req) => {
    captured = req;
    return {
      model: "gpt-6-luna",
      text: JSON.stringify({
        seen: true,
        confidence: "high",
        summary: "Sedíš trochu vysoko, jinak pěkná série.",
        setup: ["Sniž sedák o 1–2 dírky, ať táhneš k pupku."],
        fixes: ["V posledních 2 opakováních drž hrudník na opěrce."],
        good: "Prvních 8 opakování má čisté tempo.",
        nextNote: "Sedák níž o 2 dírky, hrudník na opěrce.",
        limitation: ""
      })
    };
  }));

  assert.equal(captured.feature, "form-review");
  assert.equal(captured.model, "gpt-6-luna");
  assert.equal(captured.maxOutputTokens, 700);
  const content = captured.input[0].content;
  assert.match(content[0].text, /Seated Cable Row/);
  assert.match(content[0].text, /Katalog – nastavení/);
  assert.match(content[0].text, /1:setup, 2:early_peak, 3:late_peak, 4:late_end/);
  assert.deepEqual(content.slice(1).map(p => p.detail), ["high", "high", "low", "low"]);
  assert.equal(res.model, "gpt-6-luna");
  assert.equal(res.review.setup[0], "Sniž sedák o 1–2 dírky, ať táhneš k pupku.");
});

test("/app/api/gym/form/review is gated behind internalTester", () => {
  const routes = readFileSync(new URL("../src/routes-gym.js", import.meta.url), "utf8");
  const idx = routes.indexOf("/app/api/gym/form/review");
  assert.ok(idx > 0);
  const block = routes.slice(idx, idx + 450);
  assert.match(block, /internalTester\(env,\s*session\.user\)/);
});
