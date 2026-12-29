/**
 * Test helper: which parts of a mesh are drawn as long thin lines? Splits the mesh into its
 * connected pieces (one mesh can hold many parts) and returns every piece that is over 1 m long
 * and under 6 cm thick.
 */
import * as THREE from 'three';

export function lineLikePieces(
  mesh: THREE.Mesh,
  metersPerUnit: number
): { length: number; width: number }[] {
  const position = mesh.geometry.getAttribute('position');
  const points: THREE.Vector3[] = [];
  const parent: number[] = [];
  const firstAt = new Map<string, number>();
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    parent.push(i);
    const key = p.toArray().map((v) => v.toFixed(3)).join(',');
    if (firstAt.has(key)) parent[i] = find(firstAt.get(key)!);
    else firstAt.set(key, i);
    points.push(p.applyMatrix4(mesh.matrixWorld).multiplyScalar(metersPerUnit));
  }
  const index = mesh.geometry.getIndex();
  const total = index ? index.count : position.count;
  const vertex = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i + 2 < total; i += 3) {
    parent[find(vertex(i + 1))] = find(vertex(i));
    parent[find(vertex(i + 2))] = find(vertex(i));
  }

  const pieces = new Map<number, THREE.Vector3[]>();
  points.forEach((p, i) => {
    const root = find(i);
    if (!pieces.has(root)) pieces.set(root, []);
    pieces.get(root)!.push(p);
  });

  const found: { length: number; width: number }[] = [];
  const closest = new THREE.Vector3();
  for (const piece of pieces.values()) {
    const farthest = (from: THREE.Vector3) =>
      piece.reduce((best, p) => (p.distanceToSquared(from) > best.distanceToSquared(from) ? p : best));
    const a = farthest(piece[0]);
    const b = farthest(a);
    const length = a.distanceTo(b);
    if (length < 1) continue;
    const axis = new THREE.Line3(a, b);
    let radius = 0;
    for (const p of piece) {
      axis.closestPointToPoint(p, false, closest);
      radius = Math.max(radius, closest.distanceTo(p));
    }
    if (radius * 2 < 0.06) found.push({ length, width: radius * 2 });
  }
  return found;
}
