import * as THREE from 'three';
import type {
  CharacterId,
  EnemyEntity,
  EnemyTypeId,
  RenderState,
} from '../game/types';
import {
  type ActionLightAllocator,
  toWorldX,
  toWorldZ,
} from './constants3d';

type ZombieArchetype = Exclude<EnemyTypeId, 'butcher_boss' | 'patient_zero'>;

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: number;
}

interface SurvivorRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weapon: THREE.Group;
  spinPart?: THREE.Object3D;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  baseAccentEmissive: number;
  baseAccentIntensity: number;
}

interface BossRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  halo: THREE.Object3D;
  auraRing: THREE.Mesh;
  coreMesh?: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  auraMat: THREE.MeshBasicMaterial;
  baseAccentEmissive: number;
  baseAccentIntensity: number;
}

interface ChestPoolItem {
  root: THREE.Group;
  chestBody: THREE.Group;
  beam: THREE.Mesh;
  ring: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  seamMat: THREE.MeshStandardMaterial;
}

const ZOMBIE_TYPES: ZombieArchetype[] = [
  'walker',
  'runner',
  'brute',
  'spitter',
  'bloater',
  'hound',
  'stalker',
  'necro',
];

const ZOMBIE_CAPACITY = 160;
const BUTCHER_POOL_SIZE = 3;
const PATIENT_ZERO_POOL_SIZE = 2;
const CHEST_POOL_SIZE = 8;

const PICKUP_CAPS = {
  xp_small: 220,
  xp_medium: 140,
  xp_large: 80,
  xp_mega: 32,
  scrap: 120,
  medkit: 24,
  magnet_vac: 16,
  emp_bomb: 16,
  cryo_grenade: 16,
} as const;

const BARREL_CAPACITY = 64;
const CRATE_CAPACITY = 64;

/**
 * Merges an array of positioned geometries with flat RGB vertex colors into a single
 * non-indexed BufferGeometry containing position, normal, and color attributes.
 * Disposes every source geometry after copying.
 */
function mergeColoredGeometries(parts: ColoredPart[]): THREE.BufferGeometry {
  const normalized: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }> = [];
  let totalVertices = 0;

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position');
    if (pos) {
      totalVertices += pos.count;
      normalized.push({ geo: g, color: new THREE.Color(part.color) });
    }
    if (g !== part.geo) {
      part.geo.dispose();
    }
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const colors = new Float32Array(totalVertices * 3);

  let offset = 0;
  for (const { geo, color } of normalized) {
    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const idx = (offset + i) * 3;
      positions[idx] = posAttr.getX(i);
      positions[idx + 1] = posAttr.getY(i);
      positions[idx + 2] = posAttr.getZ(i);
      normals[idx] = normAttr.getX(i);
      normals[idx + 1] = normAttr.getY(i);
      normals[idx + 2] = normAttr.getZ(i);
      colors[idx] = color.r;
      colors[idx + 1] = color.g;
      colors[idx + 2] = color.b;
    }
    offset += count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  rx = 0,
  ry = 0,
  rz = 0
): ColoredPart {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return { geo, color };
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  color: number,
  rx = 0,
  ry = 0,
  rz = 0
): ColoredPart {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return { geo, color };
}

function ico(
  radius: number,
  detail: number,
  x: number,
  y: number,
  z: number,
  color: number,
  sx = 1,
  sy = 1,
  sz = 1
): ColoredPart {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  geo.translate(x, y, z);
  return { geo, color };
}

function cone(
  radius: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  color: number,
  rx = 0,
  ry = 0,
  rz = 0
): ColoredPart {
  const geo = new THREE.ConeGeometry(radius, h, seg);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return { geo, color };
}

function createInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  capacity: number,
  castShadow: boolean,
  receiveShadow: boolean
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const colorArr = new Float32Array(capacity * 3);
  colorArr.fill(1);
  const colorAttr = new THREE.InstancedBufferAttribute(colorArr, 3);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = colorAttr;

  return mesh;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function makeMesh(parts: ColoredPart[], mat: THREE.Material): THREE.Mesh {
  const geo = mergeColoredGeometries(parts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// =====================================================================
// SURVIVOR RIG BUILDERS (~1.4m tall, facing +Z, feet at y = 0)
// =====================================================================

function buildSurvivorRig(id: CharacterId): SurvivorRig {
  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.14,
  });

  let accentColor = 0xdbeafe;
  let accentEmissive = 0x000000;
  let accentIntensity = 0;
  let accentRoughness = 0.25;
  let accentMetalness = 0.7;

  if (id === 'marcus') {
    accentColor = 0x22d3ee;
    accentEmissive = 0x06b6d4;
    accentIntensity = 1.6;
    accentRoughness = 0.15;
    accentMetalness = 0.2;
  } else if (id === 'lin') {
    accentColor = 0x4ade80;
    accentEmissive = 0x22c55e;
    accentIntensity = 1.8;
    accentRoughness = 0.2;
    accentMetalness = 0.15;
  } else if (id === 'rico') {
    accentColor = 0xfbbf24;
    accentEmissive = 0xd97706;
    accentIntensity = 0.9;
    accentRoughness = 0.22;
    accentMetalness = 0.55;
  } else if (id === 'viktor') {
    accentColor = 0x60a5fa;
    accentEmissive = 0x2563eb;
    accentIntensity = 1.65;
    accentRoughness = 0.18;
    accentMetalness = 0.35;
  } else if (id === 'kira') {
    accentColor = 0x22d3ee;
    accentEmissive = 0x06b6d4;
    accentIntensity = 2.4;
    accentRoughness = 0.12;
    accentMetalness = 0.25;
  }

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentEmissive,
    emissiveIntensity: accentIntensity,
    roughness: accentRoughness,
    metalness: accentMetalness,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.set(0, 0.54, 0);
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.5, 0);
  body.add(head);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(0.115, 0.52, 0);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(-0.115, 0.52, 0);
  root.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(0.265, 0.42, 0);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.265, 0.42, 0);
  body.add(rightArm);

  const weapon = new THREE.Group();
  weapon.position.set(0, -0.34, 0.12);
  rightArm.add(weapon);

  let spinPart: THREE.Object3D | undefined;

  const skin = 0xe8be9e;
  const darkBoot = 0x1c1917;

  if (id === 'elena') {
    // Dark tactical jacket, jeans, red bandana, steel machete
    body.add(
      makeMesh(
        [
          box(0.42, 0.48, 0.24, 0, 0.24, 0, 0x1f2937), // jacket torso
          box(0.44, 0.08, 0.26, 0, 0.03, 0, 0x3b2f2f), // utility belt
          box(0.09, 0.07, 0.06, -0.1, 0.04, 0.14, 0x57534e), // pouch
          box(0.09, 0.07, 0.06, 0.1, 0.04, 0.14, 0x57534e), // pouch
          box(0.14, 0.22, 0.26, -0.09, 0.28, 0.01, 0x334155), // jacket lapel
          box(0.14, 0.22, 0.26, 0.09, 0.28, 0.01, 0x334155), // jacket lapel
          box(0.24, 0.28, 0.1, 0, 0.25, -0.16, 0x3f3f46), // compact sling pack
          box(0.28, 0.09, 0.27, 0, 0.46, 0.02, 0xdc2626), // red collar scarf
        ],
        bodyMat
      )
    );

    head.add(
      makeMesh(
        [
          box(0.31, 0.31, 0.29, 0, 0.16, 0, skin),
          box(0.33, 0.12, 0.31, 0, 0.28, -0.01, 0x1c1917), // dark hair top
          box(0.16, 0.2, 0.14, 0, 0.14, -0.18, 0x1c1917), // ponytail
          box(0.34, 0.08, 0.32, 0, 0.24, 0.005, 0xdc2626), // bright red bandana
          box(0.07, 0.04, 0.2, 0.06, 0.21, -0.22, 0xef4444, 0.45, 0.2, 0), // bandana tail
          box(0.06, 0.04, 0.17, -0.05, 0.19, -0.21, 0xb91c1c, 0.55, -0.22, 0), // bandana tail
          box(0.05, 0.045, 0.02, 0.075, 0.16, 0.146, 0x0f172a), // left eye
          box(0.05, 0.045, 0.02, -0.075, 0.16, 0.146, 0x0f172a), // right eye
        ],
        bodyMat
      )
    );

    leftLeg.add(
      makeMesh(
        [
          box(0.16, 0.36, 0.18, 0, -0.18, 0, 0x2563eb), // jeans
          box(0.17, 0.16, 0.24, 0, -0.44, 0.03, darkBoot), // boot
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.16, 0.36, 0.18, 0, -0.18, 0, 0x2563eb),
          box(0.17, 0.16, 0.24, 0, -0.44, 0.03, darkBoot),
        ],
        bodyMat
      )
    );

    leftArm.add(
      makeMesh(
        [
          box(0.13, 0.32, 0.14, 0, -0.16, 0, 0x1f2937),
          box(0.11, 0.1, 0.11, 0, -0.35, 0.01, skin),
        ],
        bodyMat
      )
    );
    rightArm.add(
      makeMesh(
        [
          box(0.13, 0.32, 0.14, 0, -0.16, 0, 0x1f2937),
          box(0.11, 0.1, 0.11, 0, -0.35, 0.01, skin),
        ],
        bodyMat
      )
    );

    // Steel machete pointing forward
    weapon.add(
      makeMesh(
        [
          box(0.055, 0.07, 0.18, 0, 0, -0.02, 0x451a03), // handle
          box(0.09, 0.12, 0.04, 0, 0.01, 0.08, 0x475569), // guard
        ],
        bodyMat
      )
    );
    const blade = new THREE.Mesh(
      mergeColoredGeometries([
        box(0.026, 0.095, 0.52, 0, 0.02, 0.35, 0xe2e8f0),
        box(0.028, 0.12, 0.18, 0, 0.03, 0.55, 0xf8fafc),
        cone(0.06, 0.14, 4, 0, 0.035, 0.69, 0xf8fafc, Math.PI / 2, Math.PI / 4, 0),
      ]),
      accentMat
    );
    blade.castShadow = true;
    weapon.add(blade);
  } else if (id === 'marcus') {
    // Olive SWAT armor vest, tactical helmet + cyan visor, black 9mm pistol
    body.add(
      makeMesh(
        [
          box(0.46, 0.49, 0.28, 0, 0.245, 0, 0x364226), // olive vest base
          box(0.48, 0.34, 0.31, 0, 0.27, 0.01, 0x4d5d38), // armor plate carrier
          box(0.14, 0.12, 0.08, -0.14, 0.21, 0.17, 0x1e293b), // mag pouch
          box(0.14, 0.12, 0.08, 0.14, 0.21, 0.17, 0x1e293b), // mag pouch
          box(0.16, 0.14, 0.24, 0.24, 0.42, 0, 0x2c3531), // left pauldron
          box(0.16, 0.14, 0.24, -0.24, 0.42, 0, 0x2c3531), // right pauldron
          box(0.28, 0.32, 0.12, 0, 0.27, -0.18, 0x1f2937), // SWAT pack
          box(0.46, 0.09, 0.29, 0, 0.03, 0, 0x1e2937), // tactical belt
        ],
        bodyMat
      )
    );

    head.add(
      makeMesh(
        [
          box(0.32, 0.29, 0.3, 0, 0.15, 0, 0x27272a), // balaclava head
          box(0.37, 0.2, 0.36, 0, 0.26, -0.01, 0x2f3b32), // tactical helmet
          box(0.39, 0.06, 0.38, 0, 0.19, 0.01, 0x1e2937), // helmet rim
          box(0.08, 0.08, 0.08, 0.2, 0.19, 0, 0x1f2937), // comms ear cup
          box(0.08, 0.08, 0.08, -0.2, 0.19, 0, 0x1f2937), // comms ear cup
        ],
        bodyMat
      )
    );
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.095, 0.07),
      accentMat
    );
    visor.position.set(0, 0.16, 0.145);
    head.add(visor);

    leftLeg.add(
      makeMesh(
        [
          box(0.18, 0.36, 0.2, 0, -0.18, 0, 0x2c3531),
          box(0.19, 0.1, 0.07, 0, -0.21, 0.1, 0x111827), // knee pad
          box(0.19, 0.16, 0.25, 0, -0.44, 0.03, darkBoot),
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.18, 0.36, 0.2, 0, -0.18, 0, 0x2c3531),
          box(0.19, 0.1, 0.07, 0, -0.21, 0.1, 0x111827),
          box(0.19, 0.16, 0.25, 0, -0.44, 0.03, darkBoot),
        ],
        bodyMat
      )
    );

    leftArm.add(
      makeMesh(
        [
          box(0.145, 0.32, 0.155, 0, -0.16, 0, 0x364226),
          box(0.125, 0.11, 0.13, 0, -0.35, 0.01, 0x18181b), // tactical glove
        ],
        bodyMat
      )
    );
    rightArm.add(
      makeMesh(
        [
          box(0.145, 0.32, 0.155, 0, -0.16, 0, 0x364226),
          box(0.125, 0.11, 0.13, 0, -0.35, 0.01, 0x18181b),
        ],
        bodyMat
      )
    );

    // Black 9mm pistol + cyan sight dot
    weapon.add(
      makeMesh(
        [
          box(0.06, 0.14, 0.08, 0, -0.02, 0.02, 0x0f172a, 0.2, 0, 0), // grip
          box(0.065, 0.085, 0.28, 0, 0.055, 0.12, 0x1e293b), // slide
          cyl(0.022, 0.022, 0.12, 8, 0, 0.055, 0.3, 0x0f172a, Math.PI / 2, 0, 0), // barrel
        ],
        bodyMat
      )
    );
    const sight = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.028, 0.05),
      accentMat
    );
    sight.position.set(0, 0.02, 0.21);
    weapon.add(sight);
  } else if (id === 'lin') {
    // Crisp white lab coat, surgical mask, glowing bio-green canister on back
    body.add(
      makeMesh(
        [
          box(0.42, 0.5, 0.24, 0, 0.25, 0, 0xf1f5f9), // lab coat torso
          box(0.44, 0.22, 0.26, 0, 0.02, -0.01, 0xe2e8f0), // lab coat skirt flare
          box(0.12, 0.34, 0.05, 0, 0.29, 0.115, 0x0f766e), // teal scrubs shirt
          box(0.32, 0.06, 0.26, 0, 0.48, 0.01, 0xf8fafc), // collar
          box(0.08, 0.09, 0.04, 0.12, 0.34, 0.13, 0x38bdf8), // ID badge
          box(0.24, 0.32, 0.14, 0, 0.25, -0.17, 0x334155), // canister harness
          cyl(0.095, 0.095, 0.06, 10, 0, 0.42, -0.22, 0x1e293b), // canister top cap
          cyl(0.095, 0.095, 0.06, 10, 0, 0.09, -0.22, 0x1e293b), // canister bottom cap
        ],
        bodyMat
      )
    );
    const canister = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.29, 12),
      accentMat
    );
    canister.position.set(0, 0.255, -0.22);
    canister.castShadow = true;
    body.add(canister);

    head.add(
      makeMesh(
        [
          box(0.3, 0.3, 0.28, 0, 0.15, 0, skin),
          box(0.32, 0.13, 0.3, 0, 0.27, -0.01, 0x0f172a), // dark hair
          box(0.33, 0.16, 0.12, 0, 0.17, -0.11, 0x0f172a), // back bob hair
          box(0.29, 0.11, 0.08, 0, 0.09, 0.125, 0xbae6fd), // surgical mask
          box(0.05, 0.04, 0.02, 0.075, 0.18, 0.141, 0x0f172a), // left eye
          box(0.05, 0.04, 0.02, -0.075, 0.18, 0.141, 0x0f172a), // right eye
          box(0.25, 0.06, 0.04, 0, 0.19, 0.145, 0x94a3b8), // glasses frame
        ],
        bodyMat
      )
    );

    leftLeg.add(
      makeMesh(
        [
          box(0.155, 0.36, 0.175, 0, -0.18, 0, 0x0f766e),
          box(0.165, 0.15, 0.23, 0, -0.44, 0.03, 0xf8fafc), // white clinical sneakers
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.155, 0.36, 0.175, 0, -0.18, 0, 0x0f766e),
          box(0.165, 0.15, 0.23, 0, -0.44, 0.03, 0xf8fafc),
        ],
        bodyMat
      )
    );

    leftArm.add(
      makeMesh(
        [
          box(0.13, 0.32, 0.14, 0, -0.16, 0, 0xf1f5f9),
          box(0.11, 0.1, 0.11, 0, -0.35, 0.01, 0x38bdf8), // nitrile glove
        ],
        bodyMat
      )
    );
    rightArm.add(
      makeMesh(
        [
          box(0.13, 0.32, 0.14, 0, -0.16, 0, 0xf1f5f9),
          box(0.11, 0.1, 0.11, 0, -0.35, 0.01, 0x38bdf8),
        ],
        bodyMat
      )
    );

    // Bio-sprayer nozzle with glowing vial
    weapon.add(
      makeMesh(
        [
          box(0.08, 0.11, 0.22, 0, 0.02, 0.08, 0x475569),
          cyl(0.035, 0.025, 0.14, 8, 0, 0.02, 0.24, 0x1e293b, Math.PI / 2, 0, 0),
        ],
        bodyMat
      )
    );
    const vial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10),
      accentMat
    );
    vial.position.set(0, 0.11, 0.08);
    weapon.add(vial);
  } else if (id === 'rico') {
    // Rico: high-vis orange/navy mechanic jumpsuit, amber goggles, spinning mini-saw
    body.add(
      makeMesh(
        [
          box(0.45, 0.48, 0.27, 0, 0.24, 0, 0xf97316), // hi-vis orange torso
          box(0.46, 0.22, 0.28, 0, 0.1, 0, 0x1e3a5f), // navy overalls lower
          box(0.1, 0.4, 0.04, -0.12, 0.29, 0.135, 0x1e3a5f), // navy strap
          box(0.1, 0.4, 0.04, 0.12, 0.29, 0.135, 0x1e3a5f), // navy strap
          box(0.47, 0.055, 0.29, 0, 0.31, 0, 0xfef08a), // reflective stripe
          box(0.46, 0.08, 0.29, 0, 0.03, 0, 0x451a03), // leather tool belt
          box(0.28, 0.28, 0.13, 0, 0.24, -0.17, 0x334155), // battery pack
        ],
        bodyMat
      )
    );

    head.add(
      makeMesh(
        [
          box(0.32, 0.3, 0.3, 0, 0.15, 0, 0xd9a17b),
          box(0.35, 0.13, 0.33, 0, 0.27, -0.01, 0x1e3a5f), // mechanic cap
          box(0.32, 0.045, 0.14, 0, 0.22, 0.18, 0x1e3a5f), // cap visor
          box(0.34, 0.06, 0.31, 0, 0.19, 0, 0x1c1917), // goggle strap
          box(0.05, 0.04, 0.02, 0.075, 0.13, 0.152, 0x0f172a), // eyes
          box(0.05, 0.04, 0.02, -0.075, 0.13, 0.152, 0x0f172a),
          box(0.18, 0.05, 0.06, 0, 0.06, 0.145, 0x3b2f2f), // goatee/stubble
        ],
        bodyMat
      )
    );
    const goggles = new THREE.Mesh(
      mergeColoredGeometries([
        cyl(0.065, 0.065, 0.06, 10, 0.085, 0.2, 0.155, 0xfbbf24, Math.PI / 2, 0, 0),
        cyl(0.065, 0.065, 0.06, 10, -0.085, 0.2, 0.155, 0xfbbf24, Math.PI / 2, 0, 0),
      ]),
      accentMat
    );
    head.add(goggles);

    leftLeg.add(
      makeMesh(
        [
          box(0.175, 0.36, 0.19, 0, -0.18, 0, 0x1e3a5f),
          box(0.185, 0.16, 0.25, 0, -0.44, 0.03, 0x78350f), // heavy work boot
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.175, 0.36, 0.19, 0, -0.18, 0, 0x1e3a5f),
          box(0.185, 0.16, 0.25, 0, -0.44, 0.03, 0x78350f),
        ],
        bodyMat
      )
    );

    leftArm.add(
      makeMesh(
        [
          box(0.14, 0.32, 0.15, 0, -0.16, 0, 0xf97316),
          box(0.125, 0.11, 0.125, 0, -0.35, 0.01, 0x78350f), // work glove
        ],
        bodyMat
      )
    );
    rightArm.add(
      makeMesh(
        [
          box(0.14, 0.32, 0.15, 0, -0.16, 0, 0xf97316),
          box(0.125, 0.11, 0.125, 0, -0.35, 0.01, 0x78350f),
        ],
        bodyMat
      )
    );

    // Spinning mini-saw tool
    weapon.add(
      makeMesh(
        [
          box(0.1, 0.12, 0.22, 0, 0.02, 0.08, 0xf97316), // motor housing
          box(0.05, 0.08, 0.14, 0, -0.02, 0.02, 0x1e293b), // handle
          box(0.12, 0.08, 0.14, 0, 0.06, 0.22, 0x334155), // saw guard
        ],
        bodyMat
      )
    );
    const sawParts: ColoredPart[] = [
      cyl(0.19, 0.19, 0.025, 12, 0, 0, 0, 0xe2e8f0, 0, 0, Math.PI / 2),
      cyl(0.055, 0.055, 0.04, 8, 0, 0, 0, 0xf59e0b, 0, 0, Math.PI / 2),
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      sawParts.push(
        box(0.024, 0.055, 0.055, 0, Math.sin(a) * 0.19, Math.cos(a) * 0.19, 0xf8fafc, a + 0.5, 0, 0)
      );
    }
    const sawDisc = makeMesh(sawParts, bodyMat);
    sawDisc.position.set(0, 0.02, 0.3);
    weapon.add(sawDisc);
    spinPart = sawDisc;
  } else if (id === 'viktor') {
    // Cpt. Viktor "Tanque" Koval: bulky dark-navy riot armor, tactical shield on back, heavy riot shotgun
    const navy = 0x172554;
    const armor = 0x1e293b;
    const slate = 0x334155;
    const steel = 0x64748b;
    const blueStripe = 0x2563eb;

    body.add(
      makeMesh(
        [
          // Bulky armored torso + chest rig
          box(0.54, 0.52, 0.34, 0, 0.26, 0, navy),
          box(0.56, 0.38, 0.37, 0, 0.28, 0.01, armor),
          box(0.38, 0.08, 0.06, 0, 0.37, 0.2, blueStripe), // riot chest bar
          box(0.16, 0.14, 0.08, -0.16, 0.18, 0.2, slate), // shell pouch
          box(0.16, 0.14, 0.08, 0.16, 0.18, 0.2, slate), // shell pouch
          // Heavy curved pauldrons
          box(0.22, 0.2, 0.32, 0.32, 0.44, 0, armor, 0, 0, -0.16),
          box(0.22, 0.2, 0.32, -0.32, 0.44, 0, armor, 0, 0, 0.16),
          box(0.54, 0.1, 0.36, 0, 0.04, 0, 0x0f172a), // heavy belt
          // Tactical ballistic shield strapped diagonally across back
          box(0.56, 0.82, 0.065, 0, 0.28, -0.26, armor, 0.06, 0, 0.12),
          box(0.6, 0.07, 0.08, 0.04, 0.67, -0.24, steel, 0.06, 0, 0.12), // top rim
          box(0.6, 0.07, 0.08, -0.04, -0.11, -0.28, steel, 0.06, 0, 0.12), // bottom rim
          box(0.46, 0.1, 0.08, 0, 0.38, -0.295, blueStripe, 0.06, 0, 0.12), // blue tactical stripe
          box(0.32, 0.09, 0.085, 0.02, 0.54, -0.28, 0x0f172a, 0.06, 0, 0.12), // viewport slit
        ],
        bodyMat
      )
    );
    // Glowing blue badge/viewport accent on back shield
    const shieldLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.04, 0.02),
      accentMat
    );
    shieldLight.position.set(0.02, 0.54, -0.32);
    shieldLight.rotation.z = 0.12;
    body.add(shieldLight);

    head.add(
      makeMesh(
        [
          box(0.34, 0.3, 0.31, 0, 0.15, 0, 0x1e293b), // dark balaclava
          box(0.41, 0.24, 0.39, 0, 0.27, -0.01, navy), // heavy riot helmet
          box(0.43, 0.06, 0.42, 0, 0.19, 0.02, slate), // rim
          box(0.32, 0.12, 0.06, 0, 0.14, 0.18, 0x0f172a), // face shield backing
          box(0.09, 0.1, 0.1, 0.22, 0.19, 0, slate), // side guard L
          box(0.09, 0.1, 0.1, -0.22, 0.19, 0, slate), // side guard R
        ],
        bodyMat
      )
    );
    const riotVisor = new THREE.Mesh(
      new THREE.BoxGeometry(0.31, 0.085, 0.055),
      accentMat
    );
    riotVisor.position.set(0, 0.16, 0.185);
    head.add(riotVisor);

    leftLeg.add(
      makeMesh(
        [
          box(0.2, 0.36, 0.22, 0, -0.18, 0, navy),
          box(0.21, 0.13, 0.09, 0, -0.21, 0.11, armor), // heavy knee guard
          box(0.22, 0.16, 0.27, 0, -0.44, 0.03, 0x0f172a), // armored boot
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.2, 0.36, 0.22, 0, -0.18, 0, navy),
          box(0.21, 0.13, 0.09, 0, -0.21, 0.11, armor),
          box(0.22, 0.16, 0.27, 0, -0.44, 0.03, 0x0f172a),
        ],
        bodyMat
      )
    );

    leftArm.position.x = 0.32;
    rightArm.position.x = -0.32;
    leftArm.add(
      makeMesh(
        [
          box(0.17, 0.32, 0.18, 0, -0.16, 0, navy),
          box(0.18, 0.14, 0.19, 0, -0.22, 0.01, armor), // forearm guard
          box(0.14, 0.11, 0.14, 0, -0.35, 0.01, 0x0f172a), // gauntlet
        ],
        bodyMat
      )
    );
    rightArm.add(
      makeMesh(
        [
          box(0.17, 0.32, 0.18, 0, -0.16, 0, navy),
          box(0.18, 0.14, 0.19, 0, -0.22, 0.01, armor),
          box(0.14, 0.11, 0.14, 0, -0.35, 0.01, 0x0f172a),
        ],
        bodyMat
      )
    );

    // Heavy riot shotgun pointing forward
    weapon.add(
      makeMesh(
        [
          box(0.085, 0.13, 0.26, 0, 0.03, -0.02, 0x0f172a), // heavy stock
          box(0.095, 0.12, 0.32, 0, 0.05, 0.18, armor), // receiver
          cyl(0.036, 0.036, 0.44, 8, 0, 0.08, 0.48, 0x334155, Math.PI / 2, 0, 0), // top barrel
          cyl(0.03, 0.03, 0.36, 8, 0, 0.02, 0.44, 0x1e293b, Math.PI / 2, 0, 0), // tube mag
          box(0.08, 0.08, 0.18, 0, 0.015, 0.4, 0x475569), // ribbed pump grip
          box(0.05, 0.04, 0.08, 0, 0.13, 0.22, blueStripe), // tactical optic
        ],
        bodyMat
      )
    );
    const frontSight = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.032, 0.045),
      accentMat
    );
    frontSight.position.set(0, 0.12, 0.65);
    weapon.add(frontSight);
  } else {
    // Kira "Volt" Sato: sleek obsidian/violet cyberpunk hood & scarf, glowing cyan visor strip, dual crackling electric gauntlets
    const obsidian = 0x18181b;
    const violet = 0x581c87;
    const brightViolet = 0x9333ea;
    const slate = 0x27272a;

    body.add(
      makeMesh(
        [
          box(0.39, 0.46, 0.22, 0, 0.24, 0, obsidian), // sleek cyber jacket
          box(0.41, 0.12, 0.25, 0, 0.43, 0.02, violet), // layered cyber scarf
          box(0.11, 0.04, 0.28, 0.1, 0.36, -0.2, brightViolet, 0.42, 0.24, 0), // scarf tail L
          box(0.09, 0.04, 0.24, -0.09, 0.33, -0.19, violet, 0.5, -0.22, 0), // scarf tail R
          box(0.1, 0.36, 0.04, -0.12, 0.24, 0.11, brightViolet), // neon lapel trim
          box(0.1, 0.36, 0.04, 0.12, 0.24, 0.11, brightViolet),
          box(0.4, 0.07, 0.24, 0, 0.04, 0, slate), // sleek belt
          box(0.22, 0.24, 0.11, 0, 0.25, -0.15, slate), // compact capacitor pack
        ],
        bodyMat
      )
    );
    const coreCell = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.16, 0.05),
      accentMat
    );
    coreCell.position.set(0, 0.25, -0.21);
    body.add(coreCell);

    head.add(
      makeMesh(
        [
          box(0.29, 0.28, 0.27, 0, 0.14, 0, 0x0f172a), // shadow-masked face
          box(0.36, 0.34, 0.35, 0, 0.18, -0.03, obsidian), // cyberpunk hood
          box(0.38, 0.07, 0.36, 0, 0.31, -0.01, violet), // hood trim
          cone(0.14, 0.22, 4, 0, 0.32, -0.22, obsidian, -0.85, Math.PI / 4, 0), // pointed hood back
          box(0.27, 0.09, 0.05, 0, 0.07, 0.13, violet), // lower tech mask
        ],
        bodyMat
      )
    );
    // Glowing cyan visor strip
    const visorStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.29, 0.068, 0.06),
      accentMat
    );
    visorStrip.position.set(0, 0.17, 0.135);
    head.add(visorStrip);

    leftLeg.add(
      makeMesh(
        [
          box(0.15, 0.36, 0.17, 0, -0.18, 0, obsidian),
          box(0.16, 0.05, 0.18, 0, -0.28, 0.01, brightViolet), // boot trim
          box(0.16, 0.15, 0.24, 0, -0.44, 0.03, slate),
        ],
        bodyMat
      )
    );
    rightLeg.add(
      makeMesh(
        [
          box(0.15, 0.36, 0.17, 0, -0.18, 0, obsidian),
          box(0.16, 0.05, 0.18, 0, -0.28, 0.01, brightViolet),
          box(0.16, 0.15, 0.24, 0, -0.44, 0.03, slate),
        ],
        bodyMat
      )
    );

    // Dual crackling electric gauntlets on BOTH arms
    const buildGauntlet = (sideSign: number, armGroup: THREE.Group) => {
      armGroup.add(
        makeMesh(
          [
            box(0.125, 0.2, 0.135, 0, -0.1, 0, obsidian), // upper sleeve
            box(0.175, 0.24, 0.185, 0, -0.28, 0.02, violet), // bulky cyber gauntlet
            box(0.185, 0.05, 0.195, 0, -0.21, 0.02, slate), // knuckle cuff
            cone(0.032, 0.16, 4, sideSign * 0.075, -0.34, 0.14, 0x9333ea, Math.PI / 2, 0, 0), // prong
          ],
          bodyMat
        )
      );
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.105, 0.022, 6, 12),
        accentMat
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0, -0.31, 0.02);
      armGroup.add(coil);
      const arcTip = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.068, 0),
        accentMat
      );
      arcTip.position.set(0, -0.38, 0.12);
      armGroup.add(arcTip);
    };
    buildGauntlet(1, leftArm);
    buildGauntlet(-1, rightArm);

    // Subtle floating electric spark ring at right weapon socket
    const emitter = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.02, 6, 12),
      accentMat
    );
    emitter.position.set(0, -0.02, 0.08);
    weapon.add(emitter);
    spinPart = emitter;
  }

  enableShadows(root, true, true);
  return {
    root,
    body,
    head,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weapon,
    spinPart,
    bodyMat,
    accentMat,
    baseAccentEmissive: accentEmissive,
    baseAccentIntensity: accentIntensity,
  };
}

