import type { Visit } from './types';

export type Regimen = { text: string; uses: number };

/** `from` and `to` are positions in the notes. `typed` is false when it doesn't complete what was written. */
export type Suggestion = { label: string; insert: string; from: number; to: number; typed: boolean; saved: boolean };

const MAX_SAVED = 80;
const SHOWN = 5;

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function suggest(notes: string, caret: number, drugs: string[], regimens: Regimen[]): Suggestion[] {
  const newline = notes.indexOf('\n', caret);
  const end = newline === -1 ? notes.length : newline;
  const lineStart = notes.lastIndexOf('\n', caret - 1) + 1;
  const indent = notes.slice(lineStart, end).match(/^[\s\-•*]*/)![0].length;
  const start = lineStart + indent;
  const line = plain(notes.slice(start, end));

  const typed: Suggestion[] = [];
  if (line.trim() && caret === end) {
    for (const { text } of regimens) {
      if (plain(text).startsWith(line) && plain(text) !== line) {
        typed.push({ label: text, insert: `${text}\n`, from: start, to: end, typed: true, saved: true });
      }
    }
    const word = notes.slice(start, end).match(/\p{L}{3,}$/u)?.[0];
    if (word) {
      for (const drug of drugs) {
        if (plain(drug).startsWith(plain(word)) && drug.length > word.length) {
          typed.push({ label: drug, insert: `${drug} `, from: end - word.length, to: end, typed: true, saved: false });
        }
      }
    }
  }
  if (typed.length) return typed.slice(0, SHOWN);

  return regimens.slice(0, SHOWN).map(({ text }) => ({
    label: text,
    insert: line.trim() ? `\n${text}\n` : `${text}\n`,
    from: line.trim() ? end : start,
    to: end,
    typed: false,
    saved: true,
  }));
}

/** Only the regimen is kept, never the free text, so nothing about the patient is stored. */
export function remember(regimens: Regimen[], { medications }: Visit): Regimen[] {
  const next = [...regimens];
  for (const med of medications) {
    if (!med.name.trim() || !med.dose.trim()) continue;
    const text = [`${med.name.trim()} ${med.dose.trim()}`, med.route, med.frequency, med.duration]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(', ');
    const known = next.findIndex((r) => plain(r.text) === plain(text));
    const uses = known === -1 ? 1 : next.splice(known, 1)[0].uses + 1;
    next.unshift({ text, uses });
  }
  return next.sort((a, b) => b.uses - a.uses).slice(0, MAX_SAVED);
}
