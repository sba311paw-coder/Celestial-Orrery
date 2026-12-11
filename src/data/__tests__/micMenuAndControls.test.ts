import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeMoreSystemsMenuPosition,
  MoreSystemsDropdown,
  resolveMoreSystemsKeyAction,
} from '../../components/MoreSystemsDropdown';
import {
  resolveVoiceTriggerClickAction,
  VoiceCommandControl,
} from '../../components/VoiceCommandControl';
import { STAR_SYSTEMS, StarSystemData } from '../systems';
import { filterStarSystems } from '../systemSearch';
import {
  DOCK_COLLAPSED_STORAGE_KEY,
  getMoreSystemsList,
  loadDockCollapsedPreference,
  saveDockCollapsedPreference,
} from '../../utils/uiPreferences';

const portaledCalls: Array<{ node: React.ReactNode; container: unknown }> = [];

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return {
    ...actual,
    createPortal: (node: React.ReactNode, container: Element | DocumentFragment) => {
      portaledCalls.push({ node, container });
      return null as unknown as React.ReactPortal;
    },
  };
});

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function collectReactElements(
  node: React.ReactNode,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean,
  out: Array<React.ReactElement<Record<string, unknown>>> = []
): Array<React.ReactElement<Record<string, unknown>>> {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectReactElements(child, predicate, out);
    return out;
  }
  if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (predicate(el)) out.push(el);
    if (el.props && 'children' in el.props) {
      collectReactElements(el.props.children as React.ReactNode, predicate, out);
    }
  }
  return out;
}

function extractTextContent(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(extractTextContent).join('');
  if (React.isValidElement(node)) {
    const el = node as React.ReactElement<{ children?: React.ReactNode }>;
    return extractTextContent(el.props.children);
  }
  return '';
}

describe('Microphone permission discipline', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes microphone from metadata.json requestFramePermissions while keeping majorCapabilities', () => {
    const metadataPath = path.resolve(process.cwd(), 'metadata.json');
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8')) as {
      requestFramePermissions?: string[];
      majorCapabilities?: string[];
    };
    expect(metadata.requestFramePermissions ?? []).not.toContain('microphone');
    expect(metadata.majorCapabilities).toContain('MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API');
  });

  it('makes zero microphone, SpeechRecognition, or permissions.query calls without a click even when "always" is saved', () => {
    const startSpy = vi.fn();
    const ctorSpy = vi.fn(function FakeSpeechRecognition() {
      return {
        continuous: false,
        interimResults: false,
        lang: 'en-US',
        onstart: null,
        onend: null,
        onerror: null,
        onresult: null,
        start: startSpy,
        stop: vi.fn(),
        abort: vi.fn(),
      };
    });
    const getUserMediaSpy = vi.fn();
    const permissionsQuerySpy = vi.fn();
    const fakeStorage = createMemoryStorage({
      'celestial-orrery-voice-permission': 'always',
    });

    vi.stubGlobal('window', {
      SpeechRecognition: ctorSpy,
      localStorage: fakeStorage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: getUserMediaSpy },
      permissions: { query: permissionsQuerySpy },
    });

    const html = renderToStaticMarkup(
      React.createElement(VoiceCommandControl, { onExecuteAction: vi.fn() })
    );

    expect(html).toContain('Voice');
    expect(html).not.toContain('Allow microphone for voice commands?');
    expect(ctorSpy).not.toHaveBeenCalled();
    expect(startSpy).not.toHaveBeenCalled();
    expect(getUserMediaSpy).not.toHaveBeenCalled();
    expect(permissionsQuerySpy).not.toHaveBeenCalled();
  });

  it('opens the app permission panel on voice button click without calling SpeechRecognition yet', () => {
    const action = resolveVoiceTriggerClickAction({
      isListening: false,
      panelOpen: false,
      permissionMode: 'unset',
      showPermissionPrompt: false,
      speechSupported: true,
    });
    expect(action).toBe('open-and-prompt');

    const html = renderToStaticMarkup(
      React.createElement(VoiceCommandControl, {
        onExecuteAction: vi.fn(),
        initialOpen: true,
        initialShowPermissionPrompt: true,
      })
    );
    expect(html).toContain('Allow microphone for voice commands?');
    expect(html).toContain('Allow one time');
    expect(html).toContain('Allow always');
    expect(html).toContain('Do not allow');
  });
});

