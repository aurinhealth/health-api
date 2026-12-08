// Stateless AI keyframe review for My Form: receives 2–6 small JPEGs extracted
// on the iPhone, adds in-memory catalog technique context (0 D1 reads), calls
// the vision model via callOpenAI, and returns structured setup + technique cues.
import { L } from './lang.js';
import { callOpenAI, lightModel } from './coach-assistant.js';
import { techniqueFor } from './exercise-technique.js';
import { formReviewInstructions } from './private/form-review.js';

export const MIN_FORM_FRAMES = 2;
export const MAX_FORM_FRAMES = 6;
export const MAX_FRAME_CHARS = 850_000;

const stringList = { type: 'array', items: { type: 'string' } };

export const FORM_REVIEW_SCHEMA = {
  type: 'json_schema',
  name: 'form_review',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['seen', 'confidence', 'summary', 'setup', 'fixes', 'good', 'nextNote', 'limitation'],
    properties: {
      seen: { type: 'boolean' },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      summary: { type: 'string' },
      setup: stringList,
      fixes: stringList,
      good: { type: 'string' },
      nextNote: { type: 'string' },
      limitation: { type: 'string' }
    }
  }
};

export function validFormFrame(frame) {
  if (!frame || typeof frame !== 'object') return false;
  const image = String(frame.image || '');
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return false;
  if (image.length > MAX_FRAME_CHARS) return false;
  if (frame.label != null && typeof frame.label !== 'string') return false;
  return true;
}

const trimCap = (v, max) => String(v || '').trim().slice(0, max);
const cleanList = (arr, maxItems, maxChars) => (Array.isArray(arr) ? arr : [])
  .map(x => trimCap(x, maxChars))
  .filter(Boolean)
  .slice(0, maxItems);

export function parseFormReview(raw) {
  let r = raw;
  if (typeof r === 'string') {
    const start = r.indexOf('{');
    const end = r.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { r = JSON.parse(r.slice(start, end + 1)); } catch { return null; }
  }
  if (!r || typeof r !== 'object') return null;
  const confidence = ['high', 'medium', 'low'].includes(r.confidence) ? r.confidence : 'low';
  return {
    seen: Boolean(r.seen),
    confidence,
    summary: trimCap(r.summary, 220),
    setup: cleanList(r.setup, 2, 180),
    fixes: cleanList(r.fixes, 2, 180),
    good: trimCap(r.good, 180),
    nextNote: trimCap(r.nextNote, 90),
    limitation: trimCap(r.limitation, 180)
  };
}

export async function reviewFormSet(env, body = {}, ask = callOpenAI) {
  const exercise = trimCap(body?.exercise, 120);
  if (!exercise) throw new Error(L('Chybí název cviku.', 'Exercise name is required.'));
  const frames = Array.isArray(body?.frames) ? body.frames : [];
  if (frames.length < MIN_FORM_FRAMES || frames.length > MAX_FORM_FRAMES) {
    throw new Error(L('Pošli 2 až 6 snímků ze série.', 'Send 2 to 6 frames from the set.'));
  }
  if (frames.some(f => !validFormFrame(f))) {
    throw new Error(L('Snímky musí být JPG, PNG nebo WebP do 600 KB.', 'Frames must be JPG, PNG or WebP up to 600 KB.'));
  }

  const setLine = trimCap(body?.setLine, 120);
  const view = trimCap(body?.view, 32);
  const reps = Number.isFinite(Number(body?.reps)) ? Math.max(0, Math.min(200, Math.round(Number(body.reps)))) : null;
  const toWork = Number.isFinite(Number(body?.tempo?.toWork)) ? Math.round(Number(body.tempo.toWork) * 10) / 10 : null;
  const back = Number.isFinite(Number(body?.tempo?.back)) ? Math.round(Number(body.tempo.back) * 10) / 10 : null;
  const onDeviceNote = trimCap(body?.onDeviceNote, 240);

  // Pure in-memory catalog lookup (zero D1 reads).
  const tech = techniqueFor(exercise);
  const contextLines = [
    `${L('Cvik', 'Exercise')}: ${exercise}`,
    setLine ? `${L('Série', 'Set')}: ${setLine}` : '',
    view ? `${L('Pohled kamery', 'Camera view')}: ${view}` : '',
    reps != null ? `${L('Napočítaná opakování', 'Counted reps')}: ${reps}` : '',
    toWork != null && back != null ? `${L('Tempo', 'Tempo')}: ${toWork}s / ${back}s` : '',
    onDeviceNote ? `${L('Poznámka z telefonu', 'On-device note')}: ${onDeviceNote}` : '',
    tech?.setup?.length ? `${L('Katalog – nastavení', 'Catalog – setup')}: ${tech.setup.slice(0, 3).join(' ')}` : '',
    tech?.steps?.length ? `${L('Katalog – provedení', 'Catalog – steps')}: ${tech.steps.slice(0, 3).join(' ')}` : '',
    tech?.mistakes?.length ? `${L('Katalog – časté chyby', 'Catalog – common mistakes')}: ${tech.mistakes.slice(0, 3).join(' ')}` : '',
    `${L('Pořadí snímků', 'Frame order')}: ${frames.map((f, i) => `${i + 1}:${trimCap(f.label, 40) || `frame_${i + 1}`}`).join(', ')}`
  ].filter(Boolean);

  const content = [
    { type: 'input_text', text: contextLines.join('\n') },
    ...frames.map((f, i) => ({
      type: 'input_image',
      image_url: f.image,
      detail: i < 2 ? 'high' : 'low'
    }))
  ];

  const r = await ask(env, {
    feature: 'form-review',
    instructions: formReviewInstructions(),
    input: [{ role: 'user', content }],
    format: FORM_REVIEW_SCHEMA,
    maxOutputTokens: 700,
    model: env.OPENAI_FORM_MODEL || env.OPENAI_VISION_MODEL || lightModel(env)
  });

  const review = parseFormReview(r.text);
  if (!review) {
    throw new Error(L('Rozbor techniky se nepodařilo přečíst.', 'Could not parse the form review.'));
  }
  return { review, model: r.model || null };
}
