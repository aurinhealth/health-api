import de from './preview-de.js';
import fr from './preview-fr.js';
import es from './preview-es.js';

export const previewPacks = new Map(Object.entries({ de, fr, es }).map(([code, rows]) =>
  [code, new Map(rows.map(([cs, en, translation]) => [JSON.stringify([cs, en]), translation]))]));