// =====================================================================
// ZOMBIE ARCHETYPE GEOMETRIES (merged vertex colors, facing +Z, feet at y=0)
// =====================================================================

function buildZombieGeometry(type: ZombieArchetype): THREE.BufferGeometry {
  if (type === 'walker') {
    const skin = 0x6f8c60;
    const jacket = 0x2f3640;
    const pants = 0x3b3532;
    return mergeColoredGeometries([
      // Legs
      box(0.16, 0.52, 0.18, 0.11, 0.26, 0.04, pants, -0.1, 0, 0),
      box(0.16, 0.52, 0.18, -0.11, 0.26, -0.04, pants, 0.1, 0, 0),
      // Hunched torso in torn jacket
      box(0.42, 0.5, 0.24, 0, 0.76, 0.03, jacket, 0.14, 0, 0),
      box(0.16, 0.22, 0.06, 0.04, 0.72, 0.14, 0x4b5563, 0.14, 0, 0), // torn lapel
      // Outstretched zombie arms
      box(0.125, 0.13, 0.5, 0.27, 0.9, 0.26, jacket, 0.08, 0.05, 0),
      box(0.125, 0.13, 0.48, -0.27, 0.86, 0.25, jacket, 0.18, -0.06, 0),
      box(0.1, 0.1, 0.13, 0.28, 0.88, 0.52, skin),
      box(0.1, 0.1, 0.13, -0.28, 0.82, 0.5, skin),
      // Rotting head + pale glowing eyes
      box(0.32, 0.32, 0.3, 0, 1.16, 0.1, skin, 0.16, 0, 0),
      box(0.06, 0.045, 0.04, 0.08, 1.19, 0.245, 0xeaffb0),
      box(0.06, 0.045, 0.04, -0.08, 1.19, 0.245, 0xeaffb0),
      box(0.13, 0.06, 0.05, 0, 1.07, 0.24, 0x2a1215), // open mouth
    ]);
  }

  if (type === 'runner') {
    const skin = 0x8f7e72;
    const blood = 0x991b1b;
    const pants = 0x27272a;
    return mergeColoredGeometries([
      // Wide sprinter stride
      box(0.13, 0.54, 0.15, 0.12, 0.26, 0.17, pants, -0.42, 0, 0),
      box(0.13, 0.54, 0.15, -0.12, 0.26, -0.17, pants, 0.45, 0, 0),
      // Lean hunched crimson-splattered torso
      box(0.35, 0.48, 0.21, 0, 0.72, 0.1, 0xd4d4d8, 0.44, 0, 0),
      box(0.24, 0.22, 0.05, 0.03, 0.74, 0.2, blood, 0.44, 0, 0), // crimson splatter
      box(0.14, 0.14, 0.06, -0.08, 0.62, 0.17, 0x7f1d1d, 0.44, 0, 0),
      // Clawing arms (one forward, one sweeping back)
      box(0.1, 0.48, 0.11, 0.23, 0.78, 0.34, blood, -1.05, 0, -0.1),
      box(0.1, 0.48, 0.11, -0.23, 0.74, -0.08, skin, 0.8, 0, 0.1),
      // Head lunging forward with bright red eyes
      box(0.28, 0.28, 0.27, 0, 1.04, 0.27, skin, 0.36, 0, 0),
      box(0.065, 0.05, 0.04, 0.07, 1.07, 0.405, 0xff2a2a),
      box(0.065, 0.05, 0.04, -0.07, 1.07, 0.405, 0xff2a2a),
      box(0.12, 0.07, 0.06, 0, 0.96, 0.39, blood),
    ]);
  }

  if (type === 'brute') {
    const skin = 0x5c5373;
    const armor = 0x2e2240;
    const metal = 0x475569;
    return mergeColoredGeometries([
      // Heavy pillar legs
      box(0.27, 0.66, 0.29, 0.21, 0.33, 0, 0x1e1b2e),
      box(0.27, 0.66, 0.29, -0.21, 0.33, 0, 0x1e1b2e),
      // Massive hunched juggernaut torso
      box(0.84, 0.8, 0.52, 0, 1.06, 0.02, armor, 0.1, 0, 0),
      box(0.7, 0.48, 0.12, 0, 1.12, 0.28, metal, 0.1, 0, 0), // chest plate
      // Armored pauldrons
      box(0.32, 0.28, 0.44, 0.52, 1.32, 0.04, metal, 0, 0, -0.2),
      box(0.32, 0.28, 0.44, -0.52, 1.32, 0.04, metal, 0, 0, 0.2),
      // Thick brutal arms & fists
      box(0.24, 0.66, 0.26, 0.56, 0.88, 0.14, skin, -0.28, 0, -0.08),
      box(0.24, 0.66, 0.26, -0.56, 0.88, 0.14, skin, -0.28, 0, 0.08),
      box(0.3, 0.24, 0.3, 0.58, 0.48, 0.24, 0x4338ca), // thick fist
      box(0.3, 0.24, 0.3, -0.58, 0.48, 0.24, 0x4338ca),
      // Heavy recessed head & glowing orange-red eyes
      box(0.42, 0.38, 0.4, 0, 1.62, 0.12, skin),
      box(0.46, 0.18, 0.42, 0, 1.76, 0.1, metal), // brow/helmet
      box(0.08, 0.055, 0.04, 0.1, 1.63, 0.32, 0xff5a1f),
      box(0.08, 0.055, 0.04, -0.1, 1.63, 0.32, 0xff5a1f),
    ]);
  }

  if (type === 'spitter') {
    const body = 0x71717a;
    const acid = 0xb8ff1a;
    const acidDark = 0x65a30d;
    return mergeColoredGeometries([
      // Thin hunched legs
      box(0.12, 0.5, 0.14, 0.1, 0.25, 0.02, 0x3f3f46, -0.08, 0, 0),
      box(0.12, 0.5, 0.14, -0.1, 0.25, -0.02, 0x3f3f46, 0.08, 0, 0),
      // Emaciated hunched torso
      box(0.34, 0.46, 0.24, 0, 0.72, 0.04, body, 0.28, 0, 0),
      // Glowing neon-acid throat/chest sac
      ico(0.22, 0, 0, 0.88, 0.2, acid, 1.05, 1.15, 0.95),
      ico(0.12, 0, 0.12, 0.82, -0.12, acidDark),
      ico(0.1, 0, -0.1, 0.7, -0.13, acid),
      // Hanging claw arms
      box(0.09, 0.46, 0.1, 0.22, 0.68, 0.16, body, -0.45, 0, -0.1),
      box(0.09, 0.46, 0.1, -0.22, 0.68, 0.16, body, -0.45, 0, 0.1),
      // Elongated jaw & pale head
      box(0.27, 0.3, 0.28, 0, 1.12, 0.18, 0x8b9588, 0.22, 0, 0),
      box(0.06, 0.05, 0.04, 0.075, 1.17, 0.315, acid),
      box(0.06, 0.05, 0.04, -0.075, 1.17, 0.315, acid),
      box(0.16, 0.08, 0.12, 0, 1.0, 0.3, acidDark), // dripping jaw
    ]);
  }

  if (type === 'bloater') {
    const green = 0x3f6212;
    const belly = 0x65a30d;
    const pustule = 0xeaff29;
    return mergeColoredGeometries([
      // Stumpy legs
      box(0.22, 0.38, 0.22, 0.18, 0.19, 0, 0x1a2e05),
      box(0.22, 0.38, 0.22, -0.18, 0.19, 0, 0x1a2e05),
      // Huge bulbous toxic torso
      ico(0.56, 1, 0, 0.86, 0.02, green, 1.06, 0.98, 1.02),
      ico(0.4, 0, 0, 0.78, 0.28, belly, 1.08, 0.9, 0.78),
      // Glowing yellow-green pustules studded around belly & shoulders
      ico(0.13, 0, 0.28, 0.98, 0.42, pustule),
      ico(0.11, 0, -0.32, 0.78, 0.44, pustule),
      ico(0.14, 0, 0.06, 1.14, 0.38, pustule),
      ico(0.12, 0, -0.18, 1.08, -0.35, pustule),
      ico(0.13, 0, 0.36, 0.82, -0.22, pustule),
      ico(0.11, 0, -0.46, 0.92, 0.08, pustule),
      // Short flailing arms
      box(0.15, 0.38, 0.16, 0.56, 0.88, 0.16, green, -0.5, 0, -0.35),
      box(0.15, 0.38, 0.16, -0.56, 0.88, 0.16, green, -0.5, 0, 0.35),
      // Swollen head
      box(0.32, 0.28, 0.3, 0, 1.4, 0.12, 0x4d7c0f),
      box(0.065, 0.05, 0.04, 0.08, 1.43, 0.27, pustule),
      box(0.065, 0.05, 0.04, -0.08, 1.43, 0.27, pustule),
    ]);
  }

  if (type === 'hound') {
    // hound: low quadruped dark-crimson infected dog with glowing eyes & jagged spine
    const fur = 0x4c0519;
    const flesh = 0x881337;
    const bone = 0xe7e5e4;
    return mergeColoredGeometries([
      // 4 agile legs
      box(0.1, 0.38, 0.11, 0.15, 0.19, 0.36, fur, -0.2, 0, 0),
      box(0.1, 0.38, 0.11, -0.15, 0.19, 0.36, fur, 0.2, 0, 0),
      box(0.11, 0.4, 0.13, 0.16, 0.2, -0.34, fur, 0.25, 0, 0),
      box(0.11, 0.4, 0.13, -0.16, 0.2, -0.34, fur, -0.25, 0, 0),
      // Ribby arched torso
      box(0.34, 0.3, 0.52, 0, 0.46, 0.16, flesh, 0.06, 0, 0),
      box(0.28, 0.24, 0.42, 0, 0.41, -0.24, fur, -0.12, 0, 0),
      // Jagged bone spine crest
      cone(0.055, 0.18, 4, 0, 0.67, 0.22, bone, -0.3, 0, 0),
      cone(0.05, 0.16, 4, 0, 0.64, 0.02, bone, -0.35, 0, 0),
      cone(0.045, 0.14, 4, 0, 0.58, -0.18, bone, -0.4, 0, 0),
      // Tail stub
      box(0.06, 0.06, 0.26, 0, 0.46, -0.5, fur, 0.5, 0, 0),
      // Head + snarling jaw + glowing red eyes
      box(0.26, 0.24, 0.28, 0, 0.54, 0.5, flesh),
      box(0.16, 0.12, 0.22, 0, 0.49, 0.68, 0x9f1239), // snout
      box(0.04, 0.06, 0.04, 0.05, 0.44, 0.74, bone), // fang
      box(0.04, 0.06, 0.04, -0.05, 0.44, 0.74, bone), // fang
      box(0.055, 0.045, 0.04, 0.075, 0.58, 0.64, 0xff2222),
      box(0.055, 0.045, 0.04, -0.075, 0.58, 0.64, 0xff2222),
      // Pointed torn ears
      cone(0.05, 0.14, 4, 0.1, 0.71, 0.46, fur),
      cone(0.05, 0.14, 4, -0.1, 0.71, 0.46, fur),
    ]);
  }

  if (type === 'stalker') {
    // Low agile dark-violet hunched mutant with glowing magenta eyes & long razor claws
    const body = 0x2e1065;
    const hide = 0x4c1d95;
    const dark = 0x1e1b4b;
    const magenta = 0xff2df7;
    const claw = 0xe9d5ff;
    return mergeColoredGeometries([
      // Crouched digitigrade predator legs
      box(0.12, 0.4, 0.14, 0.15, 0.2, 0.1, dark, -0.48, 0, 0),
      box(0.12, 0.4, 0.14, -0.15, 0.2, -0.08, dark, 0.42, 0, 0),
      // Hunched sinewy torso
      box(0.38, 0.42, 0.28, 0, 0.58, 0.08, body, 0.62, 0, 0),
      // Dorsal shadow spikes
      cone(0.055, 0.24, 4, 0, 0.8, -0.05, hide, -0.75, 0, 0),
      cone(0.045, 0.2, 4, 0.12, 0.74, -0.08, hide, -0.8, -0.2, 0),
      cone(0.045, 0.2, 4, -0.12, 0.74, -0.08, hide, -0.8, 0.2, 0),
      // Long hunched stalking arms + elongated razor claws
      box(0.1, 0.46, 0.11, 0.26, 0.56, 0.28, hide, -0.95, 0, -0.18),
      box(0.1, 0.46, 0.11, -0.26, 0.56, 0.28, hide, -0.95, 0, 0.18),
      cone(0.032, 0.44, 4, 0.3, 0.46, 0.6, claw, Math.PI * 0.56, 0, 0),
      cone(0.028, 0.38, 4, 0.22, 0.44, 0.56, claw, Math.PI * 0.58, 0, 0),
      cone(0.032, 0.44, 4, -0.3, 0.46, 0.6, claw, Math.PI * 0.56, 0, 0),
      cone(0.028, 0.38, 4, -0.22, 0.44, 0.56, claw, Math.PI * 0.58, 0, 0),
      // Predatory head jutting low + bright magenta eyes
      box(0.28, 0.24, 0.3, 0, 0.78, 0.34, dark, 0.32, 0, 0),
      box(0.075, 0.045, 0.045, 0.075, 0.81, 0.495, magenta, 0, 0, -0.18),
      box(0.075, 0.045, 0.045, -0.075, 0.81, 0.495, magenta, 0, 0, 0.18),
      cone(0.045, 0.16, 4, 0.12, 0.94, 0.28, hide, -0.3, 0, -0.25),
      cone(0.045, 0.16, 4, -0.12, 0.94, 0.28, hide, -0.3, 0, 0.25),
    ]);
  }

  // necro: tall hooded dark-emerald bio-priest holding a staff crowned with glowing toxic-green orb
  const robe = 0x064e3b;
  const robeLight = 0x065f46;
  const robeDark = 0x022c22;
  const toxic = 0xa3e635;
  const bone = 0xd6d3d1;
  return mergeColoredGeometries([
    // Sweeping tattered robe skirt (tall silhouette)
    cyl(0.24, 0.42, 0.98, 7, 0, 0.49, 0, robeDark),
    box(0.46, 0.54, 0.28, 0, 1.14, 0, robe),
    // Layered shoulder mantle + bone clasp
    box(0.62, 0.16, 0.38, 0, 1.38, 0.01, robeLight),
    box(0.14, 0.1, 0.08, 0, 1.36, 0.2, bone),
    // Deep occult pointed hood + shadowy face + glowing toxic-green eyes
    box(0.36, 0.38, 0.36, 0, 1.66, 0.01, robeDark),
    cone(0.24, 0.36, 5, 0, 1.94, -0.08, robe, -0.45, 0, 0),
    box(0.065, 0.05, 0.04, 0.08, 1.68, 0.195, toxic),
    box(0.065, 0.05, 0.04, -0.08, 1.68, 0.195, toxic),
    // Left summoning hand
    box(0.12, 0.38, 0.13, 0.31, 1.18, 0.16, robeLight, -0.85, 0, -0.15),
    box(0.09, 0.09, 0.11, 0.33, 1.24, 0.36, 0x4ade80),
    // Right arm holding tall gnarled bio-staff
    box(0.12, 0.38, 0.13, -0.32, 1.2, 0.14, robeLight, -0.6, 0, 0.1),
    cyl(0.042, 0.055, 2.05, 6, -0.36, 1.05, 0.26, 0x3b2f2f), // staff shaft
    // Crooked cradle prongs at staff crown
    box(0.045, 0.26, 0.045, -0.46, 2.12, 0.26, bone, 0, 0, 0.32),
    box(0.045, 0.26, 0.045, -0.26, 2.12, 0.26, bone, 0, 0, -0.32),
    box(0.045, 0.24, 0.045, -0.36, 2.1, 0.36, bone, 0.3, 0, 0),
    // Glowing toxic-green staff orb
    ico(0.17, 1, -0.36, 2.24, 0.26, toxic),
  ]);
}

