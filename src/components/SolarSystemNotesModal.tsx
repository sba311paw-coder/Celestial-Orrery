import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Compass, Download, Search, X } from 'lucide-react';
import {
  buildAllSystemsSummaryStats,
  getBodyFieldNote,
  getMoonDetail,
  loadUserPlanetNotes,
  saveUserPlanetNote,
} from '../data/planetaryNotes';
import { detectSystemResonances, shortResonanceBodyName } from '../data/resonances';
import { STAR_SYSTEMS, StarSystemData } from '../data/systems';

interface SolarSystemNotesModalProps {
  isOpen: boolean;
  activeSystem: StarSystemData;
  onClose: () => void;
  onFocusBody: (systemId: string, bodyId?: string) => void;
  onFocusMoon?: (systemId: string, bodyId: string, moonId: string) => void;
}

function formatTempC(tempK: number): string {
  const c = tempK - 273.15;
  return `${c >= 0 ? '+' : ''}${Math.round(c)} °C (${tempK} K)`;
}

function formatDistanceMillionKm(au: number): string {
  return `${(au * 149.598).toFixed(1)} M km`;
}

function formatPeriodCompact(days: number): string {
  if (days <= 0) return '—';
  if (days >= 730) {
    return `${days.toLocaleString('en-US', { maximumFractionDigits: 0 })} d (${(days / 365.256).toFixed(2)} yr)`;
  }
  return `${days.toFixed(2)} d (${(days / 365.256).toFixed(2)} yr)`;
}

