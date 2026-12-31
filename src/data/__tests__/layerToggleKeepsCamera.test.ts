import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Tester report: turning a layer on or off threw the view away. The viewport needs WebGL to mount, so
 * this runs the real bodies of its effects that depend on a toggle against a stand-in camera flight.
 */
const source = fs.readFileSync(path.join(__dirname, '../../components/OrreryViewport.tsx'), 'utf8');
const effects = [
  ...source.matchAll(/^  useEffect\(\(\) => \{\n((?:(?!useEffect\()[\s\S])*?)^  \}, \[([^\]]*)\]\);/gm),
].map(([, body, deps]) => ({ body, deps: deps.split(',').map((d) => d.trim()) }));

/** Flips one setting while Saturn is focused and returns what the effects did. */
function toggle(key: string, on: boolean, focusedBodyId: string | null = 'saturn', only = '') {
  const cameraFlightRef = { current: { pendingInit: false, useCustomGoal: false, flightKind: 'none' } };
  const goal = { set: () => {} };
  Object.defineProperties(cameraFlightRef.current, {
    customGoalTarget: { value: goal },
    customGoalPos: { value: goal },
  });
  const onSelectBody = vi.fn();
  const Name = key[0].toUpperCase() + key.slice(1);
  const scope = {
    cameraFlightRef,
    propsRef: { current: { interiorJourneyStep: null, onSelectBody } },
    focusedBodyId,
    system: { star: { id: 'sun' }, defaultCameraPos: [0, 10, 20] },
    galaxyView: false,
    [key]: on,
    [`prev${Name}Ref`]: { current: !on },
  };
  for (const effect of effects.filter((e) => e.deps.includes(key) && e.body.includes(only))) {
    new Function('scope', `with (scope) {\n${effect.body}\n}`)(scope);
  }
  return { flight: cameraFlightRef.current, onSelectBody };
}

describe('layer toggles leave the camera where it is', () => {
  it('can see an effect that does move the camera (Star Cluster, a real view switch)', () => {
    expect(toggle('starClusterView', true, null, 'prevStarClusterViewRef').flight.pendingInit).toBe(true);
  });

  for (const key of [
    'showHillSphere',
    'showHeliopause',
    'showVelocityVectors',
    'showTidalForces',
    'showPlanetInterior',
  ]) {
    it.each([true, false])(`${key} set to %s does not restart the camera flight`, (on) => {
      // Heliopause only ever moved the camera with nothing focused.
      for (const focus of ['saturn', null]) {
        const { flight, onSelectBody } = toggle(key, on, focus);
        expect(flight).toEqual({ pendingInit: false, useCustomGoal: false, flightKind: 'none' });
        expect(onSelectBody).not.toHaveBeenCalled();
      }
    });
  }
});
