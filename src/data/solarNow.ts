const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/** The device's date and time as days since J2000, which is what the Solar System clock counts. */
export function currentSolarSimDays(nowMs: number = Date.now()): number {
  return (nowMs - J2000_MS) / 86400000;
}