function buildSystemMarkdownSection(
  system: StarSystemData,
  userNotes: Record<string, string>
): string {
  const resonances = detectSystemResonances(system);
  const lines: string[] = [];
  lines.push(`# ${system.name} — Visualization & Planetary Reference Notes`);
  lines.push('');
  lines.push(
    `> Verified against NASA Planetary & Exoplanet Archive metrics. Covers **True Surface Color**, **False Color Albedo Mapping**, orbital dynamics, and personal study notes.`
  );
  lines.push('');
  lines.push('## 1. System Overview & Outer Boundaries');
  lines.push(
    `- **Host Star:** ${system.star.name} (${system.star.spectralOrClass}, ${system.starTempK} K, ${system.starMassSolar.toFixed(4)} M☉, ${system.starLuminositySolar.toExponential(2)} L☉)`
  );
  lines.push(
    `- **Habitable Zone:** ${system.habitableZoneAU[0].toFixed(3)} – ${system.habitableZoneAU[1].toFixed(3)} AU`
  );
  lines.push(
    `- **Outer Heliosphere:** Termination Shock ~${system.heliosphere.terminationShockAU} AU · Heliopause ~${system.heliosphere.heliopauseAU} AU`
  );
  if (system.hasAsteroidBelt) {
    lines.push(
      `- **Asteroid Belt:** Modeled between Mars and Jupiter (${system.hasAsteroidBelt.count} instanced rocky bodies)`
    );
  }
  lines.push('');
  lines.push('## 2. Planetary Fact Sheet Parameters');
  lines.push(
    '| Body | Distance (AU / 10⁶ km) | Orbital Period | Eccentricity | Inclination | Axial Tilt | Rotation Period | Radius (km) | Mass (M⊕) | Mean Temp |'
  );
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
  for (const p of system.planets) {
    const rotStr =
      p.rotationPeriodHours < 0
        ? `${p.rotationPeriodHours.toFixed(1)} h (Retrograde)`
        : `${p.rotationPeriodHours.toFixed(1)} h`;
    lines.push(
      `| **${p.name}** | ${p.semiMajorAxisAU.toFixed(4)} AU (${formatDistanceMillionKm(p.semiMajorAxisAU)}) | ${formatPeriodCompact(p.orbitalPeriodDays)} | ${p.eccentricity.toFixed(4)} | ${p.inclinationDeg.toFixed(2)}° | ${p.axialTiltDeg.toFixed(2)}° | ${rotStr} | ${p.radiusKm.toLocaleString('en-US')} | ${p.massEarth} | ${formatTempC(p.meanTempK)} |`
    );
  }
  lines.push('');
  if (resonances.length > 0) {
    lines.push('## 3. Detected Mean-Motion Orbital Resonances');
    for (const r of resonances) {
      lines.push(
        `- **${shortResonanceBodyName(r.innerBody.name)} : ${shortResonanceBodyName(r.outerBody.name)} (${r.ratioLabel})** — Actual ratio ${r.actualRatio.toFixed(3)}× (Δ${r.deviationPct.toFixed(2)}%), ${r.isAdjacent ? 'adjacent pair' : 'harmonic pair'}.`
      );
    }
    lines.push('');
  }
  lines.push('## 4. Photo-Realistic Surface & Albedo Review Guide');
  for (const body of [system.star, ...system.planets]) {
    const note = getBodyFieldNote(body);
    lines.push(`### ${body.name} (${body.designation})`);
    lines.push(`- **True Surface Color:** ${note.trueColorFeatures}`);
    lines.push(`- **False Color Albedo Mapping:** ${note.falseAlbedoInterpretation}`);
    lines.push(`- **Atmosphere / Rings / Moons:** ${note.atmosphereAndRings} · ${note.moonCountLabel}`);
    lines.push(`- **Scientific Highlight:** ${note.scienceHighlights}`);
    if (userNotes[body.id]) {
      lines.push(`- **My Review Note:** ${userNotes[body.id]}`);
    }
    if (body.moons && body.moons.length > 0) {
      lines.push('- **Modeled Satellites:**');
      for (const m of body.moons) {
        const md = getMoonDetail(m, body.id);
        lines.push(
          `  - **${md.name}** (${md.classification}, R=${md.radiusKm} km, P=${Math.abs(m.orbitalPeriodDays).toFixed(2)} d${m.orbitalPeriodDays < 0 ? ' retrograde' : ''}): ${md.features}`
        );
        if (userNotes[m.id]) {
          lines.push(`    - *My Note:* ${userNotes[m.id]}`);
        }
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export const SolarSystemNotesModal: React.FC<SolarSystemNotesModalProps> = ({
  isOpen,
  activeSystem,
  onClose,
  onFocusBody,
  onFocusMoon,
}) => {
  const [selectedSystemId, setSelectedSystemId] = useState<string>(activeSystem.id);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [userNotes, setUserNotes] = useState<Record<string, string>>(() => loadUserPlanetNotes());
  const [downloaded, setDownloaded] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedSystemId(activeSystem.id);
      setUserNotes(loadUserPlanetNotes());
    }
  }, [isOpen, activeSystem.id]);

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

  const systemsToRender = useMemo(() => {
    if (selectedSystemId === 'all') return STAR_SYSTEMS;
    const found = STAR_SYSTEMS.find((s) => s.id === selectedSystemId) ?? STAR_SYSTEMS[0];
    return [found];
  }, [selectedSystemId]);

  const stats = useMemo(() => buildAllSystemsSummaryStats(STAR_SYSTEMS), []);

  if (!isOpen) return null;

  const q = searchQuery.trim().toLowerCase();

  const handleUpdateNote = (id: string, value: string) => {
    setUserNotes(saveUserPlanetNote(id, value));
  };

  const handleDownloadMarkdown = () => {
    const md = systemsToRender
      .map((sys) => buildSystemMarkdownSection(sys, userNotes))
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      selectedSystemId === 'all'
        ? 'all-planetary-systems-review-notes.md'
        : `${selectedSystemId}-review-notes.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 1600);
  };

  const primaryDocSystem = systemsToRender[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-notes-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <h2
                id="review-notes-title"
                className="font-display text-base font-semibold text-white truncate"
              >
                {selectedSystemId === 'all'
                  ? `All Planetary Systems — Reference & Review Notes (${stats.totalPlanets} Worlds · ${stats.totalMoons} Moons)`
                  : `${primaryDocSystem.name} — Planetary Visualization & Review Notes`}
              </h2>
              <p className="text-[11px] text-slate-400">
                Complete guide for every star, planet & satellite · Includes personal review notes saved locally
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter planet or moon..."
                aria-label="Filter planets or moons in notes"
                className="w-40 sm:w-48 pl-7 pr-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#060a14] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <select
              aria-label="Select system notes"
              value={selectedSystemId}
              onChange={(e) => setSelectedSystemId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#060a14] text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-400/60"
            >
              <option value="all">All 5 Systems ({stats.totalPlanets} Worlds)</option>
              {STAR_SYSTEMS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.planets.length} planets)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                downloaded
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {downloaded ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span>{downloaded ? 'Saved .md' : 'Export Notes (.md)'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close review notes"
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto orrery-scroll p-5 space-y-8">
          {systemsToRender.map((docSystem) => {
            const resonances = detectSystemResonances(docSystem);
            const systemBodies = [docSystem.star, ...docSystem.planets].filter((body) => {
              if (!q) return true;
              const note = getBodyFieldNote(body);
              const myNote = userNotes[body.id] ?? '';
              const moonMatch = (body.moons ?? []).some((m) =>
                `${m.name} ${getMoonDetail(m, body.id).features}`.toLowerCase().includes(q)
              );
              return (
                moonMatch ||
                `${body.name} ${body.designation} ${body.spectralOrClass} ${body.summary} ${note.trueColorFeatures} ${note.falseAlbedoInterpretation} ${myNote}`
                  .toLowerCase()
                  .includes(q)
              );
            });

            if (systemBodies.length === 0) return null;

            const filteredPlanets = docSystem.planets.filter((p) =>
              systemBodies.some((b) => b.id === p.id)
            );

            return (
              <div key={docSystem.id} className="space-y-5 pb-6 border-b border-slate-800/70 last:border-b-0 last:pb-0">
                {selectedSystemId === 'all' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: docSystem.star.swatchColor }}
                      />
                      <h3 className="font-display text-base font-semibold text-white">
                        {docSystem.name}
                      </h3>
                      <span className="text-xs text-slate-400">
                        · {docSystem.constellation} · {docSystem.planets.length} worlds
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFocusBody(docSystem.id);
                        onClose();
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-cyan-300 cursor-pointer"
                    >
                      <Compass className="w-3 h-3" />
                      <span>Open System</span>
                    </button>
                  </div>
                )}

                {/* System Architecture Summary */}
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Host Star</div>
                    <div className="text-sm font-semibold text-white mt-0.5">{docSystem.star.name}</div>
                    <div className="font-mono-tabular text-[11px] text-amber-300 mt-1">
                      {docSystem.starTempK} K · {docSystem.starMassSolar.toFixed(4)} M☉
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {docSystem.star.radiusKm.toLocaleString('en-US')} km radius · {docSystem.star.spectralOrClass}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Habitable Zone</div>
                    <div className="font-mono-tabular text-sm font-semibold text-emerald-300 mt-0.5">
                      {docSystem.habitableZoneAU[0].toFixed(3)} – {docSystem.habitableZoneAU[1].toFixed(3)} AU
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {docSystem.planets.filter((p) => p.inHabitableZone).length} planet(s) within conservative HZ band
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Heliosphere Boundaries</div>
                    <div className="font-mono-tabular text-sm font-semibold text-sky-300 mt-0.5">
                      ~{docSystem.heliosphere.heliopauseAU} AU Heliopause
                    </div>
                    <div className="font-mono-tabular text-[11px] text-teal-300 mt-1">
                      ~{docSystem.heliosphere.terminationShockAU} AU Termination Shock
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Orbital Resonances</div>
                    <div className="font-mono-tabular text-sm font-semibold text-amber-300 mt-0.5">
                      {resonances.length > 0 ? `${resonances.length} Locked Pair${resonances.length > 1 ? 's' : ''}` : 'None ≤ 2%'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {resonances.length > 0
                        ? resonances
                            .slice(0, 3)
                            .map(
                              (r) =>
                                `${shortResonanceBodyName(r.innerBody.name)}:${shortResonanceBodyName(r.outerBody.name)} ${r.ratioLabel}`
                            )
                            .join(' · ')
                        : 'Single-planet or non-resonant spacing'}
                    </div>
                  </div>
                </section>

                {/* Fact Sheet Table */}
                {filteredPlanets.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        {docSystem.name} Planetary Fact Sheet
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Click any planet row to focus in 3D · Negative hours = retrograde spin
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-800/90 bg-[#060a14]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-900/50">
                            <th className="py-2 px-3 font-medium">Body</th>
                            <th className="py-2 px-2.5 font-medium">Semi-Major Axis</th>
                            <th className="py-2 px-2.5 font-medium">Orbital Period</th>
                            <th className="py-2 px-2.5 font-medium">Ecc. / Inc.</th>
                            <th className="py-2 px-2.5 font-medium">Axial Tilt</th>
                            <th className="py-2 px-2.5 font-medium">Rotation</th>
                            <th className="py-2 px-2.5 font-medium">Radius</th>
                            <th className="py-2 px-2.5 font-medium">Mass</th>
                            <th className="py-2 px-2.5 font-medium">Mean Temp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono-tabular text-[11px]">
                          {filteredPlanets.map((p) => {
                            const isRetro = p.rotationPeriodHours < 0;
                            const highTilt = p.axialTiltDeg > 45;
                            return (
                              <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                                <td className="py-2 px-3 font-sans">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onFocusBody(docSystem.id, p.id);
                                      onClose();
                                    }}
                                    className="flex items-center gap-2 text-slate-100 hover:text-cyan-300 font-medium cursor-pointer"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: p.swatchColor }}
                                    />
                                    <span>{p.name}</span>
                                  </button>
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {p.semiMajorAxisAU.toFixed(4)} AU
                                  <span className="text-slate-500 block text-[10px]">
                                    {formatDistanceMillionKm(p.semiMajorAxisAU)}
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-cyan-300 whitespace-nowrap">
                                  {p.orbitalPeriodDays.toLocaleString('en-US', { maximumFractionDigits: 2 })} d
                                  <span className="text-slate-500 block text-[10px]">
                                    {(p.orbitalPeriodDays / 365.256).toFixed(2)} yr
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                                  e={p.eccentricity.toFixed(4)} · {p.inclinationDeg.toFixed(2)}°
                                </td>
                                <td
                                  className={`py-2 px-2.5 whitespace-nowrap ${
                                    highTilt ? 'text-rose-300 font-semibold' : 'text-slate-300'
                                  }`}
                                >
                                  {p.axialTiltDeg.toFixed(2)}°
                                </td>
                                <td
                                  className={`py-2 px-2.5 whitespace-nowrap ${
                                    isRetro ? 'text-amber-300 font-semibold' : 'text-slate-300'
                                  }`}
                                >
                                  {p.rotationPeriodHours.toFixed(1)} h{isRetro ? ' (R)' : ''}
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {p.radiusKm.toLocaleString('en-US', { maximumFractionDigits: 0 })} km
                                </td>
                                <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                                  {p.massEarth >= 15 ? p.massEarth.toFixed(1) : p.massEarth.toFixed(3)} M⊕
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {formatTempC(p.meanTempK)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Visual, Geological & Personal Field Notes */}
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    {docSystem.name} Visual, Geological & Study Notes
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {systemBodies.map((body) => {
                      const note = getBodyFieldNote(body);
                      const myNote = userNotes[body.id] ?? '';
                      return (
                        <article
                          key={body.id}
                          className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: body.swatchColor }}
                              />
                              <h4 className="font-display text-sm font-semibold text-white truncate">
                                {body.name}
                              </h4>
                              <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                                {body.designation}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onFocusBody(docSystem.id, body.id);
                                onClose();
                              }}
                              className="flex items-center gap-1 px-2 py-1 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-cyan-300 cursor-pointer shrink-0"
                            >
                              <Compass className="w-3 h-3" />
                              <span>Focus</span>
                            </button>
                          </div>

                          <div className="text-xs text-slate-300 leading-relaxed space-y-1.5">
                            <p>
                              <span className="text-slate-100 font-medium">True Surface Color: </span>
                              {note.trueColorFeatures}
                            </p>
                            <p>
                              <span className="text-amber-300 font-medium">False Color Albedo: </span>
                              {note.falseAlbedoInterpretation}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              <span className="text-slate-300 font-medium">Atmosphere / Highlights: </span>
                              {note.atmosphereAndRings} · {note.scienceHighlights}
                            </p>
                          </div>

                          {/* Clickable Modeled Satellites on this planet */}
                          {body.moons && body.moons.length > 0 && (
                            <div className="pt-2 border-t border-slate-800/70 space-y-1.5">
                              <div className="text-[10px] uppercase tracking-wider text-sky-300 font-medium">
                                Modeled Satellites ({body.moons.length})
                              </div>
                              <div className="space-y-1">
                                {body.moons.map((m) => {
                                  const md = getMoonDetail(m, body.id);
                                  return (
                                    <div
                                      key={m.id}
                                      className="rounded border border-slate-800/80 bg-[#0a0f1c]/70 px-2.5 py-1.5 text-[11px] space-y-0.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-slate-100 flex items-center gap-1.5">
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{ backgroundColor: m.color }}
                                          />
                                          {md.name}
                                          <span className="font-mono-tabular text-[10px] text-slate-400 font-normal">
                                            ({md.radiusKm} km · {Math.abs(m.orbitalPeriodDays).toFixed(2)} d)
                                          </span>
                                        </span>
                                        {onFocusMoon && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onFocusMoon(docSystem.id, body.id, m.id);
                                              onClose();
                                            }}
                                            className="text-[10px] text-sky-300 hover:text-sky-200 underline underline-offset-2 cursor-pointer"
                                          >
                                            Inspect {m.name}
                                          </button>
                                        )}
                                      </div>
                                      <p className="text-slate-400 leading-snug">{md.features}</p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Personal Study Note */}
                          <div className="pt-2 border-t border-slate-800/70">
                            <input
                              type="text"
                              value={myNote}
                              onChange={(e) => handleUpdateNote(body.id, e.target.value)}
                              placeholder={`Add your personal note for ${body.name}...`}
                              aria-label={`Personal note for ${body.name}`}
                              className="w-full rounded border border-slate-800 bg-[#0a0f1c] px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                            />
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
