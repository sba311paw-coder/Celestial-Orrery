/**
 * Test helper: decodes a self-hosted spacecraft GLB (real Draco vertices, real node names,
 * real material values) into a three.js scene, without a browser. Node names are cleaned the
 * same way GLTFLoader cleans them, so name matching behaves as it does in the app.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as THREE from 'three';

type Draco = any;
let dracoPromise: Promise<Draco> | null = null;

function loadDraco(): Promise<Draco> {
  if (!dracoPromise) {
    const dir = resolve(process.cwd(), 'public/nasa/draco');
    const source = readFileSync(resolve(dir, 'draco_wasm_wrapper.js'), 'utf8');
    const factory = new Function(
      'require', '__dirname', source + '\nreturn DracoDecoderModule;'
    )(createRequire(import.meta.url), dir);
    const wasmBinary = readFileSync(resolve(dir, 'draco_decoder.wasm'));
    dracoPromise = new Promise((done) => {
      factory({ wasmBinary, onModuleLoaded: (module: Draco) => done({ module }) });
    });
  }
  return dracoPromise;
}

function decodePrimitive(draco: Draco, bytes: Uint8Array, positionId: number): THREE.BufferGeometry {
  const { module } = draco;
  const decoder = new module.Decoder();
  const mesh = new module.Mesh();
  const status = decoder.DecodeArrayToMesh(bytes, bytes.byteLength, mesh);
  if (!status.ok()) throw new Error('Draco decode failed: ' + status.error_msg());

  const attribute = decoder.GetAttributeByUniqueId(mesh, positionId);
  const count = mesh.num_points() * 3;
  const pointer = module._malloc(count * 4);
  decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, module.DT_FLOAT32, count * 4, pointer);
  const positions = new Float32Array(module.HEAPF32.buffer, pointer, count).slice();
  module._free(pointer);

  const indexCount = mesh.num_faces() * 3;
  const indexPointer = module._malloc(indexCount * 4);
  decoder.GetTrianglesUInt32Array(mesh, indexCount * 4, indexPointer);
  const indices = new Uint32Array(module.HEAPF32.buffer, indexPointer, indexCount).slice();
  module._free(indexPointer);
  module.destroy(mesh);
  module.destroy(decoder);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

export async function loadGlbScene(publicPath: string): Promise<THREE.Group> {
  const draco = await loadDraco();
  const file = readFileSync(resolve(process.cwd(), 'public' + publicPath));
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
  const bin = file.subarray(20 + jsonLength + 8);

  const materials: THREE.Material[] = (json.materials ?? []).map((def: any) => {
    const pbr = def.pbrMetallicRoughness ?? {};
    const material = new THREE.MeshStandardMaterial({
      metalness: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
    });
    material.name = def.name ?? '';
    const [r, g, b] = pbr.baseColorFactor ?? [1, 1, 1];
    material.color.setRGB(r, g, b);
    return material;
  });

  const buildNode = (index: number): THREE.Object3D => {
    const def = json.nodes[index];
    let node: THREE.Object3D = new THREE.Group();
    if (def.mesh !== undefined) {
      const meshes = json.meshes[def.mesh].primitives.map((primitive: any) => {
        const extension = primitive.extensions.KHR_draco_mesh_compression;
        const view = json.bufferViews[extension.bufferView];
        const start = view.byteOffset ?? 0;
        const bytes = new Uint8Array(bin.subarray(start, start + view.byteLength));
        const geometry = decodePrimitive(draco, bytes, extension.attributes.POSITION);
        return new THREE.Mesh(geometry, materials[primitive.material] ?? new THREE.MeshStandardMaterial());
      });
      if (meshes.length === 1) node = meshes[0];
      else node.add(...meshes);
    }
    if (def.name) {
      node.name = THREE.PropertyBinding.sanitizeNodeName(def.name);
      node.userData.name = def.name;
    }
    if (def.matrix) node.applyMatrix4(new THREE.Matrix4().fromArray(def.matrix));
    if (def.translation) node.position.fromArray(def.translation);
    if (def.rotation) node.quaternion.fromArray(def.rotation);
    if (def.scale) node.scale.fromArray(def.scale);
    for (const child of def.children ?? []) node.add(buildNode(child));
    return node;
  };

  const scene = new THREE.Group();
  for (const root of json.scenes[json.scene ?? 0].nodes) scene.add(buildNode(root));
  scene.updateMatrixWorld(true);
  return scene;
}
