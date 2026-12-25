/**
 * Pure formatting and label helpers for the fixed dock "Time" pull-down menu.
 * Shared by the live speed readout and the VoiceOver aria-valuetext on the speed slider.
 */

export const QUICK_TIME_PRESET_SHORT_LABELS: Readonly<Record<string, string>> = {
  realtime: 'Real time',
  'eclipse-slow': 'Slow-mo',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/**
 * Formats a signed simulation speed (days per real second) for plain-English
 * readout inside the Time menu and VoiceOver announcements:
 * - Paused -> "Paused"
 * - 1x real time -> "Real time"
 * - Sub-0.01 d/s -> "1.4 min/s" / "1 min/s"
 * - < 1 d/s -> "0.05 days/s"
 * - 1..10 d/s -> "1 day/s", "2.5 days/s"
 * - 10..360 d/s -> "30 days/s"
 * - ~365 d/s -> "1 year/s"
 * - > 370 d/s -> "2 years/s"
 */
export function formatSpeedForReadout(daysPerSec: number, isPlaying: boolean): string {
  if (!isPlaying || !Number.isFinite(daysPerSec)) return 'Paused';
  const sign = daysPerSec < 0 ? '-' : '';
  const abs = Math.abs(daysPerSec);
  if (abs === 0) return '0 days/s';
  if (abs <= 0.0002) return `${sign}Real time`;
  if (abs < 0.01) {
    const mins = Number((abs * 1440).toFixed(1));
    return `${sign}${mins} ${mins === 1 ? 'min' : 'mins'}/s`;
  }
  if (abs < 1) {
    const rounded = Number(abs.toFixed(2));
    return `${sign}${rounded} ${rounded === 1 ? 'day' : 'days'}/s`;
  }
  if (abs < 10) {
    const rounded = Number(abs.toFixed(1));
    return `${sign}${rounded} ${rounded === 1 ? 'day' : 'days'}/s`;
  }
  if (abs >= 360 && abs <= 370) {
    return `${sign}1 year/s`;
  }
  if (abs > 370) {
    const yrs = Number((abs / 365.25).toFixed(1));
    return `${sign}${yrs} ${yrs === 1 ? 'year' : 'years'}/s`;
  }
  const wholeDays = Math.round(abs);
  return `${sign}${wholeDays} ${wholeDays === 1 ? 'day' : 'days'}/s`;
}

/**
 * Converts `formatSpeedForReadout` output into spoken VoiceOver slider text
 * (e.g. "2 days/s" -> "2 days per second", "1 year/s" -> "1 year per second").
 */
export function formatSpeedAriaValueText(daysPerSec: number, isPlaying: boolean): string {
  const base = formatSpeedForReadout(daysPerSec, isPlaying);
  if (base === 'Paused' || base === 'Real time' || base === '-Real time') {
    return base.startsWith('-') ? `${base.slice(1)} backwards` : base;
  }
  const isReverse = base.startsWith('-');
  const unsigned = isReverse ? base.slice(1) : base;
  const spoken = unsigned.replace('/s', ' per second');
  return isReverse ? `${spoken} backwards` : spoken;
}

export function getQuickTimePresetLabel(presetId: string, fallback: string): string {
  return QUICK_TIME_PRESET_SHORT_LABELS[presetId] ?? fallback;
}

/**
 * Compact speed label for narrow dock/phone bars:
 * - "Real time" -> "1×"
 * - "1.6 mins/s" / "1 min/s" -> "1.6 min/s" / "1 min/s" (never "m/s", which reads as metres/s)
 * - "2 hours/s" / "1 hour/s" / "6 hrs/s" -> "2 h/s" / "1 h/s" / "6 h/s"
 * - "2 days/s" / "1 day/s" -> "2 d/s" / "1 d/s"
 * - "2 years/s" / "1 year/s" -> "2 y/s" / "1 y/s"
 */
export function formatShortSpeedReadout(speedReadoutLabel: string): string {
  return speedReadoutLabel
    .replace('Real time', '1×')
    .replace(' days/s', ' d/s')
    .replace(' day/s', ' d/s')
    .replace(' years/s', ' y/s')
    .replace(' year/s', ' y/s')
    .replace(' hours/s', ' h/s')
    .replace(' hour/s', ' h/s')
    .replace(' hrs/s', ' h/s')
    .replace(' hr/s', ' h/s')
    .replace(' mins/s', ' min/s')
    .replace(' min/s', ' min/s');
}
