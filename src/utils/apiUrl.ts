/**
 * Prefixes `/api/...` paths with `import.meta.env.VITE_API_BASE` when running
 * inside a native mobile bundle (such as Capacitor on iOS). Empty by default
 * so the web build continues to call its own origin directly.
 */
export function apiUrl(path: string, baseOverride?: string): string {
  const rawBase =
    baseOverride !== undefined
      ? baseOverride
      : typeof import.meta !== 'undefined' && import.meta.env
        ? String(import.meta.env.VITE_API_BASE ?? '')
        : '';
  const normalizedBase = rawBase.trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!normalizedBase) {
    return normalizedPath;
  }
  return `${normalizedBase}${normalizedPath}`;
}
