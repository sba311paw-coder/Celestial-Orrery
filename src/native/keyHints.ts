import { isNativeApp } from './viewEvent';

const touchOnly = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);

/** Keyboard hints are for the desktop website: not the iOS app, not touch-only devices. */
export function showKeyHints(): boolean {
  return !isNativeApp() && !touchOnly();
}

/** A label with its key, "Screenshot (S)", or the label alone where there is no keyboard. */
export function withKey(label: string, key: string): string {
  return showKeyHints() ? `${label} (${key})` : label;
}

/** Drops a key written into a longer text, such as "(Shift+M)" or "(or press Shift+V)". */
export function withoutKeyHint(text: string): string {
  return showKeyHints() ? text : text.replace(/ \((?:or press )?(?:Shift\+)?[^()\s]\)/g, '');
}

/** What messages call the place the Orrery runs. */
export function hereName(): 'the app' | 'this device' | 'this browser' {
  if (isNativeApp()) return 'the app';
  return touchOnly() ? 'this device' : 'this browser';
}