describe('"More systems" top-bar dropdown', () => {
  afterEach(() => {
    portaledCalls.length = 0;
    vi.unstubAllGlobals();
  });

  const importedSystem: StarSystemData = {
    ...STAR_SYSTEMS[1],
    id: 'archive-proxima-cen',
    name: 'Proxima Centauri',
    shortLabel: 'Proxima Cen',
    star: {
      ...STAR_SYSTEMS[1].star,
      id: 'proxima-cen-star',
      name: 'Proxima Centauri',
      spectralOrClass: 'M5.5V Red Dwarf',
    },
  };

  it('lists every system after Sol System / A Celestial Voyage including imported archive systems', () => {
    const moreBuiltIn = getMoreSystemsList(STAR_SYSTEMS);
    expect(moreBuiltIn.map((s) => s.id)).toEqual([
      'trappist1',
      'kepler186',
      'cancri55',
      'hd189733',
      'barnard',
    ]);
    expect(moreBuiltIn.some((s) => s.id === 'solar')).toBe(false);

    const withImported = getMoreSystemsList([...STAR_SYSTEMS, importedSystem]);
    expect(withImported.map((s) => s.id)).toContain('archive-proxima-cen');
  });

  it('portals menu items onto document.body outside the clipped nav strip, makes them clickable, and switches system when TRAPPIST-1 is selected', () => {
    const moreSystems = getMoreSystemsList([...STAR_SYSTEMS, importedSystem]);
    const trappist = moreSystems.find((s) => s.id === 'trappist1')!;
    const fakeBody = { nodeName: 'BODY' } as unknown as HTMLElement;
    vi.stubGlobal('document', { body: fakeBody });

    let selectedSystemId = 'solar';
    const onSelectSystem = vi.fn((sysId: string) => {
      selectedSystemId = sysId;
    });

    // Closed state: nothing portaled onto document.body
    const closedTriggerHtml = renderToStaticMarkup(
      React.createElement(MoreSystemsDropdown, {
        systems: moreSystems,
        activeSystemId: selectedSystemId,
        isActiveInMenu: false,
        activeSystem: null,
        importedSystemIds: new Set(['archive-proxima-cen']),
        searchQuery: '',
        discoveryMode: false,
        discoveryMatchCounts: new Map(),
        onSelectSystem,
        initialOpen: false,
      })
    );
    expect(closedTriggerHtml).toContain('More systems');
    expect(portaledCalls.length).toBe(0);

    // Opened state: menu is rendered via React portal directly on document.body (not inside the clipped nav strip)
    const openTriggerHtml = renderToStaticMarkup(
      React.createElement(MoreSystemsDropdown, {
        systems: moreSystems,
        activeSystemId: selectedSystemId,
        isActiveInMenu: false,
        activeSystem: null,
        importedSystemIds: new Set(['archive-proxima-cen']),
        searchQuery: '',
        discoveryMode: false,
        discoveryMatchCounts: new Map(),
        onSelectSystem,
        initialOpen: true,
      })
    );
    expect(openTriggerHtml).toContain('aria-expanded="true"');
    expect(openTriggerHtml).not.toContain('id="more-systems-listbox"');

    expect(portaledCalls.length).toBe(1);
    expect(portaledCalls[0].container).toBe(fakeBody);

    const portaledNode = portaledCalls[0].node;
    const portaledHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, portaledNode));
    expect(portaledHtml).toContain('id="more-systems-listbox"');
    expect(portaledHtml).toContain('fixed z-[90]');
    expect(portaledHtml).toContain('TRAPPIST-1');
    expect(portaledHtml).toContain('M8V');
    expect(portaledHtml).toContain('Kepler-186');
    expect(portaledHtml).toContain('55 Cancri');
    expect(portaledHtml).toContain('HD 189733');
    expect(portaledHtml).toContain('Barnard&#x27;s Star');
    expect(portaledHtml).toContain('Proxima Cen');

    // Verify every option is a clickable button in the portaled menu and click TRAPPIST-1
    const optionButtons = collectReactElements(
      portaledNode,
      (el) => el.type === 'button' && el.props.role === 'option'
    );
    expect(optionButtons.length).toBe(moreSystems.length);
    const trappistOption = optionButtons.find((btn) =>
      extractTextContent(btn.props.children as React.ReactNode).includes('TRAPPIST-1')
    );
    expect(trappistOption).toBeDefined();
    expect(typeof trappistOption!.props.onClick).toBe('function');

    // Clicking TRAPPIST-1 switches the active system
    (trappistOption!.props.onClick as () => void)();
    expect(onSelectSystem).toHaveBeenCalledTimes(1);
    expect(onSelectSystem).toHaveBeenCalledWith('trappist1');
    expect(selectedSystemId).toBe('trappist1');

    // After switching to TRAPPIST-1, trigger displays "TRAPPIST-1" and portaled menu marks it selected
    portaledCalls.length = 0;
    const activeTriggerHtml = renderToStaticMarkup(
      React.createElement(MoreSystemsDropdown, {
        systems: moreSystems,
        activeSystemId: selectedSystemId,
        isActiveInMenu: true,
        activeSystem: trappist,
        importedSystemIds: new Set(['archive-proxima-cen']),
        searchQuery: '',
        discoveryMode: false,
        discoveryMatchCounts: new Map(),
        onSelectSystem,
        initialOpen: true,
      })
    );
    expect(activeTriggerHtml).toContain('TRAPPIST-1');
    expect(activeTriggerHtml).not.toContain('>More systems<');
    expect(portaledCalls.length).toBe(1);
    const activeMenuHtml = renderToStaticMarkup(
      React.createElement(React.Fragment, null, portaledCalls[0].node)
    );
    expect(activeMenuHtml).toContain('aria-selected="true"');

    // Keyboard flow: ArrowDown opens -> ArrowDown moves to Kepler-186 -> Enter selects it -> Escape closes
    const opened = resolveMoreSystemsKeyAction('ArrowDown', {
      open: false,
      highlightedIndex: 0,
      itemCount: moreSystems.length,
      activeIndex: -1,
    });
    expect(opened).toEqual({ type: 'open', nextIndex: 0 });

    const moved = resolveMoreSystemsKeyAction('ArrowDown', {
      open: true,
      highlightedIndex: 0,
      itemCount: moreSystems.length,
      activeIndex: -1,
    });
    expect(moved).toEqual({ type: 'highlight', nextIndex: 1 });

    const selected = resolveMoreSystemsKeyAction('Enter', {
      open: true,
      highlightedIndex: 1,
      itemCount: moreSystems.length,
      activeIndex: -1,
    });
    expect(selected).toEqual({ type: 'select', index: 1 });

    const closed = resolveMoreSystemsKeyAction('Escape', {
      open: true,
      highlightedIndex: 1,
      itemCount: moreSystems.length,
      activeIndex: -1,
    });
    expect(closed).toEqual({ type: 'close', restoreFocus: true });
  });

  it('keeps the portaled menu clamped inside narrow viewports', () => {
    const narrowPos = computeMoreSystemsMenuPosition(
      { top: 12, bottom: 42, left: 290, right: 350, width: 60 },
      { width: 360, height: 640 }
    );
    expect(narrowPos.left).toBeGreaterThanOrEqual(12);
    expect(narrowPos.left + narrowPos.width).toBeLessThanOrEqual(360 - 12);
    expect(narrowPos.top).toBe(48);
    expect(narrowPos.top + narrowPos.maxHeight).toBeLessThanOrEqual(640 - 12);

    const desktopPos = computeMoreSystemsMenuPosition(
      { top: 10, bottom: 40, left: 620, right: 730, width: 110 },
      { width: 1440, height: 900 }
    );
    expect(desktopPos.left).toBe(620);
    expect(desktopPos.top).toBe(46);
    expect(desktopPos.width).toBe(312);
  });

  it('applies the search box filter to the More systems list', () => {
    const filtered = getMoreSystemsList(filterStarSystems([...STAR_SYSTEMS, importedSystem], 'M8V'));
    expect(filtered.map((s) => s.id)).toEqual(['trappist1']);
  });
});

describe('Bottom control dock first-visit default and persistence', () => {
  it('starts hidden ("Show Controls" visible) on first visit when no preference is stored', () => {
    const storage = createMemoryStorage();
    expect(loadDockCollapsedPreference(storage)).toBe(true);
  });

  it('persists and restores the user last open/collapsed choice across visits', () => {
    const storage = createMemoryStorage();
    saveDockCollapsedPreference(false, storage);
    expect(storage.getItem(DOCK_COLLAPSED_STORAGE_KEY)).toBe('false');
    expect(loadDockCollapsedPreference(storage)).toBe(false);

    saveDockCollapsedPreference(true, storage);
    expect(storage.getItem(DOCK_COLLAPSED_STORAGE_KEY)).toBe('true');
    expect(loadDockCollapsedPreference(storage)).toBe(true);
  });

  it('falls back safely to hidden if stored value is unexpected', () => {
    const storage = createMemoryStorage({
      [DOCK_COLLAPSED_STORAGE_KEY]: 'corrupt',
    });
    expect(loadDockCollapsedPreference(storage)).toBe(true);
  });
});
