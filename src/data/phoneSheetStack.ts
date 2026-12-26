/**
 * The one place that knows which phone sheets are open: one open at a time, and a tap on the sky
 * folds it. Pure; the React side is usePhoneSheet in components/SheetFold.tsx.
 */
export interface PhoneSheetEntry {
  id: string;
  /** Sheets this one was opened from inside; they stay as they are behind it. */
  parents: readonly string[];
  /** Cards hold a selection, so another sheet folds them; everything else is closed. */
  keep: boolean;
  fold: () => void;
  close: () => void;
}

const entries = new Map<string, PhoneSheetEntry>();
const folded = new Set<string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());

export function subscribePhoneSheets(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const isSheetFolded = (id: string): boolean => folded.has(id);
export const anyPhoneSheetOpen = (): boolean => entries.size > 0;
export const otherPhoneSheetOpen = (id: string): boolean => [...entries.keys()].some((key) => key !== id);

export function setSheetFolded(id: string, value: boolean): void {
  if (folded.has(id) === value) return;
  if (value) folded.add(id);
  else folded.delete(id);
  changed();
}

/** `id` has just opened or unfolded: put every other sheet away. */
export function presentPhoneSheet(id: string): void {
  const me = entries.get(id);
  if (!me) return;
  for (const other of [...entries.values()]) {
    if (other === me || me.parents.includes(other.id) || other.parents.includes(id)) continue;
    if (other.keep) other.fold();
    else other.close();
  }
}

export function registerPhoneSheet(entry: PhoneSheetEntry, present = true): () => void {
  entries.set(entry.id, entry);
  if (present) presentPhoneSheet(entry.id);
  changed();
  return () => {
    if (entries.get(entry.id) !== entry) return;
    entries.delete(entry.id);
    folded.delete(entry.id);
    changed();
  };
}

/** For the button that opened a sheet: true when it was folded and is now open again. */
export function unfoldPhoneSheet(id: string): boolean {
  if (!folded.has(id)) return false;
  setSheetFolded(id, false);
  presentPhoneSheet(id);
  return true;
}

/** Folds the open sheets. One that another sheet was opened from stays, so that sheet is not lost. */
export function foldPhoneSheetsForSkyTap(): boolean {
  const open = [...entries.values()];
  let foldedAny = false;
  for (const entry of open) {
    if (folded.has(entry.id) || open.some((other) => other.parents.includes(entry.id))) continue;
    foldedAny = true;
    entry.fold();
  }
  return foldedAny;
}

export function resetPhoneSheetsForTests(): void {
  entries.clear();
  folded.clear();
}
