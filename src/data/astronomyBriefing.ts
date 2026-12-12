import { apiUrl } from '../utils/apiUrl';
import { OFFLINE_NOTICE_MESSAGE } from '../hooks/useOnlineStatus';

export type AstronomyBriefingTopic = 'discoveries' | 'events' | 'missions' | 'custom';

export interface AstronomyBriefingRequest {
  systemName: string;
  bodyName?: string;
  designation?: string;
  spectralOrClass?: string;
  topic: AstronomyBriefingTopic;
  customQuestion?: string;
  forceRefresh?: boolean;
}

export interface AstronomyBriefingSource {
  title: string;
  uri: string;
  domain: string;
}

export interface AstronomyBriefingResponse {
  summary: string;
  sources: AstronomyBriefingSource[];
  searchQueries: string[];
  targetLabel: string;
  topic: AstronomyBriefingTopic;
  model: string;
  fetchedAt: string;
  cached?: boolean;
}

export interface ParsedBriefingBlock {
  type: 'heading' | 'bullet' | 'paragraph';
  text: string;
}

export interface InlineSegment {
  text: string;
  bold: boolean;
}

export function buildBriefingCacheKey(req: AstronomyBriefingRequest): string {
  return [
    req.systemName.trim().toLowerCase(),
    (req.bodyName ?? '').trim().toLowerCase(),
    req.topic,
    (req.customQuestion ?? '').trim().toLowerCase(),
  ].join('|');
}

export function extractDisplayDomain(uri: string): string {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Safely parses markdown-like text returned by Gemini into structured React-renderable blocks
 * without using dangerouslySetInnerHTML.
 */
export function parseBriefingBlocks(markdown: string): ParsedBriefingBlock[] {
  const blocks: ParsedBriefingBlock[] = [];
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line || /^---+$/.test(line)) continue;

    if (/^#{1,4}\s+/.test(line)) {
      blocks.push({
        type: 'heading',
        text: line.replace(/^#{1,4}\s+/, '').trim(),
      });
    } else if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      blocks.push({
        type: 'bullet',
        text: line.replace(/^([-*•]|\d+\.)\s+/, '').trim(),
      });
    } else {
      blocks.push({
        type: 'paragraph',
        text: line,
      });
    }
  }

  return blocks;
}

/**
 * Splits a text line into plain and **bold** inline segments safely.
 */
export function parseInlineBoldSegments(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), bold: false });
    }
    segments.push({ text: match[1], bold: true });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), bold: false });
  }

  return segments.length > 0 ? segments : [{ text, bold: false }];
}

/**
 * Queries GET /api/health once at startup to check whether server-side AI briefings
 * are enabled. Any network, HTTP, or parse error safely resolves to false (OFF).
 */
export async function fetchBriefingEnabled(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(apiUrl('/api/health'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return false;
    const data = (await response.json().catch(() => null)) as {
      briefingEnabled?: unknown;
    } | null;
    return data?.briefingEnabled === true;
  } catch {
    return false;
  }
}

export async function fetchAstronomyBriefing(
  request: AstronomyBriefingRequest,
  signal?: AbortSignal
): Promise<AstronomyBriefingResponse | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(OFFLINE_NOTICE_MESSAGE);
  }

  let response: Response;
  try {
    response = await fetch(apiUrl('/api/astronomy/briefing'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(OFFLINE_NOTICE_MESSAGE);
    }
    throw err;
  }

  const data = (await response.json().catch(() => ({}))) as Partial<AstronomyBriefingResponse> & {
    error?: string;
    disabled?: boolean;
  };

  if (response.status === 503 && data.disabled === true) {
    return null;
  }

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return {
    summary: data.summary ?? '',
    sources: Array.isArray(data.sources) ? data.sources : [],
    searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
    targetLabel: data.targetLabel ?? request.bodyName ?? request.systemName,
    topic: (data.topic as AstronomyBriefingTopic) ?? request.topic,
    model: data.model ?? 'gemini-4-hydrogen',
    fetchedAt: data.fetchedAt ?? new Date().toISOString(),
    cached: data.cached,
  };
}