// =====================================================================
// ARTICULATED BOSS RIG BUILDERS
// =====================================================================

function buildButcherBossRig(): BossRig {
  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.18,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xff2e2e,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
  });
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.set(0, 0.92, 0);
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 1.02, 0.04);
  body.add(head);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(0.28, 0.92, 0);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(-0.28, 0.92, 0);
  root.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(0.64, 0.82, 0);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.64, 0.82, 0);
  body.add(rightArm);

  // Bulky yellow Hazmat suit torso + bloodstained apron + rear oxygen tank
  body.add(
    makeMesh(
      [
        box(0.98, 1.02, 0.58, 0, 0.51, 0, 0xeab308), // yellow hazmat suit
        box(0.84, 0.72, 0.1, 0, 0.36, 0.3, 0x3f1d1d), // bloodied butcher apron
        box(0.42, 0.3, 0.06, -0.06, 0.44, 0.34, 0x991b1b), // gore stain
        box(0.99, 0.12, 0.6, 0, 0.06, 0, 0x1c1917), // heavy waist belt
        cyl(0.16, 0.16, 0.68, 10, -0.18, 0.54, -0.36, 0x334155), // tank L
        cyl(0.16, 0.16, 0.68, 10, 0.18, 0.54, -0.36, 0x334155), // tank R
        box(0.46, 0.1, 0.24, 0, 0.88, -0.36, 0x1e293b), // tank valve bar
        box(0.32, 0.24, 0.48, 0.58, 0.92, 0, 0xfacc15, 0, 0, -0.15), // shoulder L
        box(0.32, 0.24, 0.48, -0.58, 0.92, 0, 0xfacc15, 0, 0, 0.15), // shoulder R
      ],
      bodyMat
    )
  );

  // Hazmat hood + black respirator + glowing red visor
  head.add(
    makeMesh(
      [
        box(0.62, 0.58, 0.56, 0, 0.29, 0, 0xfacc15), // yellow hood
        box(0.46, 0.26, 0.16, 0, 0.16, 0.28, 0x111827), // respirator mask
        cyl(0.09, 0.09, 0.14, 8, 0.19, 0.13, 0.34, 0x1f2937, Math.PI / 2, 0, 0.3), // filter L
        cyl(0.09, 0.09, 0.14, 8, -0.19, 0.13, 0.34, 0x1f2937, Math.PI / 2, 0, -0.3), // filter R
      ],
      bodyMat
    )
  );
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.19, 0.09),
    accentMat
  );
  visor.position.set(0, 0.35, 0.26);
  head.add(visor);

  leftLeg.add(
    makeMesh(
      [
        box(0.34, 0.68, 0.36, 0, -0.34, 0, 0xca8a04),
        box(0.38, 0.26, 0.46, 0, -0.79, 0.06, 0x1c1917),
      ],
      bodyMat
    )
  );
  rightLeg.add(
    makeMesh(
      [
        box(0.34, 0.68, 0.36, 0, -0.34, 0, 0xca8a04),
        box(0.38, 0.26, 0.46, 0, -0.79, 0.06, 0x1c1917),
      ],
      bodyMat
    )
  );

  leftArm.add(
    makeMesh(
      [
        box(0.28, 0.64, 0.3, 0, -0.32, 0, 0xeab308),
        box(0.28, 0.26, 0.28, 0, -0.72, 0.04, 0x1c1917), // heavy rubber glove
      ],
      bodyMat
    )
  );
  rightArm.add(
    makeMesh(
      [
        box(0.28, 0.64, 0.3, 0, -0.32, 0, 0xeab308),
        box(0.28, 0.26, 0.28, 0, -0.72, 0.04, 0x1c1917),
        // HUGE bloodied cleaver
        box(0.08, 0.1, 0.42, 0, -0.72, 0.28, 0x451a03), // handle
        box(0.06, 0.44, 0.98, 0, -0.66, 0.92, 0xcbd5e1), // cleaver blade
        box(0.066, 0.22, 0.72, 0, -0.79, 1.02, 0x991b1b), // bloodied edge
        box(0.068, 0.16, 0.28, 0, -0.58, 1.24, 0x7f1d1d), // blood splatter
      ],
      bodyMat
    )
  );

  // Floating golden/crimson danger halo above head
  const halo = new THREE.Group();
  halo.position.set(0, 2.95, 0);
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.055, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  haloRing.rotation.x = Math.PI / 2;
  halo.add(haloRing);
  const innerHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.035, 8, 16),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  innerHalo.rotation.x = Math.PI / 2;
  halo.add(innerHalo);
  root.add(halo);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.48, 32),
    auraMat
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.04;
  root.add(auraRing);

  enableShadows(root, true, true);
  haloRing.castShadow = false;
  innerHalo.castShadow = false;
  auraRing.castShadow = false;
  auraRing.receiveShadow = false;

  return {
    root,
    body,
    head,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    halo,
    auraRing,
    bodyMat,
    accentMat,
    auraMat,
    baseAccentEmissive: 0xef4444,
    baseAccentIntensity: 2.2,
  };
}

