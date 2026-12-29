import { REAL_TIME_DAYS_PER_SEC } from './orbitSpeedPresets';

// The date the user sees and picks is the device's local date; simDays itself stays on UTC.

// J2000 reference epoch: Jan 1, 2000 12:00 UTC
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export function formatSimEpoch(simDays: number): string {
  const date = new Date(J2000_MS + simDays * 86400000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  if (y < 1 || y > 9999) {
    return '';
  }
  return `${String(y).padStart(4, '0')}-${m}-${d}`;
}

export function parseEpochDateToSimDays(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  // Local noon. setFullYear, because the Date constructor reads years 0-99 as 1900-1999.
  const local = new Date(2000, 0, 1, 12, 0, 0);
  local.setFullYear(year, month - 1, day);
  if (
    local.getFullYear() !== year ||
    local.getMonth() !== month - 1 ||
    local.getDate() !== day
  ) {
    return null;
  }
  return (local.getTime() - J2000_MS) / 86400000;
}

/**
 * The frame loop stops while the app is in the background, so a Real time clock would fall
 * behind and keep showing yesterday. Adds the missed time back; other speeds just resume.
 */
export function resumedSimDays(simDays: number, hiddenMs: number, speed: number, playing: boolean): number {
  if (!playing || speed !== REAL_TIME_DAYS_PER_SEC || !(hiddenMs > 0)) return simDays;
  return simDays + hiddenMs / 86400000;
}
