import * as THREE from 'three';
import { loadCoatMaps } from './RaceMaterials';
import modelUrl from '../assets/thoroughbred.bin?url';

/**
 * Compact binary with the sculpted thoroughbred + jockey (3 LODs), tack, hair cards,
 * a 46-bone skeleton and a 15-key gallop cycle. Produced by tools/models/*.py.
 */
export interface GaitData {
  ch: Record<string, number[]>;
  x: number[];
  y: number[];
  clear: number[];
}

export interface BoneDef {
  n: string;
  p: number;
  h: [number, number, number];
}

interface MeshDef {
  n: number;
  i: number;
  pos: number;
  nor: number;
  ji: number;
  jw: number;
  col: number;
  idx: number;
  uv?: number;
  /** Expressions of the rider's face: offsets for the first `n` vertices, `k` blocks of them. */
  face?: { n: number; k: number; scale: number; at: number };
}

export interface RaceModelData {
  bones: BoneDef[];
  gait: GaitData;
  geometries: Record<string, THREE.BufferGeometry>;
}

let cached: RaceModelData | null = null;
let pending: Promise<RaceModelData | null> | null = null;

function parse(buffer: ArrayBuffer): RaceModelData {
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== 'HRS1') throw new Error('Geçersiz at modeli dosyası');
  const headerLength = new DataView(buffer).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headerLength))) as {
    scale: number;
    bones: BoneDef[];
    gait: GaitData;
    meshes: Record<string, MeshDef>;
  };
  const base = 8 + headerLength;
  const geometries: Record<string, THREE.BufferGeometry> = {};
  // Everything is animated by bones, so one generous sphere is used for culling
  const sphere = new THREE.Sphere(new THREE.Vector3(0.3, 1.2, 0), 2.6);

  for (const [name, m] of Object.entries(header.meshes)) {
    const geo = new THREE.BufferGeometry();
    const q = new Int16Array(buffer, base + m.pos, m.n * 3);
    const pos = new Float32Array(m.n * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] * header.scale;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buffer, base + m.nor, m.n * 4), 4, true));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buffer, base + m.ji, m.n * 4), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buffer, base + m.jw, m.n * 4), 4, true));
    geo.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(buffer, base + m.col, m.n * 4), 4));
    if (m.uv !== undefined) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buffer, base + m.uv, m.n * 2), 2, true));
    }
    if (m.face) {
      const { n, k, scale, at } = m.face;
      const raw = new Int8Array(buffer, base + at, n * k * 3);
      for (let e = 0; e < k; e++) {
        const off = new Float32Array(m.n * 3);
        for (let i = 0; i < n * 3; i++) off[i] = (raw[e * n * 3 + i] / 127) * scale;
        geo.setAttribute(`face${e}`, new THREE.BufferAttribute(off, 3));
      }
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, base + m.idx, m.i), 1));
    geo.boundingSphere = sphere;
    geometries[name] = geo;
  }
  return { bones: header.bones, gait: header.gait, geometries };
}

export function getRaceModelsSync(): RaceModelData | null {
  return cached;
}

export function loadRaceModels(): Promise<RaceModelData | null> {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  if (typeof window === 'undefined') return Promise.resolve(null);
  pending = fetch(modelUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then(async (b) => {
      await loadCoatMaps();
      cached = parse(b);
      return cached;
    })
    .catch((err) => {
      console.error('At modeli yüklenemedi', err);
      pending = null; // allow a retry on the next race
      return null;
    });
  return pending;
}