function buildPatientZeroRig(): BossRig {
  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xff3b5c,
    emissive: 0xe11d48,
    emissiveIntensity: 2.8,
    roughness: 0.15,
    metalness: 0.1,
  });
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xbe123c,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.set(0, 1.15, 0);
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 1.38, 0.14);
  body.add(head);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(0.36, 1.15, 0);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(-0.36, 1.15, 0);
  root.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(0.82, 1.12, 0.04);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.82, 1.12, 0.04);
  body.add(rightArm);

  const crimson = 0x7f1d1d;
  const flesh = 0x9f1239;
  const darkMuscle = 0x450a0a;
  const bone = 0xf5f0e1;

  // Towering mutated crimson & bone torso with exposed ribs & spiked dorsal crest
  body.add(
    makeMesh(
      [
        box(0.82, 0.58, 0.48, 0, 0.24, 0, darkMuscle), // waist
        box(1.36, 0.96, 0.72, 0, 0.92, 0.04, crimson, 0.14, 0, 0), // broad chest
        // Bone rib plates framing glowing bio-core
        box(0.24, 0.14, 0.14, 0.36, 0.74, 0.38, bone, 0.14, -0.2, 0),
        box(0.24, 0.14, 0.14, -0.36, 0.74, 0.38, bone, 0.14, 0.2, 0),
        box(0.28, 0.14, 0.16, 0.38, 1.0, 0.4, bone, 0.14, -0.2, 0),
        box(0.28, 0.14, 0.16, -0.38, 1.0, 0.4, bone, 0.14, 0.2, 0),
        // Jagged dorsal bone crest spines
        cone(0.14, 0.74, 5, 0, 1.5, -0.26, bone, -0.55, 0, 0),
        cone(0.12, 0.62, 5, 0.32, 1.38, -0.3, bone, -0.65, -0.25, -0.2),
        cone(0.12, 0.62, 5, -0.32, 1.38, -0.3, bone, -0.65, 0.25, 0.2),
        cone(0.11, 0.52, 5, 0, 1.02, -0.38, bone, -0.85, 0, 0),
        cone(0.1, 0.42, 5, 0, 0.64, -0.34, bone, -1.0, 0, 0),
        // Massive mutated shoulder crests
        ico(0.36, 0, 0.72, 1.24, 0.04, flesh, 1.2, 0.95, 1.0),
        ico(0.42, 0, -0.74, 1.28, 0.06, crimson, 1.25, 1.05, 1.1),
      ],
      bodyMat
    )
  );

  // Glowing bio-core inside chest
  const coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.28, 1),
    accentMat
  );
  coreMesh.position.set(0, 0.88, 0.36);
  body.add(coreMesh);

  // Bone-crested apex skull head
  head.add(
    makeMesh(
      [
        box(0.56, 0.52, 0.52, 0, 0.28, 0, darkMuscle),
        box(0.6, 0.22, 0.56, 0, 0.48, 0.02, bone), // skull crown
        cone(0.09, 0.48, 4, 0.26, 0.64, -0.1, bone, -0.4, 0, -0.35), // horn L
        cone(0.09, 0.48, 4, -0.26, 0.64, -0.1, bone, -0.4, 0, 0.35), // horn R
        box(0.32, 0.14, 0.18, 0, 0.06, 0.24, flesh), // jaw
        box(0.06, 0.1, 0.05, 0.1, 0.12, 0.31, bone), // tooth
        box(0.06, 0.1, 0.05, -0.1, 0.12, 0.31, bone), // tooth
      ],
      bodyMat
    )
  );
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.06), accentMat);
  eyeL.position.set(0.14, 0.31, 0.27);
  const eyeR = eyeL.clone();
  eyeR.position.x = -0.14;
  head.add(eyeL, eyeR);

  // Powerful digitigrade-like legs
  leftLeg.add(
    makeMesh(
      [
        box(0.34, 0.64, 0.36, 0, -0.32, 0, crimson),
        box(0.28, 0.52, 0.3, 0, -0.82, -0.02, darkMuscle),
        box(0.36, 0.22, 0.48, 0, -1.04, 0.1, bone),
      ],
      bodyMat
    )
  );
  rightLeg.add(
    makeMesh(
      [
        box(0.34, 0.64, 0.36, 0, -0.32, 0, crimson),
        box(0.28, 0.52, 0.3, 0, -0.82, -0.02, darkMuscle),
        box(0.36, 0.22, 0.48, 0, -1.04, 0.1, bone),
      ],
      bodyMat
    )
  );

  // ASYMMETRICAL ARMS: sinewy multi-claw left arm, HUGE crushing blade right arm
  leftArm.add(
    makeMesh(
      [
        box(0.24, 0.88, 0.26, 0, -0.44, 0.06, flesh, -0.15, 0, -0.12),
        box(0.22, 0.62, 0.24, 0.06, -1.04, 0.22, crimson, -0.35, 0, 0),
        cone(0.06, 0.52, 4, 0.14, -1.42, 0.42, bone, Math.PI * 0.72, 0, 0),
        cone(0.06, 0.56, 4, 0.04, -1.46, 0.46, bone, Math.PI * 0.74, 0, 0),
        cone(0.055, 0.48, 4, -0.05, -1.4, 0.4, bone, Math.PI * 0.7, 0, 0),
      ],
      bodyMat
    )
  );

  rightArm.add(
    makeMesh(
      [
        box(0.42, 0.82, 0.42, -0.06, -0.4, 0.06, crimson, -0.1, 0, 0.08),
        box(0.54, 0.76, 0.56, -0.1, -1.02, 0.24, darkMuscle, -0.25, 0, 0), // giant mutated forearm
        cone(0.14, 0.92, 5, -0.12, -1.44, 0.58, bone, Math.PI * 0.68, 0, 0), // massive bone claw blade
        cone(0.1, 0.66, 4, 0.14, -1.36, 0.52, bone, Math.PI * 0.62, 0, 0),
      ],
      bodyMat
    )
  );

  // Pulsing bio-energy halo behind shoulders
  const halo = new THREE.Group();
  halo.position.set(0, 2.35, -0.45);
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.06, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.75 })
  );
  halo.add(haloRing);
  root.add(halo);

  // Dark-red pulsing aura ring on ground
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.15, 36),
    auraMat
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.05;
  root.add(auraRing);

  enableShadows(root, true, true);
  haloRing.castShadow = false;
  auraRing.castShadow = false;
  auraRing.receiveShadow = false;

  return {
    root,
    body,
    head,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    halo,
    auraRing,
    coreMesh,
    bodyMat,
    accentMat,
    auraMat,
    baseAccentEmissive: 0xe11d48,
    baseAccentIntensity: 2.8,
  };
}

