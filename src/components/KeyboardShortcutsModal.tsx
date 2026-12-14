import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Playback & Time',
    items: [
      { keys: ['Space'], description: 'Play or pause orbital simulation' },
      { keys: ['R'], description: 'Reverse time direction (FWD / REV)' },
      { keys: ['['], description: 'Halve simulation speed' },
      { keys: [']'], description: 'Double simulation speed' },
      { keys: ['0'], description: 'Reset epoch to default date' },
    ],
  },
  {
    title: 'Camera & Navigation',
    items: [
      { keys: ['1', '–', '9'], description: 'Switch active star system (built-in & NASA imported)' },
      { keys: ['←', '→'], description: 'Focus previous or next celestial body' },
      { keys: ['V'], description: 'Cycle camera perspective view' },
      { keys: ['Shift', 'M'], description: 'Toggle Orbit Snap camera distance lock' },
      { keys: ['Shift', 'V'], description: 'Cycle VR Celestial Office background environment (Station / Mars / Lunar)' },
      { keys: ['Esc'], description: 'Return to system overview or close modal' },
    ],
  },
  {
    title: 'Display & Lighting',
    items: [
      { keys: ['O'], description: 'Toggle orbital ellipse paths' },
      { keys: ['Shift', 'O'], description: 'Toggle Fade Orbit opacity decay on older path segments' },
      { keys: ['Shift', 'D'], description: 'Toggle camera-distance depth opacity decay on orbit trails & paths' },
      { keys: ['Shift', 'E'], description: 'Overlay dashed Ideal Circular orbit (e = 0) vs. Keplerian ellipse' },
      { keys: ['T'], description: 'Toggle swept orbital trails' },
      { keys: ['L'], description: 'Toggle 3D celestial labels' },
      { keys: ['Z'], description: 'Toggle habitable zone band' },
      { keys: ['Shift', 'Z'], description: 'Toggle exoplanet atmospheric bio-signature indicators (CH₄/O₂) overlay' },
      { keys: ['D'], description: 'Toggle ecliptic orrery dial' },
      { keys: ['E'], description: 'Toggle radial ecliptic grid plane' },
      { keys: ['F'], description: 'Toggle spacetime gravity well overlay' },
      { keys: ['B'], description: 'Toggle heliopause & termination shock' },
      { keys: ['K'], description: 'Toggle focused planet Hill sphere' },
      { keys: [','], description: 'Toggle Hill sphere stability heatmap' },
      { keys: ['G'], description: 'Toggle L1–L5 Lagrange points' },
      { keys: ['Shift', 'G'], description: 'Toggle Sun–Earth L1–L5 marker icons (Solar System)' },
      { keys: ['J'], description: 'Toggle L1–L5 stability contour plots' },
      { keys: ['Shift', 'J'], description: 'Toggle Lagrange Point Path mission trajectories & stability regions' },
      { keys: ['Shift', 'K'], description: 'Toggle L1–L5 potential 100-orbit sparkline evolution overlay' },
      { keys: ['P'], description: 'Toggle Parallax View mode' },
      { keys: ['W'], description: 'Toggle focused planet velocity vectors' },
      { keys: ['Shift', 'W'], description: 'Toggle velocity vectors (direction & relative speed) for all orbiting bodies' },
      { keys: ['Shift', 'T'], description: 'Toggle focused planet tidal force vectors' },
      { keys: ['Y'], description: 'Toggle dynamic ray-traced lighting' },
      { keys: ['Shift', 'B'], description: 'Toggle post-processing bloom & luminosity-class lens flares' },
      { keys: ['Shift', 'L'], description: 'Cycle Lighting Environment preset (High Contrast / Soft Diffuse / Twilight)' },
      { keys: ['M'], description: 'Toggle True Color / False Color Albedo' },
      { keys: ['A'], description: 'Toggle ambient starlight fill' },
      { keys: ['I'], description: 'Toggle planetary ring systems' },
      { keys: ['U'], description: 'Toggle full-sky constellation names, star lines & night sky orientation' },
      { keys: ['Shift', 'A'], description: 'Toggle 3D celestial sphere RA/Dec grid & Galactic Plane overlay' },
      { keys: ['X'], description: 'Toggle orbital resonance conjunction visualizer' },
      { keys: ['Shift', 'X'], description: 'Toggle color-coded 3D orbital resonance arc map' },
      { keys: ['Shift', 'R'], description: 'Toggle interactive dashed-line orbital resonance chains overlay' },
      { keys: ['Shift', 'P'], description: 'Toggle orbital Period Histogram harmonic overlay' },
      { keys: ['Shift', 'N'], description: 'Toggle N-body & J2 orbital perturbations real-time variance chart' },
      { keys: ['Shift', 'C'], description: 'Toggle Collision Proximity close-approach markers' },
      { keys: ['Q'], description: 'Toggle stellar spectral class halos' },
      { keys: ['Shift', 'Q'], description: 'Toggle 3D planetary interior cutaway when visiting a planet' },
      { keys: [';'], description: 'Toggle 3D sidereal rotation & day/night cycles' },
      { keys: ['\\'], description: 'Toggle Star Cluster View navigational background' },
      { keys: ['Shift', '\\'], description: 'Expand to Milky Way Galaxy & Local Group neighboring galaxies' },
      { keys: ['.'], description: 'Toggle Light-Travel Delay orbital simulation' },
    ],
  },
  {
    title: 'Interface & Tools',
    items: [
      { keys: ['/'], description: 'Toggle Habitable Zone Discovery Mode' },
      { keys: ['S'], description: 'Export PNG screenshot of 3D view' },
      { keys: ['Shift', 'S'], description: 'Export orbital paths & raw Keplerian telemetry as JSON' },
      { keys: ['='], description: 'Toggle D3 Scale Comparison overlay' },
      { keys: ['Shift', 'F'], description: 'Open or close Light Curve transit photometry modal' },
      { keys: ['Shift', 'I'], description: 'Open or close Exoplanet Surface Viewer 3D topography modal' },
      { keys: ['Shift', 'H'], description: 'Open or close Mass–Orbit Habitable Zone Clustering chart' },
      { keys: ['C'], description: 'Open or close system comparison' },
      { keys: ['N'], description: 'Open or close Solar System review notes' },
      { keys: ['H'], description: 'Toggle Zen mode (hide / show HUD)' },
      { keys: ['?'], description: 'Open or close keyboard shortcuts' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Keyboard className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2
              id="shortcuts-modal-title"
              className="font-display text-base font-semibold text-white truncate"
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#070b14] flex items-center gap-2.5 text-xs text-slate-200 shrink-0">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-5 h-5 font-mono text-[11px] font-bold text-[#bef264] shrink-0"
          >
            [ ]
          </span>
          <span>Corner brackets show what you selected.</span>
        </div>

        <div className="flex-1 overflow-y-auto orrery-scroll p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-medium text-cyan-300 border-b border-slate-800/90 pb-1.5">
                {group.title}
              </h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.description}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-300">{item.description}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) =>
                        k === '–' ? (
                          <span key={`${k}-${idx}`} className="text-slate-500 text-[11px]">
                            –
                          </span>
                        ) : (
                          <kbd
                            key={`${k}-${idx}`}
                            className="font-mono-tabular px-1.5 py-0.5 rounded border border-slate-700/90 bg-slate-900 text-slate-100 text-[11px] min-w-[24px] text-center"
                          >
                            {k}
                          </kbd>
                        )
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
