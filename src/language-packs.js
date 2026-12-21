// The German, French and Spanish texts of the server. src/languages/*.js are generated from
// localization/ (npm run l10n:build), never edited by hand. A text without a translation stays English.
import de from './languages/de.js';
import fr from './languages/fr.js';
import es from './languages/es.js';

const MAX_SENTENCE = 600;
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DATE = /^(?:([A-Z][a-z]{2,8}),? )?(?:(\d{1,2}) ([A-Z][a-z]{2,8})|([A-Z][a-z]{2,8}) (\d{1,2}))$/;
// "Wed 14 Oct" or "November 2" in the language, null when the text is no date.
function dateText(code, en) {
  const found = DATE.exec(en);
  if (!found) return null;
  const day = found[1], name = found[3] || found[4], month = MONTHS.indexOf(name.slice(0, 3).toLowerCase()), weekday = day ? DAYS.indexOf(day.slice(0, 3).toLowerCase()) : 0;
  if (month < 0 || weekday < 0) return null;
  const format = (options, ...at) => new Intl.DateTimeFormat(code, { ...options, timeZone: 'UTC' }).format(Date.UTC(...at));
  const text = format({ day: 'numeric', month: name.length > 4 ? 'long' : 'short' }, 2024, month, Number(found[2] || found[5]));
  // 7 January 2024 was a Sunday.
  return day ? format({ weekday: day.length > 3 ? 'long' : 'short' }, 2024, 0, 7 + weekday) + ' ' + text : text;
}

// "Sleep averaged {0}" finds "Sleep averaged 7 h" and gives its parts back.
function compile([en, text]) {
  const parts = en.split(/\{(\d+)\}/), slots = parts.filter((_, i) => i % 2);
  return {
    weight: parts.filter((_, i) => !(i % 2)).join('').length,
    start: parts[0],
    end: parts.at(-1),
    pattern: new RegExp('^' + parts.map((p, i) => i % 2 ? '([\\s\\S]*?)' : escape(p)).join('') + '$'),
    fill: (found, code) => text.replace(/\{(\d+)\}/g, (_, n) => { const part = found[slots.indexOf(n) + 1] ?? ''; return dateText(code, part) ?? part; })
  };
}

export class LanguagePack {
  constructor(code, { texts, templates }) { Object.assign(this, { code, source: { texts, templates } }); }
  // Built on the first text of the language, so the other requests pay nothing.
  build() {
    this.texts = new Map(this.source.texts.map(([cs, en, text]) => [JSON.stringify([cs, en]), text]));
    // The most specific sentence wins: "{0} sets" must not take "Rest between {0} sets".
    const slots = ([en]) => /\{\d+\}/.test(en);
    this.words = new Map(this.source.templates.filter(t => !slots(t)));
    this.templates = this.source.templates.filter(slots).map(compile).sort((a, b) => b.weight - a.weight);
    this.lists = new WeakMap();
  }
  // Lists and tables of texts (steps, muscle names). A workout or another record with an id stays as it is.
  list(value) {
    if (!Array.isArray(value) && (Object.getPrototypeOf(value) !== Object.prototype || 'id' in value)) return value;
    if (!this.lists.has(value)) {
      const change = v => typeof v === 'string' ? this.words.get(v) ?? v : typeof v === 'function' ? (...args) => this.translate('', v(...args)) : v && typeof v === 'object' ? this.list(v) : v;
      // Kept before it is filled: a table that points back to itself ends here.
      const copy = Array.isArray(value) ? [] : {};
      this.lists.set(value, copy);
      for (const [k, v] of Object.entries(value)) copy[k] = change(v);
    }
    return this.lists.get(value);
  }
  translate(cs, en) {
    if (!this.texts) this.build();
    if (en && typeof en === 'object') return this.list(en);
    if (typeof en !== 'string') return en;
    const text = this.texts.get(JSON.stringify([cs, en])) ?? this.words.get(en);
    if (text !== undefined) return text;
    const date = dateText(this.code, en);
    if (date) return date;
    // Longer texts are instructions for the AI, which stay in English.
    if (en.length > MAX_SENTENCE) return en;
    for (const t of this.templates) {
      if (!en.startsWith(t.start) || !en.endsWith(t.end)) continue;
      const found = t.pattern.exec(en);
      if (found) return t.fill(found, this.code);
    }
    return en;
  }
}

export const packs = new Map(Object.entries({ de, fr, es }).map(([code, source]) => [code, new LanguagePack(code, source)]));