// =====================================================================
// PICKUP & DESTRUCTIBLE GEOMETRIES
// =====================================================================

function buildGearGeometry(): THREE.BufferGeometry {
  const gold = 0xfbbf24;
  const darkGold = 0xd97706;
  const parts: ColoredPart[] = [
    cyl(0.24, 0.24, 0.09, 10, 0, 0, 0, gold, Math.PI / 2, 0, 0),
    cyl(0.11, 0.11, 0.12, 8, 0, 0, 0, 0x3f2e0e, Math.PI / 2, 0, 0),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(
      box(0.1, 0.13, 0.09, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0, darkGold, 0, 0, a)
    );
  }
  return mergeColoredGeometries(parts);
}

function buildMedkitGeometry(): THREE.BufferGeometry {
  return mergeColoredGeometries([
    box(0.58, 0.34, 0.44, 0, 0, 0, 0xf8fafc),
    box(0.24, 0.06, 0.06, 0, 0.2, 0, 0x64748b), // handle
    box(0.26, 0.04, 0.08, 0, 0.18, 0, 0xef4444), // cross top H
    box(0.08, 0.04, 0.26, 0, 0.18, 0, 0xef4444), // cross top V
    box(0.24, 0.08, 0.03, 0, 0, 0.225, 0xef4444), // cross front H
    box(0.08, 0.22, 0.03, 0, 0, 0.225, 0xef4444), // cross front V
    box(0.24, 0.08, 0.03, 0, 0, -0.225, 0xef4444),
    box(0.08, 0.22, 0.03, 0, 0, -0.225, 0xef4444),
  ]);
}

function buildMagnetGeometry(): THREE.BufferGeometry {
  return mergeColoredGeometries([
    box(0.46, 0.14, 0.15, 0, -0.2, 0, 0xef4444), // U bottom
    box(0.14, 0.36, 0.15, 0.16, 0.04, 0, 0xef4444), // leg L
    box(0.14, 0.36, 0.15, -0.16, 0.04, 0, 0xef4444), // leg R
    box(0.145, 0.12, 0.155, 0.16, 0.25, 0, 0xe0f2fe), // silver tip L
    box(0.145, 0.12, 0.155, -0.16, 0.25, 0, 0xe0f2fe), // silver tip R
  ]);
}

function buildEmpGeometry(): THREE.BufferGeometry {
  const geoRing = new THREE.TorusGeometry(0.28, 0.048, 8, 18);
  geoRing.rotateX(Math.PI / 2);
  return mergeColoredGeometries([
    ico(0.22, 1, 0, 0, 0, 0x1e293b),
    { geo: geoRing, color: 0x22d3ee },
    cyl(0.03, 0.05, 0.24, 6, 0, 0.28, 0, 0x67e8f9),
    box(0.09, 0.09, 0.09, 0, 0.42, 0, 0xe0f2fe),
  ]);
}

function buildCryoGeometry(): THREE.BufferGeometry {
  return mergeColoredGeometries([
    cyl(0.19, 0.19, 0.42, 6, 0, 0, 0, 0x38bdf8),
    cyl(0.21, 0.21, 0.09, 6, 0, 0.14, 0, 0xe0f2fe),
    cyl(0.21, 0.21, 0.09, 6, 0, -0.14, 0, 0xe0f2fe),
    cyl(0.1, 0.12, 0.1, 6, 0, 0.26, 0, 0x1e293b),
    cone(0.08, 0.14, 6, 0, 0.36, 0, 0x67e8f9),
  ]);
}

function buildBarrelGeometry(): THREE.BufferGeometry {
  return mergeColoredGeometries([
    cyl(0.42, 0.42, 1.12, 12, 0, 0.56, 0, 0xb91c1c), // red biohazard drum
    cyl(0.44, 0.44, 0.24, 12, 0, 0.56, 0, 0xfacc15), // yellow hazard stripe
    cyl(0.45, 0.45, 0.07, 12, 0, 1.09, 0, 0x1f2937), // top rim
    cyl(0.45, 0.45, 0.07, 12, 0, 0.82, 0, 0x7f1d1d), // upper rib
    cyl(0.45, 0.45, 0.07, 12, 0, 0.3, 0, 0x7f1d1d), // lower rib
    cyl(0.45, 0.45, 0.07, 12, 0, 0.035, 0, 0x1f2937), // bottom rim
    cyl(0.06, 0.06, 0.08, 8, 0.18, 1.13, 0.1, 0x475569), // cap
  ]);
}

function buildCrateGeometry(): THREE.BufferGeometry {
  const wood = 0x92623a;
  const frame = 0x643f20;
  const iron = 0x334155;
  return mergeColoredGeometries([
    box(0.86, 0.86, 0.86, 0, 0.43, 0, wood),
    // Top/bottom perimeter frame
    box(0.92, 0.09, 0.92, 0, 0.83, 0, frame),
    box(0.92, 0.09, 0.92, 0, 0.045, 0, frame),
    // Corner iron straps
    box(0.11, 0.9, 0.92, 0.41, 0.43, 0, iron),
    box(0.11, 0.9, 0.92, -0.41, 0.43, 0, iron),
    // Diagonal wooden cross-braces on front/back
    box(0.76, 0.1, 0.06, 0, 0.43, 0.43, frame, 0, 0, 0.72),
    box(0.76, 0.1, 0.06, 0, 0.43, -0.43, frame, 0, 0, -0.72),
    box(0.06, 0.1, 0.76, 0.43, 0.43, 0, frame, 0.72, 0, 0),
    box(0.06, 0.1, 0.76, -0.43, 0.43, 0, frame, -0.72, 0, 0),
  ]);
}

function buildChestItem(): ChestPoolItem {
  const root = new THREE.Group();
  const chestBody = new THREE.Group();
  root.add(chestBody);

  const boxMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.45,
  });
  const seamMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.3,
  });

  const mesh = makeMesh(
    [
      // Military olive chest body + lid
      box(1.18, 0.5, 0.74, 0, 0.25, 0, 0x2f3b28),
      box(1.22, 0.3, 0.78, 0, 0.66, 0, 0x3f4d35),
      // Golden corner trim & straps
      box(0.12, 0.84, 0.82, 0.48, 0.41, 0, 0xfbbf24),
      box(0.12, 0.84, 0.82, -0.48, 0.41, 0, 0xfbbf24),
      box(1.26, 0.09, 0.82, 0, 0.05, 0, 0xd97706),
      box(1.26, 0.09, 0.82, 0, 0.8, 0, 0xfbbf24),
      // Heavy clasp base
      box(0.24, 0.22, 0.12, 0, 0.52, 0.4, 0xd97706),
    ],
    boxMat
  );
  chestBody.add(mesh);

  // Glowing golden lid seam + lock glow
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.055, 0.81),
    seamMat
  );
  seam.position.set(0, 0.51, 0);
  chestBody.add(seam);

  const lockGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.12, 0.08),
    seamMat
  );
  lockGlow.position.set(0, 0.51, 0.45);
  chestBody.add(lockGlow);

  // Tall translucent vertical golden light beam pillar
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.68, 11.5, 16, 1, true),
    beamMat
  );
  beam.position.y = 5.75;
  beam.castShadow = false;
  beam.receiveShadow = false;
  root.add(beam);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(ring);

  root.visible = false;
  return { root, chestBody, beam, ring, beamMat, ringMat, seamMat };
}

// =====================================================================
// MODELS3D MANAGER CLASS
// =====================================================================

export class Models3D {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();

  private readonly survivors: Record<CharacterId, SurvivorRig>;
  private readonly zombieMeshes: Record<ZombieArchetype, THREE.InstancedMesh>;
  private readonly zombieCounts: Record<ZombieArchetype, number> = {
    walker: 0,
    runner: 0,
    brute: 0,
    spitter: 0,
    bloater: 0,
    hound: 0,
    stalker: 0,
    necro: 0,
  };
  private readonly zombieMat: THREE.MeshStandardMaterial;
  private readonly comboGroup = new THREE.Group();
  private readonly comboOuterMat: THREE.MeshBasicMaterial;
  private readonly comboInnerMat: THREE.MeshBasicMaterial;
  private readonly comboInnerRing: THREE.Mesh;

  private readonly butcherPool: BossRig[] = [];
  private readonly patientZeroPool: BossRig[] = [];

  private readonly pickupMeshes: Record<keyof typeof PICKUP_CAPS, THREE.InstancedMesh>;
  private readonly pickupCounts: Record<keyof typeof PICKUP_CAPS, number> = {
    xp_small: 0,
    xp_medium: 0,
    xp_large: 0,
    xp_mega: 0,
    scrap: 0,
    medkit: 0,
    magnet_vac: 0,
    emp_bomb: 0,
    cryo_grenade: 0,
  };

  private readonly chests: ChestPoolItem[] = [];
  private readonly barrelMesh: THREE.InstancedMesh;
  private readonly crateMesh: THREE.InstancedMesh;

  // Scratch math objects to avoid GC allocations per frame
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.root);

    // 1. 6 articulated survivor rigs
    this.survivors = {
      elena: buildSurvivorRig('elena'),
      marcus: buildSurvivorRig('marcus'),
      lin: buildSurvivorRig('lin'),
      rico: buildSurvivorRig('rico'),
      viktor: buildSurvivorRig('viktor'),
      kira: buildSurvivorRig('kira'),
    };
    for (const id of Object.keys(this.survivors) as CharacterId[]) {
      this.survivors[id].root.visible = false;
      this.root.add(this.survivors[id].root);
    }

    // Combo / Frenzy glowing ground aura ring under survivor (tier >= 2)
    this.comboOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const comboOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.08, 32),
      this.comboOuterMat
    );
    comboOuterRing.rotation.x = -Math.PI / 2;
    this.comboGroup.add(comboOuterRing);

    this.comboInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.comboInnerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.72, 6),
      this.comboInnerMat
    );
    this.comboInnerRing.rotation.x = -Math.PI / 2;
    this.comboInnerRing.position.y = 0.01;
    this.comboGroup.add(this.comboInnerRing);
    this.comboGroup.position.y = 0.05;
    this.comboGroup.visible = false;
    this.root.add(this.comboGroup);

    // 2. 8 instanced zombie archetypes (ONE InstancedMesh each, cap 160)
    this.zombieMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.08,
    });
    this.zombieMeshes = {} as Record<ZombieArchetype, THREE.InstancedMesh>;
    for (const type of ZOMBIE_TYPES) {
      const mesh = createInstanced(
        buildZombieGeometry(type),
        this.zombieMat,
        ZOMBIE_CAPACITY,
        true,
        true
      );
      this.zombieMeshes[type] = mesh;
      this.root.add(mesh);
    }

    // 3. Pooled articulated boss rigs
    for (let i = 0; i < BUTCHER_POOL_SIZE; i++) {
      const rig = buildButcherBossRig();
      rig.root.visible = false;
      this.butcherPool.push(rig);
      this.root.add(rig.root);
    }
    for (let i = 0; i < PATIENT_ZERO_POOL_SIZE; i++) {
      const rig = buildPatientZeroRig();
      rig.root.visible = false;
      this.patientZeroPool.push(rig);
      this.root.add(rig.root);
    }

    // 4. Instanced 3D pickups
    const xpSmallMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.25,
    });
    const xpMedMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.25,
    });
    const xpLargeMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 1.75,
      roughness: 0.18,
      metalness: 0.25,
    });
    const xpMegaMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xc026d3,
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.3,
    });
    const scrapMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x92400e,
      emissiveIntensity: 0.55,
      roughness: 0.32,
      metalness: 0.85,
    });
    const medkitMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x450a0a,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.12,
    });
    const magnetMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.9,
      roughness: 0.3,
      metalness: 0.55,
    });
    const empMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x0891b2,
      emissiveIntensity: 1.25,
      roughness: 0.28,
      metalness: 0.5,
    });
    const cryoMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.3,
    });

    this.pickupMeshes = {
      xp_small: createInstanced(
        new THREE.OctahedronGeometry(0.19, 0),
        xpSmallMat,
        PICKUP_CAPS.xp_small,
        false,
        false
      ),
      xp_medium: createInstanced(
        new THREE.OctahedronGeometry(0.24, 0),
        xpMedMat,
        PICKUP_CAPS.xp_medium,
        false,
        false
      ),
      xp_large: createInstanced(
        new THREE.OctahedronGeometry(0.3, 0),
        xpLargeMat,
        PICKUP_CAPS.xp_large,
        false,
        false
      ),
      xp_mega: createInstanced(
        new THREE.OctahedronGeometry(0.39, 0),
        xpMegaMat,
        PICKUP_CAPS.xp_mega,
        false,
        false
      ),
      scrap: createInstanced(
        buildGearGeometry(),
        scrapMat,
        PICKUP_CAPS.scrap,
        false,
        false
      ),
      medkit: createInstanced(
        buildMedkitGeometry(),
        medkitMat,
        PICKUP_CAPS.medkit,
        true,
        false
      ),
      magnet_vac: createInstanced(
        buildMagnetGeometry(),
        magnetMat,
        PICKUP_CAPS.magnet_vac,
        true,
        false
      ),
      emp_bomb: createInstanced(
        buildEmpGeometry(),
        empMat,
        PICKUP_CAPS.emp_bomb,
        true,
        false
      ),
      cryo_grenade: createInstanced(
        buildCryoGeometry(),
        cryoMat,
        PICKUP_CAPS.cryo_grenade,
        true,
        false
      ),
    };

    for (const key of Object.keys(this.pickupMeshes) as Array<keyof typeof PICKUP_CAPS>) {
      this.root.add(this.pickupMeshes[key]);
    }

    // 5. Pooled Supply Chests with vertical light beam pillars
    for (let i = 0; i < CHEST_POOL_SIZE; i++) {
      const chest = buildChestItem();
      this.chests.push(chest);
      this.root.add(chest.root);
    }

    // 6. Instanced destructibles (barrel & crate)
    const barrelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.42,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.08,
    });
    this.barrelMesh = createInstanced(
      buildBarrelGeometry(),
      barrelMat,
      BARREL_CAPACITY,
      true,
      true
    );
    this.crateMesh = createInstanced(
      buildCrateGeometry(),
      crateMat,
      CRATE_CAPACITY,
      true,
      true
    );
    this.root.add(this.barrelMesh, this.crateMesh);
  }

  public update(
    state: RenderState,
    elapsedSec: number,
    lights?: ActionLightAllocator
  ): void {
    this.updateSurvivor(state, elapsedSec);
    this.updateEnemies(state, elapsedSec, lights);
    this.updatePickups(state, elapsedSec, lights);
    this.updateBarrels(state, elapsedSec);
  }

  private updateSurvivor(state: RenderState, elapsedSec: number): void {
    const p = state.player;
    const activeId = p.characterId;

    for (const id of Object.keys(this.survivors) as CharacterId[]) {
      const rig = this.survivors[id];
      const isCurrent = id === activeId;
      rig.root.visible = isCurrent;
      if (!isCurrent) continue;

      const wx = toWorldX(p.x);
      const wz = toWorldZ(p.y);
      const speed = Math.hypot(p.vx, p.vy);
      const moveFactor = Math.min(1, speed / 150);
      const phase = p.walkAnim;

      // Facing rotation around Y so local +Z points along (facingX, facingY)
      const faceYaw = Math.atan2(p.facingX, p.facingY);
      rig.root.position.set(wx, 0, wz);
      rig.root.rotation.y = faceYaw;

      // Bounce / breath bob + forward run lean
      const strideBob = Math.abs(Math.sin(phase)) * 0.1 * moveFactor;
      const idleBreath = Math.sin(elapsedSec * 3.0) * 0.018 * (1 - moveFactor);
      rig.body.position.y = 0.54 + strideBob + idleBreath;
      rig.body.rotation.x = 0.16 * moveFactor + Math.sin(elapsedSec * 2.2) * 0.02 * (1 - moveFactor);
      rig.body.rotation.y = Math.sin(phase) * 0.09 * moveFactor;
      rig.body.rotation.z = Math.cos(phase) * 0.04 * moveFactor;

      // Head counter-stabilization
      rig.head.rotation.x = -0.1 * moveFactor;
      rig.head.rotation.y = Math.sin(phase * 0.5) * 0.04 * moveFactor;

      // Articulated legs & arms run cycle
      const legSwing = Math.sin(phase) * 0.78 * moveFactor;
      rig.leftLeg.rotation.x = legSwing;
      rig.rightLeg.rotation.x = -legSwing;

      rig.leftArm.rotation.x = -legSwing * 0.85 - 0.15 * moveFactor;
      rig.leftArm.rotation.z = 0.12 + Math.abs(Math.sin(phase)) * 0.08 * moveFactor;

      // Keep weapon arm braced forward slightly while swinging subtly
      rig.rightArm.rotation.x = -0.55 + Math.sin(phase) * 0.22 * moveFactor;
      rig.rightArm.rotation.z = -0.08;

      if (rig.spinPart) {
        if (id === 'kira') {
          rig.spinPart.rotation.z = elapsedSec * 10;
        } else {
          rig.spinPart.rotation.x = elapsedSec * 16;
        }
      }

      // Hit flash white emissive tint
      const flash = Math.max(0, Math.min(1, p.hitFlash > 0 ? Math.min(1, p.hitFlash * 8) : 0));
      if (flash > 0.01) {
        rig.bodyMat.emissive.setHex(0xffffff);
        rig.bodyMat.emissiveIntensity = flash * 1.15;
        rig.accentMat.emissive.setHex(0xffffff);
        rig.accentMat.emissiveIntensity = 1.4 + flash;
      } else {
        rig.bodyMat.emissive.setHex(0x000000);
        rig.bodyMat.emissiveIntensity = 0;
        rig.accentMat.emissive.setHex(rig.baseAccentEmissive);
        rig.accentMat.emissiveIntensity =
          rig.baseAccentIntensity + Math.sin(elapsedSec * (id === 'kira' ? 14 : 4)) * (id === 'kira' ? 0.55 : 0.18);
      }

      // Glowing combo / frenzy aura ring under survivor when comboTier >= 2
      if (p.comboTier >= 2) {
        this.comboGroup.visible = true;
        this.comboGroup.position.set(wx, 0.055, wz);
        if (p.comboTier === 2) {
          const pulse = 1 + Math.sin(elapsedSec * 5.2) * 0.08;
          this.comboGroup.scale.setScalar(pulse);
          this.comboOuterMat.color.setHex(0xf59e0b);
          this.comboOuterMat.opacity = 0.45 + Math.sin(elapsedSec * 5.2) * 0.14;
          this.comboInnerMat.color.setHex(0xfbbf24);
          this.comboInnerMat.opacity = 0.32 + Math.sin(elapsedSec * 4.5) * 0.12;
          this.comboInnerRing.rotation.z = elapsedSec * 1.4;
        } else {
          // Tier 3: pulsing golden-crimson frenzy aura
          const pulse = 1.12 + Math.sin(elapsedSec * 9.5) * 0.14;
          const colorMix = 0.5 + 0.5 * Math.sin(elapsedSec * 7.5);
          this.comboGroup.scale.setScalar(pulse);
          this.comboOuterMat.color.setHex(0xef4444).lerp(this.tmpColor.setHex(0xfacc15), colorMix);
          this.comboOuterMat.opacity = 0.62 + Math.sin(elapsedSec * 9.5) * 0.2;
          this.comboInnerMat.color.setHex(0xfde047).lerp(this.tmpColor.setHex(0xdc2626), colorMix);
          this.comboInnerMat.opacity = 0.5 + Math.cos(elapsedSec * 8.5) * 0.18;
          this.comboInnerRing.rotation.z = elapsedSec * 3.4;
        }
      } else {
        this.comboGroup.visible = false;
      }
    }
  }

  private updateEnemies(
    state: RenderState,
    elapsedSec: number,
    lights?: ActionLightAllocator
  ): void {
    for (const type of ZOMBIE_TYPES) {
      this.zombieCounts[type] = 0;
    }

    let butcherIdx = 0;
    let patientZeroIdx = 0;
    const px = state.player.x;
    const py = state.player.y;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      if (e.type === 'butcher_boss') {
        if (butcherIdx < this.butcherPool.length) {
          this.updateBossRig(
            this.butcherPool[butcherIdx],
            e,
            elapsedSec,
            px,
            py,
            false,
            lights
          );
          butcherIdx++;
        }
        continue;
      }

      if (e.type === 'patient_zero') {
        if (patientZeroIdx < this.patientZeroPool.length) {
          this.updateBossRig(
            this.patientZeroPool[patientZeroIdx],
            e,
            elapsedSec,
            px,
            py,
            true,
            lights
          );
          patientZeroIdx++;
        }
        continue;
      }

      const type = e.type as ZombieArchetype;
      const idx = this.zombieCounts[type];
      if (idx >= ZOMBIE_CAPACITY) continue;
      this.zombieCounts[type] = idx + 1;

      const wx = toWorldX(e.x);
      const wz = toWorldZ(e.y);
      const speedSq = e.vx * e.vx + e.vy * e.vy;
      const yaw =
        speedSq > 1
          ? Math.atan2(e.vx, e.vy)
          : Math.atan2(px - e.x, py - e.y);

      const frozen = e.freezeTimer > 0;
      const phase = e.walkAnim;
      const stride = Math.sin(phase);
      const absStride = Math.abs(stride);

      let bob = absStride * 0.08;
      let roll = stride * 0.09;
      let pitch = 0.08;
      let sx = 1;
      let sy = 1;
      let sz = 1;

      if (type === 'runner') {
        bob = absStride * 0.14;
        roll = stride * 0.12;
        pitch = 0.24;
      } else if (type === 'brute') {
        bob = absStride * 0.11;
        roll = stride * 0.08;
        pitch = 0.06;
      } else if (type === 'spitter') {
        bob = absStride * 0.06;
        pitch = 0.12 + Math.sin(elapsedSec * 5 + e.uid) * 0.04;
      } else if (type === 'bloater') {
        bob = absStride * 0.06;
        roll = stride * 0.11;
        const pulse = 1 + Math.sin(elapsedSec * 4.5 + e.uid) * 0.065;
        sx = pulse;
        sz = pulse;
        sy = 2 - pulse;
      } else if (type === 'hound') {
        bob = absStride * 0.12;
        roll = stride * 0.06;
        pitch = Math.cos(phase) * 0.16;
      } else if (type === 'stalker') {
        bob = absStride * 0.1;
        roll = stride * 0.14;
        pitch = 0.3 + Math.sin(phase * 2) * 0.06;
      } else if (type === 'necro') {
        bob = 0.09 + Math.sin(elapsedSec * 3.2 + e.uid) * 0.055;
        roll = Math.sin(elapsedSec * 2.1 + e.uid) * 0.07;
        pitch = 0.04 + Math.cos(elapsedSec * 2.4 + e.uid) * 0.04;
      }

      if (frozen) {
        bob = 0;
        roll = 0;
      }

      this.tmpPos.set(wx, bob, wz);
      this.tmpEuler.set(pitch, yaw, roll, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sx, sy, sz);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

      const mesh = this.zombieMeshes[type];
      mesh.setMatrixAt(idx, this.tmpMat);

      if (e.hitFlash > 0) {
        // Bright flash pop
        this.tmpColor.setRGB(2.4, 2.4, 2.4);
      } else if (frozen) {
        // Icy cyan tint
        this.tmpColor.setHex(0x67e8f9);
      } else {
        this.tmpColor.setHex(0xffffff);
      }
      mesh.setColorAt(idx, this.tmpColor);
    }

    for (const type of ZOMBIE_TYPES) {
      const mesh = this.zombieMeshes[type];
      mesh.count = this.zombieCounts[type];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    for (let i = butcherIdx; i < this.butcherPool.length; i++) {
      this.butcherPool[i].root.visible = false;
    }
    for (let i = patientZeroIdx; i < this.patientZeroPool.length; i++) {
      this.patientZeroPool[i].root.visible = false;
    }
  }

  private updateBossRig(
    rig: BossRig,
    e: EnemyEntity,
    elapsedSec: number,
    px: number,
    py: number,
    isPatientZero: boolean,
    lights?: ActionLightAllocator
  ): void {
    rig.root.visible = true;
    const wx = toWorldX(e.x);
    const wz = toWorldZ(e.y);
    const speedSq = e.vx * e.vx + e.vy * e.vy;
    const yaw =
      speedSq > 1 ? Math.atan2(e.vx, e.vy) : Math.atan2(px - e.x, py - e.y);

    rig.root.position.set(wx, 0, wz);
    rig.root.rotation.y = yaw;

    const frozen = e.freezeTimer > 0;
    const phase = frozen ? 0 : e.walkAnim;
    const stomp = Math.abs(Math.sin(phase));

    if (isPatientZero) {
      rig.body.position.y = 1.15 + stomp * 0.14;
      rig.body.rotation.x = 0.16 + Math.sin(elapsedSec * 2.5) * 0.03;
      rig.body.rotation.z = Math.sin(phase) * 0.05;
      rig.leftLeg.rotation.x = Math.sin(phase) * 0.45;
      rig.rightLeg.rotation.x = -Math.sin(phase) * 0.45;
      rig.leftArm.rotation.x = -0.35 + Math.sin(elapsedSec * 2.6 + e.uid) * 0.25;
      rig.rightArm.rotation.x = -0.55 + Math.sin(elapsedSec * 3.1 + e.uid) * 0.35;
      rig.halo.rotation.z = elapsedSec * 1.4;
      const corePulse = 1 + Math.sin(elapsedSec * 6.5) * 0.18;
      if (rig.coreMesh) rig.coreMesh.scale.setScalar(corePulse);
      const auraScale = 1 + Math.sin(elapsedSec * 3.8) * 0.12;
      rig.auraRing.scale.set(auraScale, auraScale, 1);
      rig.auraMat.opacity = 0.4 + Math.sin(elapsedSec * 3.8) * 0.18;

      if (lights) {
        lights.allocateActionLight(wx, 2.2, wz, 0xf43f5e, 14, 10);
      }
    } else {
      rig.body.position.y = 0.92 + stomp * 0.11;
      rig.body.rotation.x = 0.1;
      rig.body.rotation.z = Math.sin(phase) * 0.07;
      rig.leftLeg.rotation.x = Math.sin(phase) * 0.48;
      rig.rightLeg.rotation.x = -Math.sin(phase) * 0.48;
      rig.leftArm.rotation.x = -Math.sin(phase) * 0.3;
      // Big menacing cleaver chop swing
      rig.rightArm.rotation.x = -0.75 + Math.sin(elapsedSec * 3.6 + e.uid) * 0.55;
      rig.halo.rotation.y = elapsedSec * 1.8;
      rig.halo.position.y = 2.95 + Math.sin(elapsedSec * 3.5) * 0.08;
      const auraScale = 1 + Math.sin(elapsedSec * 4.0) * 0.1;
      rig.auraRing.scale.set(auraScale, auraScale, 1);
      rig.auraMat.opacity = 0.35 + Math.sin(elapsedSec * 4.0) * 0.16;

      if (lights) {
        lights.allocateActionLight(wx, 2.0, wz, 0xf59e0b, 10, 8.5);
      }
    }

    if (e.hitFlash > 0) {
      rig.bodyMat.emissive.setHex(0xffffff);
      rig.bodyMat.emissiveIntensity = 1.2;
      rig.accentMat.emissive.setHex(0xffffff);
      rig.accentMat.emissiveIntensity = 2.5;
    } else if (frozen) {
      rig.bodyMat.emissive.setHex(0x0ea5e9);
      rig.bodyMat.emissiveIntensity = 0.55;
      rig.accentMat.emissive.setHex(0x67e8f9);
      rig.accentMat.emissiveIntensity = 1.8;
    } else {
      rig.bodyMat.emissive.setHex(0x000000);
      rig.bodyMat.emissiveIntensity = 0;
      rig.accentMat.emissive.setHex(rig.baseAccentEmissive);
      rig.accentMat.emissiveIntensity =
        rig.baseAccentIntensity + Math.sin(elapsedSec * 5) * 0.35;
    }
  }

  private updatePickups(
    state: RenderState,
    elapsedSec: number,
    lights?: ActionLightAllocator
  ): void {
    const keys = Object.keys(PICKUP_CAPS) as Array<keyof typeof PICKUP_CAPS>;
    for (const k of keys) {
      this.pickupCounts[k] = 0;
    }

    let chestIdx = 0;

    for (let i = 0; i < state.pickups.length; i++) {
      const pk = state.pickups[i];
      const wx = toWorldX(pk.x);
      const wz = toWorldZ(pk.y);

      if (pk.type === 'chest') {
        if (chestIdx < this.chests.length) {
          const item = this.chests[chestIdx++];
          item.root.visible = true;
          item.root.position.set(wx, 0, wz);
          item.chestBody.position.y = Math.sin(elapsedSec * 2.8 + pk.bobPhase) * 0.04;
          item.chestBody.rotation.y = Math.sin(elapsedSec * 1.4 + pk.bobPhase) * 0.08;
          const pulse = 0.18 + Math.sin(elapsedSec * 4.2 + pk.bobPhase) * 0.07;
          item.beamMat.opacity = pulse;
          const ringScale = 1 + Math.sin(elapsedSec * 3.8 + pk.bobPhase) * 0.16;
          item.ring.scale.set(ringScale, ringScale, 1);
          item.seamMat.emissiveIntensity = 1.7 + Math.sin(elapsedSec * 5.0) * 0.45;
          if (lights && chestIdx <= 2) {
            lights.allocateActionLight(wx, 1.5, wz, 0xfbbf24, 12, 9);
          }
        }
        continue;
      }

      const key = pk.type as keyof typeof PICKUP_CAPS;
      const idx = this.pickupCounts[key];
      if (idx >= PICKUP_CAPS[key]) continue;
      this.pickupCounts[key] = idx + 1;

      const bob = Math.sin(elapsedSec * 4.0 + pk.bobPhase) * 0.09;
      let y = 0.36 + bob;
      let rx = 0;
      let ry = elapsedSec * 2.5 + pk.bobPhase;
      let rz = 0;
      let scale = 1;

      if (key === 'xp_small' || key === 'xp_medium' || key === 'xp_large' || key === 'xp_mega') {
        y = 0.34 + bob;
        rx = 0.25;
        ry = elapsedSec * 3.1 + pk.bobPhase;
        rz = Math.sin(elapsedSec * 2 + pk.bobPhase) * 0.2;
        if (key === 'xp_mega') {
          scale = 1 + Math.sin(elapsedSec * 6 + pk.bobPhase) * 0.1;
          y = 0.48 + bob;
        }
      } else if (key === 'scrap') {
        y = 0.32 + bob * 0.8;
        ry = elapsedSec * 3.6 + pk.bobPhase;
        rx = 0.4;
      } else if (key === 'medkit') {
        y = 0.32 + bob * 0.7;
        ry = elapsedSec * 1.4 + pk.bobPhase;
      } else if (key === 'magnet_vac' || key === 'emp_bomb' || key === 'cryo_grenade') {
        y = 0.48 + bob;
        ry = elapsedSec * 2.4 + pk.bobPhase;
        scale = 1.05 + Math.sin(elapsedSec * 5 + pk.bobPhase) * 0.06;
      }

      this.tmpPos.set(wx, y, wz);
      this.tmpEuler.set(rx, ry, rz, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(scale, scale, scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

      const mesh = this.pickupMeshes[key];
      mesh.setMatrixAt(idx, this.tmpMat);
      this.tmpColor.setHex(0xffffff);
      mesh.setColorAt(idx, this.tmpColor);
    }

    for (const k of keys) {
      const mesh = this.pickupMeshes[k];
      mesh.count = this.pickupCounts[k];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    for (let i = chestIdx; i < this.chests.length; i++) {
      this.chests[i].root.visible = false;
    }
  }

  private updateBarrels(state: RenderState, elapsedSec: number): void {
    let bIdx = 0;
    let cIdx = 0;

    for (let i = 0; i < state.barrels.length; i++) {
      const b = state.barrels[i];
      const wx = toWorldX(b.x);
      const wz = toWorldZ(b.y);
      const shake = b.hitFlash > 0 ? Math.sin(elapsedSec * 80) * 0.06 : 0;
      const flashScale = b.hitFlash > 0 ? 1.06 : 1;

      this.tmpPos.set(wx + shake, 0, wz);
      this.tmpEuler.set(0, (b.uid * 1.13) % (Math.PI * 2), 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(flashScale, 1, flashScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

      if (b.hitFlash > 0) {
        this.tmpColor.setRGB(2.4, 2.4, 2.4);
      } else {
        this.tmpColor.setHex(0xffffff);
      }

      if (b.variant === 'barrel') {
        if (bIdx >= BARREL_CAPACITY) continue;
        this.barrelMesh.setMatrixAt(bIdx, this.tmpMat);
        this.barrelMesh.setColorAt(bIdx, this.tmpColor);
        bIdx++;
      } else {
        if (cIdx >= CRATE_CAPACITY) continue;
        this.crateMesh.setMatrixAt(cIdx, this.tmpMat);
        this.crateMesh.setColorAt(cIdx, this.tmpColor);
        cIdx++;
      }
    }

    this.barrelMesh.count = bIdx;
    this.barrelMesh.instanceMatrix.needsUpdate = true;
    if (this.barrelMesh.instanceColor) this.barrelMesh.instanceColor.needsUpdate = true;

    this.crateMesh.count = cIdx;
    this.crateMesh.instanceMatrix.needsUpdate = true;
    if (this.crateMesh.instanceColor) this.crateMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });

    this.scene.remove(this.root);
  }
}
