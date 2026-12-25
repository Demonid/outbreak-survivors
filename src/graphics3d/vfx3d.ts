// Three.js 3D VFX subsystem for Outbreak Survivors.
// Renders all weapon projectiles, enemy warning rings, bouncing 3D particles, and floor decals.

import * as THREE from 'three';
import type {
  DangerTelegraph,
  DashGhost,
  EnemyEntity,
  Particle,
  ProjectileEntity,
  RenderState,
  SupplyBeaconEntity,
} from '../game/types';
import {
  WORLD_SCALE,
  toWorldX,
  toWorldZ,
  type ActionLightAllocator,
} from './constants3d';

const MAX_PARTICLES = 400;
const MAX_DECALS = 260;
const MAX_BULLETS = 200;
const MAX_KNIVES = 160;
const MAX_FLAMES = 160;
const MAX_ACID = 64;
const MAX_BLOATERS = 48;

const POOL_SLASHES = 18;
const POOL_MOLOTOVS = 20;
const POOL_FIRE_ZONES = 24;
const POOL_SAWS = 28;
const POOL_AURAS = 6;
const POOL_LIGHTNINGS = 16;
const POOL_BOOMERANGS = 24;
const POOL_TURRETS = 16;
const POOL_RAIL_BEAMS = 16;
const POOL_GRENADES = 20;
const POOL_NUKES = 12;
const POOL_BOSS_RINGS = 6;
const POOL_TELE_CIRCLES = 16;
const POOL_TELE_LINES = 8;
const POOL_DASH_GHOSTS = 12;
const BEACON_SEGMENTS = 24;

const LIGHTNING_HEIGHT = 14;
const NUKE_LASER_HEIGHT = 18;
const BEACON_BEAM_HEIGHT = 16;
const LEVELUP_BEAM_HEIGHT = 20;
const LIGHTNING_SEGMENTS = 9;
const PARTICLE_GRAVITY = 14.0;

interface SlashRig {
  group: THREE.Group;
  outer: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  edge: THREE.Mesh;
  edgeMat: THREE.MeshBasicMaterial;
}

interface MolotovRig {
  group: THREE.Group;
  bottlePivot: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  flame: THREE.Mesh;
  flameMat: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
}

interface FireZoneRig {
  group: THREE.Group;
  scorch: THREE.Mesh;
  scorchMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  flames: THREE.Mesh[];
  flameMats: THREE.MeshBasicMaterial[];
  coreFlame: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

interface SawRig {
  group: THREE.Group;
  bladePivot: THREE.Group;
  bladeMat: THREE.MeshStandardMaterial;
  hubMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface AuraRig {
  group: THREE.Group;
  domeMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  waveRing: THREE.Mesh;
  waveRingMat: THREE.MeshBasicMaterial;
}

interface LightningRig {
  group: THREE.Group;
  coreSegs: THREE.Mesh[];
  glowSegs: THREE.Mesh[];
  branchSegs: THREE.Mesh[];
  coreMat: THREE.MeshBasicMaterial;
  glowMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  flash: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
}

interface BossRingRig {
  group: THREE.Group;
  innerMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  arcGroup: THREE.Group;
  arcMat: THREE.MeshBasicMaterial;
}

interface BoomerangRig {
  group: THREE.Group;
  spinPivot: THREE.Group;
  metalMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.MeshBasicMaterial;
  auraMat: THREE.MeshBasicMaterial;
}

interface TurretRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  turretHead: THREE.Group;
  lensMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  barrelMat: THREE.MeshStandardMaterial;
}

interface RailBeamRig {
  group: THREE.Group;
  core: THREE.Mesh;
  glow: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  glowMat: THREE.MeshBasicMaterial;
  muzzle: THREE.Mesh;
  impact: THREE.Mesh;
}

interface GrenadeRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  fuseMat: THREE.MeshBasicMaterial;
  fuseGlow: THREE.Mesh;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  targetRing: THREE.Mesh;
  targetRingMat: THREE.MeshBasicMaterial;
}

interface NukeRig {
  group: THREE.Group;
  laserCore: THREE.Mesh;
  laserGlow: THREE.Mesh;
  laserCoreMat: THREE.MeshBasicMaterial;
  laserGlowMat: THREE.MeshBasicMaterial;
  dome: THREE.Mesh;
  domeMat: THREE.MeshBasicMaterial;
  innerDome: THREE.Mesh;
  innerDomeMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface BeaconRig {
  group: THREE.Group;
  beamCore: THREE.Mesh;
  beamOuter: THREE.Mesh;
  beamCoreMat: THREE.MeshBasicMaterial;
  beamOuterMat: THREE.MeshBasicMaterial;
  holoCage: THREE.Mesh;
  holoCageMat: THREE.MeshBasicMaterial;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshBasicMaterial;
  captureRing: THREE.Mesh;
  captureRingMat: THREE.MeshBasicMaterial;
  captureFill: THREE.Mesh;
  captureFillMat: THREE.MeshBasicMaterial;
  progressSegs: THREE.InstancedMesh;
}

interface TelegraphCircleRig {
  group: THREE.Group;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerWave: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
}

interface TelegraphLineRig {
  group: THREE.Group;
  strip: THREE.Mesh;
  stripMat: THREE.MeshBasicMaterial;
  edgeL: THREE.Mesh;
  edgeR: THREE.Mesh;
  edgeMat: THREE.MeshBasicMaterial;
}

interface DashGhostRig {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
}

interface LevelUpBeamRig {
  group: THREE.Group;
  core: THREE.Mesh;
  outer: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface ParticleMeta {
  y0: number;
  vUp: number;
  spinX: number;
  spinY: number;
  spinZ: number;
}

function initInstanceColor(mesh: THREE.InstancedMesh, capacity: number): void {
  const arr = new Float32Array(capacity * 3);
  arr.fill(1);
  const attr = new THREE.InstancedBufferAttribute(arr, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = attr;
}

function configureDynamicInstanced(mesh: THREE.InstancedMesh, capacity: number): void {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  initInstanceColor(mesh, capacity);
  mesh.count = 0;
}

/** Builds a horizontal crescent ribbon mesh on the XZ plane centered at origin, opening along +X. */
function buildArcRibbonGeometry(
  innerR: number,
  outerR: number,
  arcSpan: number,
  segments: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = -arcSpan * 0.5 + t * arcSpan;
    // Taper smoothly to sharp points at the start and end of the crescent
    const taper = Math.sin(t * Math.PI);
    const mid = (innerR + outerR) * 0.5;
    const halfW = (outerR - innerR) * 0.5 * (0.18 + 0.82 * taper);
    const rIn = mid - halfW;
    const rOut = mid + halfW;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);

    positions.push(cos * rIn, 0, sin * rIn);
    uvs.push(t, 0);
    positions.push(cos * rOut, 0, sin * rOut);
    uvs.push(t, 1);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a 3D toothed circular sawblade lying flat in the XZ plane. */
function buildSawbladeGeometry(outerR: number, teeth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const totalPts = teeth * 2;
  for (let i = 0; i < totalPts; i++) {
    const t = i / totalPts;
    const ang = t * Math.PI * 2;
    const isTip = i % 2 === 0;
    // Slight directional hook on each saw tooth
    const toothAng = isTip ? ang + 0.08 : ang;
    const r = isTip ? outerR : outerR * 0.68;
    const px = Math.cos(toothAng) * r;
    const py = Math.sin(toothAng) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, outerR * 0.22, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
    curveSegments: 8,
  });
  // Lay flat on XZ plane centered at y = 0
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -0.04, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a low-poly flying dagger pointing along +X. */
function buildKnifeGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Blade tip (+X) to mid diamond
    // Top face left/right
    0.52, 0, 0,   -0.18, 0.04, -0.14,  -0.18, 0.06, 0,
    0.52, 0, 0,   -0.18, 0.06, 0,      -0.18, 0.04, 0.14,
    // Bottom face left/right
    0.52, 0, 0,   -0.18, -0.06, 0,     -0.18, -0.04, -0.14,
    0.52, 0, 0,   -0.18, -0.04, 0.14,  -0.18, -0.06, 0,
    // Guard & handle back
    -0.18, 0.06, 0,  -0.18, 0.04, -0.14,  -0.28, 0.04, -0.14,
    -0.18, 0.06, 0,  -0.28, 0.04, -0.14,  -0.28, 0.04, 0.14,
    -0.18, 0.06, 0,  -0.28, 0.04, 0.14,   -0.18, 0.04, 0.14,
    -0.18, -0.06, 0, -0.28, -0.04, 0.14,  -0.28, -0.04, -0.14,
    -0.18, -0.06, 0, -0.28, -0.04, -0.14, -0.18, -0.04, -0.14,
    -0.18, -0.06, 0, -0.18, 0.04, 0.14,   -0.28, -0.04, 0.14,
    // Simple tapered tang/handle
    -0.24, 0.04, -0.06, -0.48, 0.03, -0.04, -0.48, 0.03, 0.04,
    -0.24, 0.04, -0.06, -0.48, 0.03, 0.04,  -0.24, 0.04, 0.06,
    -0.24, -0.04, -0.06, -0.48, -0.03, 0.04, -0.48, -0.03, -0.04,
    -0.24, -0.04, -0.06, -0.24, -0.04, 0.06, -0.48, -0.03, 0.04,
    -0.24, 0.04, 0.06, -0.48, 0.03, 0.04, -0.48, -0.03, 0.04,
    -0.24, 0.04, 0.06, -0.48, -0.03, 0.04, -0.24, -0.04, 0.06,
    -0.24, 0.04, -0.06, -0.48, -0.03, -0.04, -0.48, 0.03, -0.04,
    -0.24, 0.04, -0.06, -0.24, -0.04, -0.06, -0.48, -0.03, -0.04,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Deterministic pseudo-random in [-1, 1] */
function hashSigned(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

export class Vfx3D {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();

  // Tracked disposables
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Instanced VFX
  private readonly bulletCoreMesh: THREE.InstancedMesh;
  private readonly bulletGlowMesh: THREE.InstancedMesh;
  private readonly knifeMesh: THREE.InstancedMesh;
  private readonly knifeTrailMesh: THREE.InstancedMesh;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly flameCoreMesh: THREE.InstancedMesh;
  private readonly acidCoreMesh: THREE.InstancedMesh;
  private readonly acidHaloMesh: THREE.InstancedMesh;
  private readonly bloaterRingMesh: THREE.InstancedMesh;
  private readonly bloaterFillMesh: THREE.InstancedMesh;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly decalMesh: THREE.InstancedMesh;

  // Dynamic pooled rigs
  private readonly slashPool: SlashRig[] = [];
  private readonly molotovPool: MolotovRig[] = [];
  private readonly fireZonePool: FireZoneRig[] = [];
  private readonly sawPool: SawRig[] = [];
  private readonly auraPool: AuraRig[] = [];
  private readonly lightningPool: LightningRig[] = [];
  private readonly boomerangPool: BoomerangRig[] = [];
  private readonly turretPool: TurretRig[] = [];
  private readonly railBeamPool: RailBeamRig[] = [];
  private readonly grenadePool: GrenadeRig[] = [];
  private readonly nukePool: NukeRig[] = [];
  private readonly bossRingPool: BossRingRig[] = [];
  private readonly teleCirclePool: TelegraphCircleRig[] = [];
  private readonly teleLinePool: TelegraphLineRig[] = [];
  private readonly dashGhostPool: DashGhostRig[] = [];
  private readonly beaconRig: BeaconRig;
  private readonly levelUpBeam: LevelUpBeamRig;

  // Per-particle 3D launch state
  private readonly particleMeta = new WeakMap<Particle, ParticleMeta>();

  // Scratch math objects (zero per-frame allocations)
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  // Reusable light request buffers
  private readonly nukeLightList: ProjectileEntity[] = [];
  private readonly lightningLightList: ProjectileEntity[] = [];
  private readonly fireLightList: ProjectileEntity[] = [];
  private readonly bossLightList: EnemyEntity[] = [];
  private flameLightSample: ProjectileEntity | null = null;
  private beaconLightTarget: SupplyBeaconEntity | null = null;
  private levelUpFlashAmount = 0;
  private playerWorldX = 0;
  private playerWorldZ = 0;

  // Color constants
  private readonly colWhite = new THREE.Color(0xffffff);
  private readonly colSlashSteel = new THREE.Color(0xe2e8f0);
  private readonly colSlashBlood = new THREE.Color(0xef4444);
  private readonly colSlashBloodEdge = new THREE.Color(0xfde047);
  private readonly colBullet = new THREE.Color(0xfbbf24);
  private readonly colBulletVec = new THREE.Color(0xfde047);
  private readonly colPellet = new THREE.Color(0xf59e0b);
  private readonly colShrapnel = new THREE.Color(0xf97316);
  private readonly colKnife = new THREE.Color(0xe2e8f0);
  private readonly colNeedle = new THREE.Color(0x7dd3fc);
  private readonly colFireOuter = new THREE.Color(0xf97316);
  private readonly colFireMid = new THREE.Color(0xfbbf24);
  private readonly colFireCore = new THREE.Color(0xfef08a);
  private readonly colNapalmOuter = new THREE.Color(0x0284c7);
  private readonly colNapalmMid = new THREE.Color(0x38bdf8);
  private readonly colNapalmCore = new THREE.Color(0xe0f2fe);
  private readonly colAcidCore = new THREE.Color(0xa3e635);
  private readonly colAcidHalo = new THREE.Color(0x65a30d);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'vfx-3d-root';
    this.scene.add(this.root);

    // --- Shared geometries ---
    const bulletCoreGeo = this.trackGeo(new THREE.BoxGeometry(1, 0.085, 0.085));
    const bulletGlowGeo = this.trackGeo(new THREE.BoxGeometry(1, 0.2, 0.2));
    const knifeGeo = this.trackGeo(buildKnifeGeometry());
    const knifeTrailGeo = this.trackGeo(new THREE.BoxGeometry(1, 0.04, 0.14));
    const flamePuffGeo = this.trackGeo(new THREE.IcosahedronGeometry(1, 0));
    const acidGeo = this.trackGeo(new THREE.IcosahedronGeometry(1, 1));
    const unitCircleGeo = this.trackGeo(new THREE.CircleGeometry(1, 18));
    unitCircleGeo.rotateX(-Math.PI * 0.5);
    const bloaterRingGeo = this.trackGeo(new THREE.RingGeometry(0.84, 1.0, 28));
    bloaterRingGeo.rotateX(-Math.PI * 0.5);
    const particleGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));

    const slashOuterGeo = this.trackGeo(buildArcRibbonGeometry(0.54, 1.0, Math.PI * 0.96, 20));
    const slashEdgeGeo = this.trackGeo(buildArcRibbonGeometry(0.86, 1.04, Math.PI * 0.88, 20));

    const bottleBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.44, 8));
    const bottleNeckGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 0.18, 7));
    const wickFlameGeo = this.trackGeo(new THREE.ConeGeometry(0.11, 0.34, 6));
    const shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.28, 12));
    shadowGeo.rotateX(-Math.PI * 0.5);

    const flameConeGeo = this.trackGeo(new THREE.ConeGeometry(0.36, 1.3, 5));
    flameConeGeo.translate(0, 0.65, 0);
    const fireRingGeo = this.trackGeo(new THREE.RingGeometry(0.84, 1.02, 28));
    fireRingGeo.rotateX(-Math.PI * 0.5);

    const sawGeo = this.trackGeo(buildSawbladeGeometry(1.0, 10));
    const sawHubGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.13, 10));
    const sawGlowRingGeo = this.trackGeo(new THREE.RingGeometry(0.95, 1.24, 28));
    sawGlowRingGeo.rotateX(-Math.PI * 0.5);

    const auraDomeGeo = this.trackGeo(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const auraOuterRingGeo = this.trackGeo(new THREE.RingGeometry(0.93, 1.01, 48));
    auraOuterRingGeo.rotateX(-Math.PI * 0.5);
    const auraWaveRingGeo = this.trackGeo(new THREE.RingGeometry(0.88, 0.96, 40));
    auraWaveRingGeo.rotateX(-Math.PI * 0.5);

    const boltSegGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const boltRingGeo = this.trackGeo(new THREE.RingGeometry(0.76, 1.0, 28));
    boltRingGeo.rotateX(-Math.PI * 0.5);

    const bossOuterGeo = this.trackGeo(new THREE.RingGeometry(0.88, 1.02, 36));
    bossOuterGeo.rotateX(-Math.PI * 0.5);
    const bossArcGeo = this.trackGeo(new THREE.RingGeometry(1.08, 1.18, 10, 1, 0, Math.PI * 0.34));
    bossArcGeo.rotateX(-Math.PI * 0.5);

    // Expansion geometries
    const boomRingGeo = this.trackGeo(new THREE.TorusGeometry(0.76, 0.085, 6, 18));
    boomRingGeo.rotateX(Math.PI * 0.5);
    const boomBladeGeo = this.trackGeo(new THREE.BoxGeometry(0.52, 0.05, 0.18));
    const boomEdgeGeo = this.trackGeo(new THREE.RingGeometry(0.68, 1.04, 24));
    boomEdgeGeo.rotateX(-Math.PI * 0.5);

    const turretChassisGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 0.24, 6));
    const turretCapGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.22, 0.32));
    const turretBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.52, 6));
    turretBarrelGeo.rotateZ(-Math.PI * 0.5);
    const turretFinGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.68));
    const turretLensGeo = this.trackGeo(new THREE.SphereGeometry(0.095, 8, 8));
    const turretHaloGeo = this.trackGeo(new THREE.RingGeometry(0.32, 0.44, 18));
    turretHaloGeo.rotateX(-Math.PI * 0.5);

    const railCylGeo = this.trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true));
    railCylGeo.rotateZ(-Math.PI * 0.5);
    const railFlareGeo = this.trackGeo(new THREE.SphereGeometry(1, 10, 8));

    const grenadeBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 8));
    const grenadeCollarGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.1, 8));
    const grenadeSpoonGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.24, 0.08));
    const grenadeFuseGeo = this.trackGeo(new THREE.SphereGeometry(0.075, 8, 8));
    const grenadeTargetGeo = this.trackGeo(new THREE.RingGeometry(0.86, 1.0, 28));
    grenadeTargetGeo.rotateX(-Math.PI * 0.5);

    const nukeLaserGeo = this.trackGeo(new THREE.CylinderGeometry(1, 1, NUKE_LASER_HEIGHT, 10, 1, true));
    nukeLaserGeo.translate(0, NUKE_LASER_HEIGHT * 0.5, 0);
    const nukeDomeGeo = this.trackGeo(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const nukeRingGeo = this.trackGeo(new THREE.RingGeometry(0.82, 1.02, 36));
    nukeRingGeo.rotateX(-Math.PI * 0.5);

    // --- Instanced meshes ---
    const bulletCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const bulletGlowMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.bulletCoreMesh = new THREE.InstancedMesh(bulletCoreGeo, bulletCoreMat, MAX_BULLETS);
    this.bulletGlowMesh = new THREE.InstancedMesh(bulletGlowGeo, bulletGlowMat, MAX_BULLETS);
    configureDynamicInstanced(this.bulletCoreMesh, MAX_BULLETS);
    configureDynamicInstanced(this.bulletGlowMesh, MAX_BULLETS);
    this.root.add(this.bulletGlowMesh, this.bulletCoreMesh);

    const knifeMat = this.trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.85,
      roughness: 0.2,
      emissive: 0x334155,
      emissiveIntensity: 0.35,
    }));
    const knifeTrailMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.knifeMesh = new THREE.InstancedMesh(knifeGeo, knifeMat, MAX_KNIVES);
    this.knifeTrailMesh = new THREE.InstancedMesh(knifeTrailGeo, knifeTrailMat, MAX_KNIVES);
    configureDynamicInstanced(this.knifeMesh, MAX_KNIVES);
    configureDynamicInstanced(this.knifeTrailMesh, MAX_KNIVES);
    this.root.add(this.knifeTrailMesh, this.knifeMesh);

    const flameMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const flameCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.flameMesh = new THREE.InstancedMesh(flamePuffGeo, flameMat, MAX_FLAMES);
    this.flameCoreMesh = new THREE.InstancedMesh(flamePuffGeo, flameCoreMat, MAX_FLAMES);
    configureDynamicInstanced(this.flameMesh, MAX_FLAMES);
    configureDynamicInstanced(this.flameCoreMesh, MAX_FLAMES);
    this.root.add(this.flameMesh, this.flameCoreMesh);

    const acidCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }));
    const acidHaloMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.acidCoreMesh = new THREE.InstancedMesh(acidGeo, acidCoreMat, MAX_ACID);
    this.acidHaloMesh = new THREE.InstancedMesh(acidGeo, acidHaloMat, MAX_ACID);
    configureDynamicInstanced(this.acidCoreMesh, MAX_ACID);
    configureDynamicInstanced(this.acidHaloMesh, MAX_ACID);
    this.root.add(this.acidHaloMesh, this.acidCoreMesh);

    const bloaterRingMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const bloaterFillMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x65a30d,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    this.bloaterRingMesh = new THREE.InstancedMesh(bloaterRingGeo, bloaterRingMat, MAX_BLOATERS);
    this.bloaterFillMesh = new THREE.InstancedMesh(unitCircleGeo, bloaterFillMat, MAX_BLOATERS);
    configureDynamicInstanced(this.bloaterRingMesh, MAX_BLOATERS);
    configureDynamicInstanced(this.bloaterFillMesh, MAX_BLOATERS);
    this.root.add(this.bloaterFillMesh, this.bloaterRingMesh);

    const particleMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }));
    this.particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
    configureDynamicInstanced(this.particleMesh, MAX_PARTICLES);
    this.root.add(this.particleMesh);

    const decalMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }));
    this.decalMesh = new THREE.InstancedMesh(unitCircleGeo, decalMat, MAX_DECALS);
    configureDynamicInstanced(this.decalMesh, MAX_DECALS);
    this.decalMesh.renderOrder = 1;
    this.root.add(this.decalMesh);

    // --- Pooled complex rigs ---
    for (let i = 0; i < POOL_SLASHES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const outerMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const edgeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const outer = new THREE.Mesh(slashOuterGeo, outerMat);
      outer.frustumCulled = false;
      const edge = new THREE.Mesh(slashEdgeGeo, edgeMat);
      edge.position.y = 0.03;
      edge.frustumCulled = false;
      group.add(outer, edge);
      this.root.add(group);
      this.slashPool.push({ group, outer, outerMat, edge, edgeMat });
    }

    const ragMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
    for (let i = 0; i < POOL_MOLOTOVS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const bottlePivot = new THREE.Group();
      const bodyMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0x4d7c0f,
        roughness: 0.25,
        metalness: 0.1,
        emissive: 0x1a2e05,
        emissiveIntensity: 0.5,
      }));
      const body = new THREE.Mesh(bottleBodyGeo, bodyMat);
      const neck = new THREE.Mesh(bottleNeckGeo, bodyMat);
      neck.position.y = 0.28;
      const flameMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfde047,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }));
      const flame = new THREE.Mesh(wickFlameGeo, flameMat);
      flame.position.y = 0.48;
      const rag = new THREE.Mesh(wickFlameGeo, ragMat);
      rag.scale.set(0.55, 0.45, 0.55);
      rag.position.y = 0.36;
      bottlePivot.add(body, neck, rag, flame);
      bottlePivot.frustumCulled = false;

      const shadowMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }));
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.y = 0.03;

      group.add(bottlePivot, shadow);
      this.root.add(group);
      this.molotovPool.push({ group, bottlePivot, bodyMat, flame, flameMat, shadow, shadowMat });
    }

    for (let i = 0; i < POOL_FIRE_ZONES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const scorchMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const scorch = new THREE.Mesh(unitCircleGeo, scorchMat);
      scorch.position.y = 0.035;

      const ringMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const ring = new THREE.Mesh(fireRingGeo, ringMat);
      ring.position.y = 0.045;

      const flames: THREE.Mesh[] = [];
      const flameMats: THREE.MeshBasicMaterial[] = [];
      for (let f = 0; f < 6; f++) {
        const fMat = this.trackMat(new THREE.MeshBasicMaterial({
          color: f % 2 === 0 ? 0xf97316 : 0xfbbf24,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }));
        const cone = new THREE.Mesh(flameConeGeo, fMat);
        cone.frustumCulled = false;
        group.add(cone);
        flames.push(cone);
        flameMats.push(fMat);
      }
      const coreMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const coreFlame = new THREE.Mesh(flameConeGeo, coreMat);
      coreFlame.frustumCulled = false;
      group.add(scorch, ring, coreFlame);
      this.root.add(group);
      this.fireZonePool.push({ group, scorch, scorchMat, ring, ringMat, flames, flameMats, coreFlame, coreMat });
    }

    for (let i = 0; i < POOL_SAWS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const bladePivot = new THREE.Group();
      const bladeMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        metalness: 0.9,
        roughness: 0.18,
        emissive: 0x000000,
        emissiveIntensity: 0,
      }));
      const hubMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.65,
        roughness: 0.35,
      }));
      const blade = new THREE.Mesh(sawGeo, bladeMat);
      const hub = new THREE.Mesh(sawHubGeo, hubMat);
      bladePivot.add(blade, hub);
      bladePivot.frustumCulled = false;

      const ringMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const ring = new THREE.Mesh(sawGlowRingGeo, ringMat);
      ring.visible = false;
      group.add(bladePivot, ring);
      this.root.add(group);
      this.sawPool.push({ group, bladePivot, bladeMat, hubMat, ring, ringMat });
    }

    for (let i = 0; i < POOL_AURAS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const domeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x84cc16,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const dome = new THREE.Mesh(auraDomeGeo, domeMat);
      dome.frustumCulled = false;

      const outerRingMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xa3e635,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const outerRing = new THREE.Mesh(auraOuterRingGeo, outerRingMat);
      outerRing.position.y = 0.055;

      const waveRingMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xa3e635,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const waveRing = new THREE.Mesh(auraWaveRingGeo, waveRingMat);
      waveRing.position.y = 0.06;

      group.add(dome, outerRing, waveRing);
      this.root.add(group);
      this.auraPool.push({ group, domeMat, outerRing, outerRingMat, waveRing, waveRingMat });
    }

    for (let i = 0; i < POOL_LIGHTNINGS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const coreMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf0f9ff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const glowMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));

      const coreSegs: THREE.Mesh[] = [];
      const glowSegs: THREE.Mesh[] = [];
      for (let s = 0; s < LIGHTNING_SEGMENTS; s++) {
        const cm = new THREE.Mesh(boltSegGeo, coreMat);
        const gm = new THREE.Mesh(boltSegGeo, glowMat);
        cm.frustumCulled = false;
        gm.frustumCulled = false;
        group.add(gm, cm);
        coreSegs.push(cm);
        glowSegs.push(gm);
      }

      const branchSegs: THREE.Mesh[] = [];
      for (let b = 0; b < 3; b++) {
        const bm = new THREE.Mesh(boltSegGeo, glowMat);
        bm.frustumCulled = false;
        group.add(bm);
        branchSegs.push(bm);
      }

      const ringMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const ring = new THREE.Mesh(boltRingGeo, ringMat);
      ring.position.y = 0.08;

      const flashMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const flash = new THREE.Mesh(unitCircleGeo, flashMat);
      flash.position.y = 0.07;

      group.add(ring, flash);
      this.root.add(group);
      this.lightningPool.push({
        group,
        coreSegs,
        glowSegs,
        branchSegs,
        coreMat,
        glowMat,
        ring,
        ringMat,
        flash,
        flashMat,
      });
    }

    for (let i = 0; i < POOL_BOSS_RINGS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const innerMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const inner = new THREE.Mesh(unitCircleGeo, innerMat);
      inner.position.y = 0.04;

      const outerMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const outerRing = new THREE.Mesh(bossOuterGeo, outerMat);
      outerRing.position.y = 0.05;

      const arcGroup = new THREE.Group();
      arcGroup.position.y = 0.058;
      const arcMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      for (let a = 0; a < 3; a++) {
        const arc = new THREE.Mesh(bossArcGeo, arcMat);
        arc.rotation.y = (a / 3) * Math.PI * 2;
        arcGroup.add(arc);
      }

      group.add(inner, outerRing, arcGroup);
      this.root.add(group);
      this.bossRingPool.push({ group, innerMat, outerRing, outerMat, arcGroup, arcMat });
    }

    // --- Expansion pooled rigs ---
    for (let i = 0; i < POOL_BOOMERANGS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const spinPivot = new THREE.Group();
      const metalMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.88,
        roughness: 0.2,
        emissive: 0x000000,
        emissiveIntensity: 0,
      }));
      const rim = new THREE.Mesh(boomRingGeo, metalMat);
      spinPivot.add(rim);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(boomBladeGeo, metalMat);
        const a = (b / 3) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82);
        blade.rotation.y = -a + 0.55;
        spinPivot.add(blade);
      }
      const edgeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const edge = new THREE.Mesh(boomEdgeGeo, edgeMat);
      edge.position.y = 0.02;
      const auraMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const aura = new THREE.Mesh(boomEdgeGeo, auraMat);
      aura.scale.setScalar(1.25);
      aura.position.y = -0.02;
      spinPivot.add(edge, aura);
      spinPivot.frustumCulled = false;
      group.add(spinPivot);
      this.root.add(group);
      this.boomerangPool.push({ group, spinPivot, metalMat, edgeMat, auraMat });
    }

    const turretShadowMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }));
    const turretDarkMat = this.trackMat(new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.65,
      roughness: 0.4,
    }));
    for (let i = 0; i < POOL_TURRETS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const bodyPivot = new THREE.Group();
      const chassis = new THREE.Mesh(turretChassisGeo, turretDarkMat);
      const fins = new THREE.Mesh(turretFinGeo, turretDarkMat);
      fins.position.y = -0.02;

      const turretHead = new THREE.Group();
      const barrelMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0x000000,
        emissiveIntensity: 0,
      }));
      const cap = new THREE.Mesh(turretCapGeo, turretDarkMat);
      cap.position.y = 0.14;
      const barrel = new THREE.Mesh(turretBarrelGeo, barrelMat);
      barrel.position.set(0.32, 0.12, 0);
      const lensMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
      const lens = new THREE.Mesh(turretLensGeo, lensMat);
      lens.position.set(0.2, 0.19, 0);
      turretHead.add(cap, barrel, lens);

      const haloMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const halo = new THREE.Mesh(turretHaloGeo, haloMat);
      halo.position.y = -0.18;

      bodyPivot.add(chassis, fins, turretHead, halo);
      bodyPivot.frustumCulled = false;

      const shadow = new THREE.Mesh(shadowGeo, turretShadowMat);
      shadow.position.y = 0.03;
      shadow.scale.setScalar(1.2);
      bodyPivot.position.y = 1.25;
      group.add(bodyPivot, shadow);
      this.root.add(group);
      this.turretPool.push({ group, bodyPivot, turretHead, lensMat, haloMat, barrelMat });
    }

    for (let i = 0; i < POOL_RAIL_BEAMS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const coreMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf0f9ff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const glowMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const core = new THREE.Mesh(railCylGeo, coreMat);
      const glow = new THREE.Mesh(railCylGeo, glowMat);
      const muzzle = new THREE.Mesh(railFlareGeo, coreMat);
      const impact = new THREE.Mesh(railFlareGeo, glowMat);
      core.frustumCulled = false;
      glow.frustumCulled = false;
      group.add(glow, core, muzzle, impact);
      this.root.add(group);
      this.railBeamPool.push({ group, core, glow, coreMat, glowMat, muzzle, impact });
    }

    const grenadeCapMat = this.trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.38,
    }));
    for (let i = 0; i < POOL_GRENADES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const bodyPivot = new THREE.Group();
      const bodyMat = this.trackMat(new THREE.MeshStandardMaterial({
        color: 0x3f6212,
        roughness: 0.55,
        metalness: 0.25,
      }));
      const body = new THREE.Mesh(grenadeBodyGeo, bodyMat);
      const collar = new THREE.Mesh(grenadeCollarGeo, grenadeCapMat);
      collar.position.y = 0.2;
      const spoon = new THREE.Mesh(grenadeSpoonGeo, grenadeCapMat);
      spoon.position.set(0.16, 0.08, 0);
      spoon.rotation.z = -0.25;
      const fuseMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
      }));
      const fuseGlow = new THREE.Mesh(grenadeFuseGeo, fuseMat);
      fuseGlow.position.y = 0.28;
      bodyPivot.add(body, collar, spoon, fuseGlow);
      bodyPivot.frustumCulled = false;

      const shadowMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }));
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.y = 0.03;

      const targetRingMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const targetRing = new THREE.Mesh(grenadeTargetGeo, targetRingMat);
      targetRing.position.y = 0.04;
      targetRing.visible = false;

      group.add(bodyPivot, shadow, targetRing);
      this.root.add(group);
      this.grenadePool.push({ group, bodyPivot, bodyMat, fuseMat, fuseGlow, shadow, shadowMat, targetRing, targetRingMat });
    }

    for (let i = 0; i < POOL_NUKES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const laserCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfecaca,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const laserGlowMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const laserCore = new THREE.Mesh(nukeLaserGeo, laserCoreMat);
      const laserGlow = new THREE.Mesh(nukeLaserGeo, laserGlowMat);
      laserCore.frustumCulled = false;
      laserGlow.frustumCulled = false;

      const domeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const dome = new THREE.Mesh(nukeDomeGeo, domeMat);
      dome.frustumCulled = false;

      const innerDomeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const innerDome = new THREE.Mesh(nukeDomeGeo, innerDomeMat);
      innerDome.frustumCulled = false;

      const ringMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const ring = new THREE.Mesh(nukeRingGeo, ringMat);
      ring.position.y = 0.08;

      group.add(laserGlow, laserCore, dome, innerDome, ring);
      this.root.add(group);
      this.nukePool.push({ group, laserCore, laserGlow, laserCoreMat, laserGlowMat, dome, domeMat, innerDome, innerDomeMat, ring, ringMat });
    }

    // --- Overhaul VFX: Supply Beacon, Telegraphs, Dash Ghosts, Level-Up Pillar ---
    const beaconBeamCoreGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.26, BEACON_BEAM_HEIGHT, 10, 1, true));
    beaconBeamCoreGeo.translate(0, BEACON_BEAM_HEIGHT * 0.5, 0);
    const beaconBeamOuterGeo = this.trackGeo(new THREE.CylinderGeometry(0.45, 0.72, BEACON_BEAM_HEIGHT, 12, 1, true));
    beaconBeamOuterGeo.translate(0, BEACON_BEAM_HEIGHT * 0.5, 0);
    const beaconCageGeo = this.trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 3.2, 6, 1, true));
    beaconCageGeo.translate(0, 1.8, 0);
    const beaconBaseGeo = this.trackGeo(new THREE.CylinderGeometry(0.55, 0.68, 0.28, 8));
    const beaconCrystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const beaconRingGeo = this.trackGeo(new THREE.RingGeometry(0.93, 1.0, 48));
    beaconRingGeo.rotateX(-Math.PI * 0.5);
    const beaconSegGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.04, 0.28));

    const beaconGroup = new THREE.Group();
    beaconGroup.visible = false;
    const beaconBaseMat = this.trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.36,
    }));
    const beaconBase = new THREE.Mesh(beaconBaseGeo, beaconBaseMat);
    beaconBase.position.y = 0.14;
    const crystalMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.95,
    }));
    const crystal = new THREE.Mesh(beaconCrystalGeo, crystalMat);
    crystal.position.y = 0.78;
    const beamCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const beamCore = new THREE.Mesh(beaconBeamCoreGeo, beamCoreMat);
    beamCore.frustumCulled = false;
    const beamOuterMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const beamOuter = new THREE.Mesh(beaconBeamOuterGeo, beamOuterMat);
    beamOuter.frustumCulled = false;
    const holoCageMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const holoCage = new THREE.Mesh(beaconCageGeo, holoCageMat);
    holoCage.frustumCulled = false;
    const captureRingMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const captureRing = new THREE.Mesh(beaconRingGeo, captureRingMat);
    captureRing.position.y = 0.045;
    const captureFillMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const captureFill = new THREE.Mesh(unitCircleGeo, captureFillMat);
    captureFill.position.y = 0.036;
    const progressSegMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const progressSegs = new THREE.InstancedMesh(beaconSegGeo, progressSegMat, BEACON_SEGMENTS);
    configureDynamicInstanced(progressSegs, BEACON_SEGMENTS);
    beaconGroup.add(beaconBase, crystal, beamOuter, beamCore, holoCage, captureFill, captureRing, progressSegs);
    this.root.add(beaconGroup);
    this.beaconRig = {
      group: beaconGroup,
      beamCore,
      beamOuter,
      beamCoreMat,
      beamOuterMat,
      holoCage,
      holoCageMat,
      crystal,
      crystalMat,
      captureRing,
      captureRingMat,
      captureFill,
      captureFillMat,
      progressSegs,
    };

    // Ground danger telegraphs (circles & boss dash lanes)
    const teleRingGeo = this.trackGeo(new THREE.RingGeometry(0.88, 1.0, 32));
    teleRingGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < POOL_TELE_CIRCLES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const fillMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const outerMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const innerMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const fill = new THREE.Mesh(unitCircleGeo, fillMat);
      fill.position.y = 0.036;
      const outerRing = new THREE.Mesh(teleRingGeo, outerMat);
      outerRing.position.y = 0.042;
      const innerWave = new THREE.Mesh(teleRingGeo, innerMat);
      innerWave.position.y = 0.046;
      group.add(fill, outerRing, innerWave);
      this.root.add(group);
      this.teleCirclePool.push({ group, fill, fillMat, outerRing, outerMat, innerWave, innerMat });
    }

    const teleStripGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    teleStripGeo.rotateX(-Math.PI * 0.5);
    teleStripGeo.translate(0.5, 0, 0);
    const teleEdgeGeo = this.trackGeo(new THREE.PlaneGeometry(1, 0.09));
    teleEdgeGeo.rotateX(-Math.PI * 0.5);
    teleEdgeGeo.translate(0.5, 0, 0);
    for (let i = 0; i < POOL_TELE_LINES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const stripMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const edgeMat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const strip = new THREE.Mesh(teleStripGeo, stripMat);
      strip.position.y = 0.04;
      const edgeL = new THREE.Mesh(teleEdgeGeo, edgeMat);
      edgeL.position.set(0, 0.044, -0.5);
      const edgeR = new THREE.Mesh(teleEdgeGeo, edgeMat);
      edgeR.position.set(0, 0.044, 0.5);
      group.add(strip, edgeL, edgeR);
      this.root.add(group);
      this.teleLinePool.push({ group, strip, stripMat, edgeL, edgeR, edgeMat });
    }

    // Translucent cyan/lime dash afterimage silhouettes
    const ghostTorsoGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.62, 0.28));
    const ghostHeadGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.32, 0.32));
    const ghostLegGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.48, 0.2));
    for (let i = 0; i < POOL_DASH_GHOSTS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const mat = this.trackMat(new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      const torso = new THREE.Mesh(ghostTorsoGeo, mat);
      torso.position.y = 0.78;
      const head = new THREE.Mesh(ghostHeadGeo, mat);
      head.position.y = 1.28;
      const legL = new THREE.Mesh(ghostLegGeo, mat);
      legL.position.set(-0.13, 0.26, 0.08);
      legL.rotation.x = 0.28;
      const legR = new THREE.Mesh(ghostLegGeo, mat);
      legR.position.set(0.13, 0.26, -0.08);
      legR.rotation.x = -0.28;
      group.add(torso, head, legL, legR);
      this.root.add(group);
      this.dashGhostPool.push({ group, mat });
    }

    // Level-Up skyward golden light pillar
    const levelCoreGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.46, LEVELUP_BEAM_HEIGHT, 12, 1, true));
    levelCoreGeo.translate(0, LEVELUP_BEAM_HEIGHT * 0.5, 0);
    const levelOuterGeo = this.trackGeo(new THREE.CylinderGeometry(0.85, 1.35, LEVELUP_BEAM_HEIGHT, 14, 1, true));
    levelOuterGeo.translate(0, LEVELUP_BEAM_HEIGHT * 0.5, 0);
    const levelRingGeo = this.trackGeo(new THREE.RingGeometry(0.76, 1.0, 36));
    levelRingGeo.rotateX(-Math.PI * 0.5);

    const lvlGroup = new THREE.Group();
    lvlGroup.visible = false;
    const lvlCoreMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const lvlOuterMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const lvlRingMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const lvlCore = new THREE.Mesh(levelCoreGeo, lvlCoreMat);
    const lvlOuter = new THREE.Mesh(levelOuterGeo, lvlOuterMat);
    const lvlRing = new THREE.Mesh(levelRingGeo, lvlRingMat);
    lvlRing.position.y = 0.06;
    lvlCore.frustumCulled = false;
    lvlOuter.frustumCulled = false;
    lvlGroup.add(lvlOuter, lvlCore, lvlRing);
    this.root.add(lvlGroup);
    this.levelUpBeam = {
      group: lvlGroup,
      core: lvlCore,
      outer: lvlOuter,
      coreMat: lvlCoreMat,
      outerMat: lvlOuterMat,
      ring: lvlRing,
      ringMat: lvlRingMat,
    };
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  public update(state: RenderState, elapsedSec: number, lights?: ActionLightAllocator): void {
    let slashCount = 0;
    let bulletCount = 0;
    let knifeCount = 0;
    let flameCount = 0;
    let acidCount = 0;
    let molotovCount = 0;
    let fireCount = 0;
    let sawCount = 0;
    let auraCount = 0;
    let lightningCount = 0;
    let boomerangCount = 0;
    let turretCount = 0;
    let railBeamCount = 0;
    let grenadeCount = 0;
    let nukeCount = 0;

    this.nukeLightList.length = 0;
    this.lightningLightList.length = 0;
    this.fireLightList.length = 0;
    this.bossLightList.length = 0;
    this.flameLightSample = null;
    this.beaconLightTarget = state.supplyBeacon && state.supplyBeacon.active && !state.supplyBeacon.completed
      ? state.supplyBeacon
      : null;
    this.levelUpFlashAmount = state.levelUpFlash || 0;
    this.playerWorldX = toWorldX(state.player.x);
    this.playerWorldZ = toWorldZ(state.player.y);

    const projectiles = state.projectiles;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      switch (p.kind) {
        case 'slash': {
          if (slashCount < POOL_SLASHES) {
            this.updateSlash(this.slashPool[slashCount++], p);
          }
          break;
        }
        case 'bullet':
        case 'pellet': {
          if (bulletCount < MAX_BULLETS) {
            this.writeBulletInstance(bulletCount++, p);
          }
          break;
        }
        case 'knife': {
          if (knifeCount < MAX_KNIVES) {
            this.writeKnifeInstance(knifeCount++, p);
          }
          break;
        }
        case 'molotov_bottle': {
          if (molotovCount < POOL_MOLOTOVS) {
            this.updateMolotov(this.molotovPool[molotovCount++], p, elapsedSec);
          }
          break;
        }
        case 'fire_zone': {
          if (fireCount < POOL_FIRE_ZONES) {
            this.updateFireZone(this.fireZonePool[fireCount++], p, elapsedSec);
          }
          this.fireLightList.push(p);
          break;
        }
        case 'saw': {
          if (sawCount < POOL_SAWS) {
            this.updateSaw(this.sawPool[sawCount++], p, elapsedSec);
          }
          break;
        }
        case 'aura_pulse': {
          if (auraCount < POOL_AURAS) {
            this.updateAura(this.auraPool[auraCount++], p, elapsedSec);
          }
          break;
        }
        case 'lightning': {
          if (lightningCount < POOL_LIGHTNINGS) {
            this.updateLightning(this.lightningPool[lightningCount++], p, elapsedSec);
          }
          this.lightningLightList.push(p);
          break;
        }
        case 'enemy_acid': {
          if (acidCount < MAX_ACID) {
            this.writeAcidInstance(acidCount++, p, elapsedSec);
          }
          break;
        }
        case 'flame': {
          if (flameCount < MAX_FLAMES) {
            this.writeFlameInstance(flameCount++, p, elapsedSec);
          }
          if (!this.flameLightSample) {
            this.flameLightSample = p;
          }
          break;
        }
        case 'boomerang': {
          if (boomerangCount < POOL_BOOMERANGS) {
            this.updateBoomerang(this.boomerangPool[boomerangCount++], p, elapsedSec);
          }
          break;
        }
        case 'turret_drone': {
          if (turretCount < POOL_TURRETS) {
            this.updateTurret(this.turretPool[turretCount++], p, elapsedSec);
          }
          break;
        }
        case 'rail_beam': {
          if (railBeamCount < POOL_RAIL_BEAMS) {
            this.updateRailBeam(this.railBeamPool[railBeamCount++], p);
          }
          break;
        }
        case 'grenade': {
          if (grenadeCount < POOL_GRENADES) {
            this.updateGrenade(this.grenadePool[grenadeCount++], p, elapsedSec);
          }
          break;
        }
        case 'nuke_strike': {
          if (nukeCount < POOL_NUKES) {
            this.updateNukeStrike(this.nukePool[nukeCount++], p, elapsedSec);
          }
          this.nukeLightList.push(p);
          break;
        }
      }
    }

    // Hide unused pooled rigs
    for (let i = slashCount; i < POOL_SLASHES; i++) this.slashPool[i].group.visible = false;
    for (let i = molotovCount; i < POOL_MOLOTOVS; i++) this.molotovPool[i].group.visible = false;
    for (let i = fireCount; i < POOL_FIRE_ZONES; i++) this.fireZonePool[i].group.visible = false;
    for (let i = sawCount; i < POOL_SAWS; i++) this.sawPool[i].group.visible = false;
    for (let i = auraCount; i < POOL_AURAS; i++) this.auraPool[i].group.visible = false;
    for (let i = lightningCount; i < POOL_LIGHTNINGS; i++) this.lightningPool[i].group.visible = false;
    for (let i = boomerangCount; i < POOL_BOOMERANGS; i++) this.boomerangPool[i].group.visible = false;
    for (let i = turretCount; i < POOL_TURRETS; i++) this.turretPool[i].group.visible = false;
    for (let i = railBeamCount; i < POOL_RAIL_BEAMS; i++) this.railBeamPool[i].group.visible = false;
    for (let i = grenadeCount; i < POOL_GRENADES; i++) this.grenadePool[i].group.visible = false;
    for (let i = nukeCount; i < POOL_NUKES; i++) this.nukePool[i].group.visible = false;

    // Finalize projectile InstancedMeshes
    this.finalizeInstanced(this.bulletCoreMesh, bulletCount, true);
    this.finalizeInstanced(this.bulletGlowMesh, bulletCount, true);
    this.finalizeInstanced(this.knifeMesh, knifeCount, true);
    this.finalizeInstanced(this.knifeTrailMesh, knifeCount, true);
    this.finalizeInstanced(this.flameMesh, flameCount, true);
    this.finalizeInstanced(this.flameCoreMesh, flameCount, true);
    this.finalizeInstanced(this.acidCoreMesh, acidCount, true);
    this.finalizeInstanced(this.acidHaloMesh, acidCount, true);

    // Enemy ground warning rings (bloaters & bosses)
    this.updateEnemyWarnings(state.enemies, elapsedSec);

    // Supply beacon, danger telegraphs, dash afterimages & level-up golden pillar
    this.updateSupplyBeacon(state.supplyBeacon, elapsedSec);
    this.updateTelegraphs(state.telegraphs, elapsedSec);
    this.updateDashGhosts(state.dashGhosts);
    this.updateLevelUpBeam(state.levelUpFlash || 0, this.playerWorldX, this.playerWorldZ, elapsedSec);

    // 3D bouncing particles
    this.updateParticles(state.particles);

    // Flat floor decals
    this.updateDecals(state.decals);

    // Request dynamic action lights in descending drama priority
    if (lights) {
      this.allocateLights(lights, elapsedSec);
    }
  }

  private finalizeInstanced(mesh: THREE.InstancedMesh, count: number, hasColors: boolean): void {
    mesh.count = count;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColors && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // --- Pooled weapon VFX updaters ---

  private updateSlash(rig: SlashRig, p: ProjectileEntity): void {
    const isBlood = p.weaponId === 'bloodsaw';
    const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const progress = 1 - ratio;
    const r = p.radius * WORLD_SCALE;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0.92, toWorldZ(p.y));
    // Sweep slightly forward through the swing
    rig.group.rotation.set(
      isBlood ? 0.08 : 0.04,
      -p.angle + (progress - 0.5) * 0.55,
      isBlood ? -0.06 : 0.05
    );
    const scaleBoost = 0.92 + progress * 0.22;
    rig.group.scale.set(r * scaleBoost, 1, r * (isBlood ? 1.12 : 1.0) * scaleBoost);

    rig.outerMat.color.copy(isBlood ? this.colSlashBlood : this.colSlashSteel);
    rig.outerMat.opacity = Math.min(0.85, ratio * 1.35);
    rig.edgeMat.color.copy(isBlood ? this.colSlashBloodEdge : this.colWhite);
    rig.edgeMat.opacity = Math.min(1, ratio * 1.65);
  }

  private writeBulletInstance(idx: number, p: ProjectileEntity): void {
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);
    const isPellet = p.kind === 'pellet';
    const isVec = p.weaponId === 'vector';
    const isShrap = p.weaponId === 'shrapnel_cannon';

    const len = isPellet ? (isShrap ? 0.8 : 0.58) : (isVec ? 1.25 : 0.98);
    const width = isPellet ? (isShrap ? 1.5 : 1.15) : (isVec ? 1.2 : 1.0);

    this.tmpQuat.setFromAxisAngle(this.upVec, -p.angle);

    // Core bright streak
    this.tmpPos.set(wx, 0.88, wz);
    this.tmpScale.set(len, width, width);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.bulletCoreMesh.setMatrixAt(idx, this.tmpMat);
    this.bulletCoreMesh.setColorAt(idx, isShrap ? this.colFireCore : this.colWhite);

    // Outer glow halo shifted slightly trailing
    const tailShift = len * 0.32;
    this.tmpPos.set(wx - Math.cos(p.angle) * tailShift, 0.88, wz - Math.sin(p.angle) * tailShift);
    this.tmpScale.set(len * 1.45, width * 1.35, width * 1.35);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.bulletGlowMesh.setMatrixAt(idx, this.tmpMat);
    const glowCol = isShrap
      ? this.colShrapnel
      : isPellet
        ? this.colPellet
        : isVec
          ? this.colBulletVec
          : this.colBullet;
    this.bulletGlowMesh.setColorAt(idx, glowCol);
  }

  private writeKnifeInstance(idx: number, p: ProjectileEntity): void {
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);
    const isNeedle = p.weaponId === 'needlestorm';
    const sc = isNeedle ? 1.18 : 1.05;

    this.tmpQuat.setFromAxisAngle(this.upVec, -p.angle);
    this.tmpPos.set(wx, 0.86, wz);
    this.tmpScale.set(sc * 1.15, sc, sc);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.knifeMesh.setMatrixAt(idx, this.tmpMat);
    this.knifeMesh.setColorAt(idx, isNeedle ? this.colNeedle : this.colKnife);

    // Faint aerodynamic trail behind blade
    const trailOff = 0.65 * sc;
    this.tmpPos.set(wx - Math.cos(p.angle) * trailOff, 0.86, wz - Math.sin(p.angle) * trailOff);
    this.tmpScale.set(0.95 * sc, 1, isNeedle ? 1.15 : 0.85);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.knifeTrailMesh.setMatrixAt(idx, this.tmpMat);
    this.knifeTrailMesh.setColorAt(idx, isNeedle ? this.colNapalmMid : this.colSlashSteel);
  }

  private updateMolotov(rig: MolotovRig, p: ProjectileEntity, elapsedSec: number): void {
    const isNapalm = p.weaponId === 'napalm_hell';
    const progress = 1 - Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const arcY = 0.7 + 4.5 * Math.sin(progress * Math.PI);
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);

    rig.group.visible = true;
    rig.group.position.set(wx, 0, wz);
    rig.bottlePivot.position.y = arcY;
    rig.bottlePivot.rotation.set(elapsedSec * 12 + p.uid, elapsedSec * 6 + p.uid, elapsedSec * 10);

    rig.bodyMat.color.setHex(isNapalm ? 0x0284c7 : 0x4d7c0f);
    rig.bodyMat.emissive.setHex(isNapalm ? 0x0c4a6e : 0x1a2e05);
    rig.flameMat.color.setHex(isNapalm ? 0x7dd3fc : 0xfde047);
    const flicker = 0.85 + Math.sin(elapsedSec * 28 + p.uid) * 0.25;
    rig.flame.scale.set(flicker, 0.8 + flicker * 0.5, flicker);

    // Contact shadow shrinks subtly at apex
    const shadowScale = 1.15 - 0.55 * Math.sin(progress * Math.PI);
    rig.shadow.scale.setScalar(shadowScale);
    rig.shadowMat.opacity = 0.34 - 0.14 * Math.sin(progress * Math.PI);
  }

  private updateFireZone(rig: FireZoneRig, p: ProjectileEntity, elapsedSec: number): void {
    const isNapalm = p.weaponId === 'napalm_hell';
    const fade = Math.min(1, Math.max(0, p.life / 0.45));
    const r = Math.max(0.8, p.radius * WORLD_SCALE);
    const pulse = 0.96 + Math.sin(elapsedSec * 10 + p.uid) * 0.05;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0, toWorldZ(p.y));

    const outerCol = isNapalm ? this.colNapalmOuter : this.colFireOuter;
    const midCol = isNapalm ? this.colNapalmMid : this.colFireMid;
    const coreCol = isNapalm ? this.colNapalmCore : this.colFireCore;

    rig.scorch.scale.setScalar(r * pulse);
    rig.scorchMat.color.copy(outerCol);
    rig.scorchMat.opacity = 0.28 * fade;

    rig.ring.scale.setScalar(r * pulse);
    rig.ringMat.color.copy(midCol);
    rig.ringMat.opacity = (0.55 + Math.sin(elapsedSec * 14 + p.uid) * 0.15) * fade;

    // 6 flickering rising low-poly flame cones orbiting softly inside the zone
    for (let f = 0; f < 6; f++) {
      const cone = rig.flames[f];
      const ang = (f / 6) * Math.PI * 2 + Math.sin(elapsedSec * 2 + f + p.uid) * 0.22;
      const dist = r * (0.34 + ((f * 19 + p.uid) % 5) * 0.1);
      const flick = 0.72 + Math.abs(Math.sin(elapsedSec * (11 + f * 1.3) + p.uid * 0.7)) * 0.68;
      const rise = Math.abs(Math.sin(elapsedSec * 6 + f * 1.7 + p.uid)) * 0.18;
      cone.position.set(Math.cos(ang) * dist, rise, Math.sin(ang) * dist);
      cone.rotation.set(
        Math.sin(elapsedSec * 9 + f) * 0.12,
        ang + elapsedSec * 1.5,
        Math.cos(elapsedSec * 8 + f) * 0.12
      );
      const wScale = (0.65 + (r * 0.22)) * (0.85 + Math.sin(elapsedSec * 16 + f) * 0.15);
      cone.scale.set(wScale, flick * (isNapalm ? 1.35 : 1.05) * fade, wScale);
      rig.flameMats[f].color.copy(f % 2 === 0 ? outerCol : midCol);
      rig.flameMats[f].opacity = 0.78 * fade;
    }

    // Bright central inferno tongue
    const coreFlick = 0.85 + Math.sin(elapsedSec * 18 + p.uid) * 0.35;
    rig.coreFlame.scale.set(r * 0.34, coreFlick * (isNapalm ? 1.85 : 1.4) * fade, r * 0.34);
    rig.coreFlame.rotation.y = elapsedSec * 3;
    rig.coreMat.color.copy(coreCol);
    rig.coreMat.opacity = 0.72 * fade;
  }

  private updateSaw(rig: SawRig, p: ProjectileEntity, elapsedSec: number): void {
    const isShredder = p.weaponId === 'shredder_ring';
    const r = Math.max(0.45, p.radius * WORLD_SCALE);
    const hover = Math.sin(elapsedSec * 9 + p.uid) * 0.05;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0.85 + hover, toWorldZ(p.y));
    rig.group.scale.setScalar(r);

    rig.bladePivot.rotation.y = elapsedSec * (isShredder ? 18 : 13) + p.uid;
    rig.bladeMat.color.setHex(isShredder ? 0xfacc15 : 0xd1d5db);
    rig.bladeMat.emissive.setHex(isShredder ? 0xea580c : 0x000000);
    rig.bladeMat.emissiveIntensity = isShredder ? 0.58 : 0;
    rig.hubMat.color.setHex(isShredder ? 0xdc2626 : 0x475569);

    rig.ring.visible = isShredder;
    if (isShredder) {
      const pulse = 1.0 + Math.sin(elapsedSec * 16 + p.uid) * 0.1;
      rig.ring.scale.setScalar(pulse);
      rig.ringMat.color.setHex(Math.sin(elapsedSec * 20 + p.uid) > 0 ? 0xf97316 : 0xfde047);
      rig.ringMat.opacity = 0.78 + Math.sin(elapsedSec * 18) * 0.18;
    }
  }

  private updateAura(rig: AuraRig, p: ProjectileEntity, elapsedSec: number): void {
    const isPlague = p.weaponId === 'bio_plague';
    const r = Math.max(1.0, p.radius * WORLD_SCALE);
    const pulse = 0.96 + Math.sin(elapsedSec * 6.5 + p.uid) * 0.04;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0, toWorldZ(p.y));
    rig.group.scale.set(r * pulse, Math.min(2.6, r * 0.52) * pulse, r * pulse);

    if (isPlague) {
      rig.domeMat.color.setHex(0xdc2626);
      rig.domeMat.opacity = 0.13 + Math.sin(elapsedSec * 8) * 0.03;
      rig.outerRingMat.color.setHex(0xf43f5e);
      rig.outerRingMat.opacity = 0.78;
      rig.waveRingMat.color.setHex(0xd946ef);
    } else {
      rig.domeMat.color.setHex(0x84cc16);
      rig.domeMat.opacity = 0.12 + Math.sin(elapsedSec * 6) * 0.025;
      rig.outerRingMat.color.setHex(0xa3e635);
      rig.outerRingMat.opacity = 0.72;
      rig.waveRingMat.color.setHex(0xbef264);
    }

    // Expanding ground wave pulse inside the aura dome
    const waveT = (elapsedSec * 1.15 + p.uid * 0.17) % 1;
    const waveScale = 0.25 + waveT * 0.74;
    rig.waveRing.scale.set(waveScale, 1, waveScale);
    rig.waveRingMat.opacity = (1 - waveT) * 0.55;
  }

  private updateLightning(rig: LightningRig, p: ProjectileEntity, elapsedSec: number): void {
    const isEmp = p.weaponId === 'emp_storm';
    const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);
    const r = Math.max(1.2, p.radius * WORLD_SCALE);

    rig.group.visible = true;
    rig.group.position.set(wx, 0, wz);

    // Crackle seed changes rapidly while alive
    const crackleFrame = Math.floor(elapsedSec * 38) + p.uid * 17;

    // Build jagged sky-to-ground path (y = 14 -> 0)
    let prevX = hashSigned(crackleFrame) * 1.1;
    let prevY = LIGHTNING_HEIGHT;
    let prevZ = hashSigned(crackleFrame + 7) * 1.1;

    const coreWidth = isEmp ? 0.16 : 0.11;
    const glowWidth = isEmp ? 0.42 : 0.3;

    for (let s = 0; s < LIGHTNING_SEGMENTS; s++) {
      const t = (s + 1) / LIGHTNING_SEGMENTS;
      const isEnd = s === LIGHTNING_SEGMENTS - 1;
      const jitter = isEnd ? 0 : (1 - t * 0.35) * (isEmp ? 1.55 : 1.2);
      const nextX = isEnd ? 0 : hashSigned(crackleFrame + s * 13 + 3) * jitter;
      const nextY = LIGHTNING_HEIGHT * (1 - t);
      const nextZ = isEnd ? 0 : hashSigned(crackleFrame + s * 19 + 11) * jitter;

      this.placeSegment(rig.coreSegs[s], prevX, prevY, prevZ, nextX, nextY, nextZ, coreWidth * (0.65 + ratio * 0.5));
      this.placeSegment(rig.glowSegs[s], prevX, prevY, prevZ, nextX, nextY, nextZ, glowWidth * (0.65 + ratio * 0.5));

      // Attach diagonal side branches to upper/mid segments
      if (s === 2) {
        this.placeSegment(
          rig.branchSegs[0],
          nextX,
          nextY,
          nextZ,
          nextX + hashSigned(crackleFrame + 41) * 2.3,
          nextY - 2.6,
          nextZ + hashSigned(crackleFrame + 43) * 2.3,
          glowWidth * 0.45
        );
      } else if (s === 4) {
        this.placeSegment(
          rig.branchSegs[1],
          nextX,
          nextY,
          nextZ,
          nextX + hashSigned(crackleFrame + 53) * 2.0,
          nextY - 2.2,
          nextZ + hashSigned(crackleFrame + 59) * 2.0,
          glowWidth * 0.4
        );
      } else if (s === 6) {
        this.placeSegment(
          rig.branchSegs[2],
          nextX,
          nextY,
          nextZ,
          nextX + hashSigned(crackleFrame + 71) * 1.4,
          nextY - 1.5,
          nextZ + hashSigned(crackleFrame + 73) * 1.4,
          glowWidth * 0.32
        );
      }

      prevX = nextX;
      prevY = nextY;
      prevZ = nextZ;
    }

    rig.coreMat.color.setHex(isEmp ? 0xfef08a : 0xf0f9ff);
    rig.coreMat.opacity = Math.min(1, ratio * 1.4);
    rig.glowMat.color.setHex(isEmp ? 0x06b6d4 : 0x38bdf8);
    rig.glowMat.opacity = ratio * 0.72;

    const ringExpand = 0.25 + (1 - ratio) * 0.9;
    rig.ring.scale.setScalar(r * ringExpand);
    rig.ringMat.color.setHex(isEmp ? 0x38bdf8 : 0x67e8f9);
    rig.ringMat.opacity = ratio * 0.92;

    rig.flash.scale.setScalar(r * 0.62 * (0.6 + ratio * 0.6));
    rig.flashMat.color.setHex(isEmp ? 0xfde047 : 0xe0f2fe);
    rig.flashMat.opacity = ratio * 0.65;
  }

  private placeSegment(
    mesh: THREE.Mesh,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    thickness: number
  ): void {
    this.tmpPos.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    this.tmpDir.set(x2 - x1, y2 - y1, z2 - z1);
    const len = this.tmpDir.length();
    if (len < 0.001) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    this.tmpDir.divideScalar(len);
    mesh.position.copy(this.tmpPos);
    mesh.quaternion.setFromUnitVectors(this.upVec, this.tmpDir);
    mesh.scale.set(thickness, len * 1.04, thickness);
  }

  private writeAcidInstance(idx: number, p: ProjectileEntity, elapsedSec: number): void {
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);
    const r = Math.max(0.28, p.radius * WORLD_SCALE);
    const pulse = 1 + Math.sin(elapsedSec * 14 + p.uid) * 0.16;

    this.tmpPos.set(wx, 0.85 + Math.sin(elapsedSec * 10 + p.uid) * 0.07, wz);
    this.tmpEuler.set(elapsedSec * 5, elapsedSec * 6 + p.uid, 0);
    this.tmpQuat.setFromEuler(this.tmpEuler);

    this.tmpScale.setScalar(r);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.acidCoreMesh.setMatrixAt(idx, this.tmpMat);
    this.acidCoreMesh.setColorAt(idx, this.colAcidCore);

    this.tmpScale.setScalar(r * 1.55 * pulse);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.acidHaloMesh.setMatrixAt(idx, this.tmpMat);
    this.acidHaloMesh.setColorAt(idx, this.colAcidHalo);
  }

  // --- Expansion weapon VFX updaters ---

  private writeFlameInstance(idx: number, p: ProjectileEntity, elapsedSec: number): void {
    const isHell = p.weaponId === 'hellstorm_jet';
    const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const progress = 1 - ratio;
    const baseR = Math.max(0.26, p.radius * WORLD_SCALE);
    const puffR = baseR * (0.58 + progress * 0.85) * (0.9 + Math.sin(elapsedSec * 22 + p.uid) * 0.12);

    this.tmpPos.set(
      toWorldX(p.x),
      0.7 + progress * 0.48 + Math.sin(elapsedSec * 16 + p.uid) * 0.06,
      toWorldZ(p.y)
    );
    this.tmpEuler.set(elapsedSec * 5 + p.uid, elapsedSec * 7 + p.uid * 0.7, elapsedSec * 3);
    this.tmpQuat.setFromEuler(this.tmpEuler);

    // Outer billowing flame puff
    this.tmpScale.set(puffR * 1.15, puffR * (0.92 + progress * 0.25), puffR);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.flameMesh.setMatrixAt(idx, this.tmpMat);
    if (isHell) {
      this.tmpColor.copy(progress < 0.35 ? this.colNapalmMid : this.colFireOuter);
    } else {
      this.tmpColor.copy(progress < 0.3 ? this.colFireMid : progress < 0.7 ? this.colFireOuter : this.colSlashBlood);
    }
    this.flameMesh.setColorAt(idx, this.tmpColor);

    // Bright incandescent inner core
    this.tmpScale.setScalar(puffR * Math.max(0.15, 0.72 * ratio));
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    this.flameCoreMesh.setMatrixAt(idx, this.tmpMat);
    this.flameCoreMesh.setColorAt(idx, isHell ? this.colNapalmCore : this.colFireCore);
  }

  private updateBoomerang(rig: BoomerangRig, p: ProjectileEntity, elapsedSec: number): void {
    const isVortex = p.weaponId === 'vortex_glaive';
    const r = Math.max(0.55, p.radius * WORLD_SCALE);
    const hover = Math.sin(elapsedSec * 11 + p.uid) * 0.05;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0.85 + hover, toWorldZ(p.y));
    rig.group.scale.setScalar(r);

    rig.spinPivot.rotation.y = elapsedSec * (isVortex ? 22 : 16) + p.uid;
    rig.metalMat.color.setHex(isVortex ? 0xe0f2fe : 0xe2e8f0);
    rig.metalMat.emissive.setHex(isVortex ? 0x0284c7 : 0x475569);
    rig.metalMat.emissiveIntensity = isVortex ? 0.65 : 0.2;

    rig.edgeMat.color.setHex(isVortex ? 0x38bdf8 : 0xfacc15);
    rig.edgeMat.opacity = isVortex ? 0.85 : 0.62;
    rig.auraMat.color.setHex(isVortex ? 0xa855f7 : 0x84cc16);
    rig.auraMat.opacity = isVortex ? 0.45 + Math.sin(elapsedSec * 18 + p.uid) * 0.14 : 0.22;
  }

  private updateTurret(rig: TurretRig, p: ProjectileEntity, elapsedSec: number): void {
    const isRail = p.weaponId === 'railgun_drone';
    const hover = Math.sin(elapsedSec * 4.5 + p.uid) * 0.1;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0, toWorldZ(p.y));
    rig.bodyPivot.position.y = 1.25 + hover;
    rig.group.scale.setScalar(isRail ? 1.18 : 1.0);

    rig.turretHead.rotation.y = -p.angle;
    rig.bodyPivot.rotation.z = Math.sin(elapsedSec * 2.5 + p.uid) * 0.06;

    const accent = isRail ? 0x22d3ee : 0xf59e0b;
    rig.lensMat.color.setHex(accent);
    rig.haloMat.color.setHex(accent);
    rig.haloMat.opacity = 0.48 + Math.sin(elapsedSec * 10 + p.uid) * 0.16;
    rig.barrelMat.emissive.setHex(isRail ? 0x0891b2 : 0x78350f);
    rig.barrelMat.emissiveIntensity = isRail ? 0.65 : 0.25;
  }

  private updateRailBeam(rig: RailBeamRig, p: ProjectileEntity): void {
    const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const sx = toWorldX(p.x);
    const sz = toWorldZ(p.y);
    let ex: number;
    let ez: number;
    if (p.targetX !== undefined && p.targetY !== undefined) {
      ex = toWorldX(p.targetX);
      ez = toWorldZ(p.targetY);
    } else {
      const fallbackLen = Math.max(4.5, p.radius * WORLD_SCALE * 3.0);
      ex = sx + Math.cos(p.angle) * fallbackLen;
      ez = sz + Math.sin(p.angle) * fallbackLen;
    }

    const dx = ex - sx;
    const dz = ez - sz;
    const len = Math.max(0.4, Math.hypot(dx, dz));
    const yaw = -Math.atan2(dz, dx);

    rig.group.visible = true;
    rig.group.position.set((sx + ex) * 0.5, 1.05, (sz + ez) * 0.5);
    rig.group.rotation.set(0, yaw, 0);

    const coreR = Math.max(0.03, 0.11 * ratio);
    const glowR = Math.max(0.08, 0.28 * ratio);
    rig.core.scale.set(len, coreR, coreR);
    rig.glow.scale.set(len, glowR, glowR);
    rig.coreMat.opacity = Math.min(1, ratio * 1.45);
    rig.glowMat.opacity = ratio * 0.72;

    rig.muzzle.position.set(-len * 0.5, 0, 0);
    rig.muzzle.scale.setScalar(Math.max(0.08, 0.26 * ratio));
    rig.impact.position.set(len * 0.5, 0, 0);
    rig.impact.scale.setScalar(Math.max(0.12, 0.42 * ratio));
  }

  private updateGrenade(rig: GrenadeRig, p: ProjectileEntity, elapsedSec: number): void {
    const isNuke = p.weaponId === 'orbital_nuke';
    const progress = 1 - Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const arcY = 0.65 + 4.8 * Math.sin(progress * Math.PI);
    const wx = toWorldX(p.x);
    const wz = toWorldZ(p.y);

    rig.group.visible = true;
    rig.group.position.set(wx, 0, wz);
    rig.bodyPivot.position.y = arcY;
    rig.bodyPivot.rotation.set(elapsedSec * 11 + p.uid, elapsedSec * 5 + p.uid, elapsedSec * 9);

    rig.bodyMat.color.setHex(isNuke ? 0x1e293b : 0x3f6212);
    const blink = Math.sin(elapsedSec * 30 + p.uid) > 0;
    rig.fuseMat.color.setHex(blink ? 0xff3333 : 0x7f1d1d);
    rig.fuseGlow.scale.setScalar(blink ? 1.45 : 0.85);

    const shadowScale = 1.15 - 0.55 * Math.sin(progress * Math.PI);
    rig.shadow.scale.setScalar(shadowScale);
    rig.shadowMat.opacity = 0.34 - 0.14 * Math.sin(progress * Math.PI);

    if (p.targetX !== undefined && p.targetY !== undefined) {
      rig.targetRing.visible = true;
      rig.targetRing.position.set(toWorldX(p.targetX) - wx, 0.04, toWorldZ(p.targetY) - wz);
      const tScale = (isNuke ? 2.6 : 1.6) * (0.85 + Math.sin(elapsedSec * 16 + p.uid) * 0.12);
      rig.targetRing.scale.setScalar(tScale);
      rig.targetRingMat.color.setHex(isNuke ? 0xf97316 : 0xef4444);
      rig.targetRingMat.opacity = 0.42 + (blink ? 0.25 : 0);
    } else {
      rig.targetRing.visible = false;
    }
  }

  private updateNukeStrike(rig: NukeRig, p: ProjectileEntity, elapsedSec: number): void {
    const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    const progress = 1 - ratio;
    const r = Math.max(2.2, p.radius * WORLD_SCALE);

    rig.group.visible = true;
    rig.group.position.set(toWorldX(p.x), 0, toWorldZ(p.y));

    // Dramatic vertical red targeting laser (strongest early, fades sharply)
    const laserR = Math.max(0.06, 0.34 * (1 - progress * 0.72));
    rig.laserCore.scale.set(laserR * 0.45, 1, laserR * 0.45);
    rig.laserGlow.scale.set(laserR * (1.2 + Math.sin(elapsedSec * 36) * 0.15), 1, laserR * (1.2 + Math.sin(elapsedSec * 36) * 0.15));
    rig.laserCoreMat.opacity = Math.min(1, ratio * 1.6);
    rig.laserGlowMat.opacity = ratio * 0.7;

    // Expanding glowing amber/white shockwave hemisphere dome
    const domeScale = r * (0.18 + Math.pow(progress, 0.58) * 0.96);
    rig.dome.scale.set(domeScale, domeScale * 0.78, domeScale);
    rig.domeMat.color.setHex(progress < 0.28 ? 0xfef08a : 0xf97316);
    rig.domeMat.opacity = ratio * 0.52;

    const innerScale = domeScale * 0.62;
    rig.innerDome.scale.set(innerScale, innerScale * 0.88, innerScale);
    rig.innerDomeMat.color.setHex(0xffffff);
    rig.innerDomeMat.opacity = Math.max(0, (ratio - 0.15) * 0.9);

    // Expanding ground shockwave ring
    const ringScale = r * (0.28 + progress * 1.05);
    rig.ring.scale.setScalar(ringScale);
    rig.ringMat.color.setHex(progress < 0.4 ? 0xfef08a : 0xf97316);
    rig.ringMat.opacity = ratio * 0.95;
  }

  // --- Enemy warning rings ---

  private updateEnemyWarnings(enemies: EnemyEntity[], elapsedSec: number): void {
    let bloaterCount = 0;
    let bossCount = 0;
    this.tmpQuat.identity();

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;

      if (e.isBoss) {
        if (bossCount < POOL_BOSS_RINGS) {
          this.updateBossRing(this.bossRingPool[bossCount++], e, elapsedSec);
        }
        this.bossLightList.push(e);
      } else if (e.type === 'bloater' && bloaterCount < MAX_BLOATERS) {
        const pulse = 0.88 + Math.sin(elapsedSec * 8 + e.uid) * 0.12;
        const r = Math.max(0.9, e.radius * 2.1 * WORLD_SCALE) * pulse;
        this.tmpPos.set(toWorldX(e.x), 0.038, toWorldZ(e.y));
        this.tmpScale.set(r, 1, r);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.bloaterRingMesh.setMatrixAt(bloaterCount, this.tmpMat);
        this.bloaterFillMesh.setMatrixAt(bloaterCount, this.tmpMat);
        bloaterCount++;
      }
    }

    for (let i = bossCount; i < POOL_BOSS_RINGS; i++) {
      this.bossRingPool[i].group.visible = false;
    }

    this.finalizeInstanced(this.bloaterRingMesh, bloaterCount, false);
    this.finalizeInstanced(this.bloaterFillMesh, bloaterCount, false);
  }

  private updateBossRing(rig: BossRingRig, e: EnemyEntity, elapsedSec: number): void {
    const isApex = e.type === 'patient_zero';
    const pulse = 1.0 + Math.sin(elapsedSec * 5.5 + e.uid) * 0.09;
    const r = Math.max(1.8, e.radius * 1.48 * WORLD_SCALE) * pulse;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(e.x), 0, toWorldZ(e.y));
    rig.group.scale.setScalar(r);

    rig.innerMat.color.setHex(isApex ? 0x991b1b : 0xb45309);
    rig.innerMat.opacity = 0.22 + Math.sin(elapsedSec * 6) * 0.06;
    rig.outerMat.color.setHex(isApex ? 0xef4444 : 0xfacc15);
    rig.outerMat.opacity = 0.85;
    rig.arcMat.color.setHex(isApex ? 0xfacc15 : 0xef4444);
    rig.arcGroup.rotation.y = elapsedSec * (isApex ? 1.8 : -1.3);
  }

  // --- 3D Instanced Particles with analytical gravity bounce ---

  private updateParticles(particles: Particle[]): void {
    const count = Math.min(particles.length, MAX_PARTICLES);
    for (let i = 0; i < count; i++) {
      const pt = particles[i];
      let meta = this.particleMeta.get(pt);
      if (!meta) {
        const seed = pt.maxLife * 713.3 + pt.size * 53.7 + pt.vx * 0.13 + pt.vy * 0.07;
        const frac = (s: number) => {
          const v = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
          return v - Math.floor(v);
        };
        meta = {
          y0: 0.45 + frac(seed) * 0.55,
          vUp: 2.3 + frac(seed + 1.7) * 3.8,
          spinX: (frac(seed + 3.1) - 0.5) * 14,
          spinY: (frac(seed + 5.3) - 0.5) * 14,
          spinZ: (frac(seed + 7.9) - 0.5) * 14,
        };
        this.particleMeta.set(pt, meta);
      }

      const alpha = Math.max(0, Math.min(1, pt.life / Math.max(0.01, pt.maxLife)));
      const age = Math.max(0, pt.maxLife - pt.life);
      const size = Math.max(0.06, pt.size * WORLD_SCALE * 1.15 * (0.45 + alpha * 0.55));
      const halfS = size * 0.5;

      // Analytical height with elastic ground bounce
      let py = meta.y0 + meta.vUp * age - 0.5 * PARTICLE_GRAVITY * age * age;
      if (py < halfS) {
        const disc = meta.vUp * meta.vUp + 2 * PARTICLE_GRAVITY * (meta.y0 - halfS);
        const tHit = (meta.vUp + Math.sqrt(Math.max(0, disc))) / PARTICLE_GRAVITY;
        const vImpact = PARTICLE_GRAVITY * tHit - meta.vUp;
        const dt1 = Math.max(0, age - tHit);
        const vBounce = vImpact * 0.48;
        py = halfS + vBounce * dt1 - 0.5 * PARTICLE_GRAVITY * dt1 * dt1;
        if (py < halfS) {
          const tHit2 = (2 * vBounce) / PARTICLE_GRAVITY;
          const dt2 = dt1 - tHit2;
          if (dt2 > 0) {
            const vBounce2 = vBounce * 0.36;
            py = Math.max(halfS, halfS + vBounce2 * dt2 - 0.5 * PARTICLE_GRAVITY * dt2 * dt2);
          } else {
            py = halfS;
          }
        }
      }

      this.tmpPos.set(toWorldX(pt.x), py, toWorldZ(pt.y));
      this.tmpEuler.set(meta.spinX * age, meta.spinY * age, meta.spinZ * age);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(size);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.particleMesh.setMatrixAt(i, this.tmpMat);

      this.tmpColor.set(pt.color);
      this.particleMesh.setColorAt(i, this.tmpColor);
    }

    this.finalizeInstanced(this.particleMesh, count, true);
  }

  // --- Overhaul VFX updaters ---

  private updateSupplyBeacon(beacon: SupplyBeaconEntity | null, elapsedSec: number): void {
    const rig = this.beaconRig;
    if (!beacon || !beacon.active || beacon.completed) {
      rig.group.visible = false;
      return;
    }

    const r = Math.max(2.2, beacon.radius * WORLD_SCALE);
    const pct = Math.max(0, Math.min(1, beacon.progress / Math.max(0.01, beacon.duration)));
    const pulse = 0.94 + Math.sin(elapsedSec * 5.5) * 0.06;

    rig.group.visible = true;
    rig.group.position.set(toWorldX(beacon.x), 0, toWorldZ(beacon.y));

    rig.crystal.rotation.y = elapsedSec * 2.8;
    rig.crystal.position.y = 0.78 + Math.sin(elapsedSec * 4) * 0.12;
    rig.crystalMat.color.setHex(pct > 0.02 ? 0xfacc15 : 0x22d3ee);

    rig.holoCage.rotation.y = -elapsedSec * 1.4;
    rig.holoCageMat.color.setHex(pct > 0.02 ? 0xfbbf24 : 0x22d3ee);
    rig.holoCageMat.opacity = 0.36 + pct * 0.3;

    rig.beamCoreMat.color.setHex(pct > 0.02 ? 0xfef08a : 0xe0f2fe);
    rig.beamCoreMat.opacity = 0.44 + Math.sin(elapsedSec * 8) * 0.12 + pct * 0.25;
    rig.beamOuterMat.color.setHex(pct > 0.02 ? 0xf59e0b : 0x06b6d4);
    rig.beamOuterMat.opacity = 0.2 + pct * 0.18;

    rig.captureRing.scale.setScalar(r * pulse);
    rig.captureRingMat.color.setHex(pct > 0.02 ? 0xfacc15 : 0x22d3ee);
    rig.captureFill.scale.setScalar(r);
    rig.captureFillMat.color.setHex(pct > 0.02 ? 0xf59e0b : 0x06b6d4);
    rig.captureFillMat.opacity = 0.08 + pct * 0.18;

    const filledCount = Math.round(pct * BEACON_SEGMENTS);
    const segRadius = r * 0.96;
    for (let i = 0; i < BEACON_SEGMENTS; i++) {
      const ang = (i / BEACON_SEGMENTS) * Math.PI * 2;
      const lit = i < filledCount;
      this.tmpPos.set(Math.cos(ang) * segRadius, 0.06, Math.sin(ang) * segRadius);
      this.tmpQuat.setFromAxisAngle(this.upVec, -ang + Math.PI * 0.5);
      this.tmpScale.set(lit ? 1.15 : 0.85, lit ? 1.5 : 0.8, lit ? 1.15 : 0.72);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      rig.progressSegs.setMatrixAt(i, this.tmpMat);
      this.tmpColor.setHex(lit ? 0xfacc15 : 0x0e7490);
      rig.progressSegs.setColorAt(i, this.tmpColor);
    }
    this.finalizeInstanced(rig.progressSegs, BEACON_SEGMENTS, true);
  }

  private updateTelegraphs(telegraphs: DangerTelegraph[], elapsedSec: number): void {
    let circleCount = 0;
    let lineCount = 0;

    for (let i = 0; i < telegraphs.length; i++) {
      const t = telegraphs[i];
      const ratio = Math.max(0, Math.min(1, t.life / Math.max(0.01, t.maxLife)));
      const progress = 1 - ratio;
      const pulse = 0.88 + Math.sin(elapsedSec * 24 + t.uid) * 0.12;

      if (t.kind === 'line' && lineCount < POOL_TELE_LINES) {
        const rig = this.teleLinePool[lineCount++];
        const ang = t.angle ?? 0;
        const len = Math.max(2.0, (t.length ?? 260) * WORLD_SCALE);
        const width = Math.max(0.9, t.radius * 2 * WORLD_SCALE);

        rig.group.visible = true;
        rig.group.position.set(toWorldX(t.x), 0, toWorldZ(t.y));
        rig.group.rotation.set(0, -ang, 0);

        rig.strip.scale.set(len, 1, width);
        rig.stripMat.color.set(t.color);
        rig.stripMat.opacity = (0.18 + progress * 0.28) * pulse;

        rig.edgeL.position.set(0, 0.044, -width * 0.5);
        rig.edgeL.scale.set(len, 1, 1);
        rig.edgeR.position.set(0, 0.044, width * 0.5);
        rig.edgeR.scale.set(len, 1, 1);
        rig.edgeMat.color.set(t.color);
        rig.edgeMat.opacity = 0.65 + progress * 0.35;
      } else if (circleCount < POOL_TELE_CIRCLES) {
        const rig = this.teleCirclePool[circleCount++];
        const r = Math.max(0.65, t.radius * WORLD_SCALE);

        rig.group.visible = true;
        rig.group.position.set(toWorldX(t.x), 0, toWorldZ(t.y));

        rig.fill.scale.setScalar(r);
        rig.fillMat.color.set(t.color);
        rig.fillMat.opacity = (0.12 + progress * 0.2) * pulse;

        rig.outerRing.scale.setScalar(r);
        rig.outerMat.color.set(t.color);
        rig.outerMat.opacity = 0.68 + progress * 0.3;

        // Expanding inner timing ring converging onto outer perimeter
        rig.innerWave.scale.setScalar(r * Math.max(0.14, progress));
        rig.innerMat.color.set(t.color);
        rig.innerMat.opacity = 0.48 + progress * 0.45;
      }
    }

    for (let i = circleCount; i < POOL_TELE_CIRCLES; i++) this.teleCirclePool[i].group.visible = false;
    for (let i = lineCount; i < POOL_TELE_LINES; i++) this.teleLinePool[i].group.visible = false;
  }

  private updateDashGhosts(ghosts: DashGhost[]): void {
    const count = Math.min(ghosts.length, POOL_DASH_GHOSTS);
    for (let i = 0; i < count; i++) {
      const g = ghosts[i];
      const rig = this.dashGhostPool[i];
      const ratio = Math.max(0, Math.min(1, g.life / Math.max(0.01, g.maxLife)));
      const yaw = Math.atan2(g.facingX, g.facingY);

      rig.group.visible = true;
      rig.group.position.set(toWorldX(g.x), 0, toWorldZ(g.y));
      rig.group.rotation.set(0.16, yaw, 0);
      const sc = 0.96 + (1 - ratio) * 0.22;
      rig.group.scale.set(sc, sc, sc);

      rig.mat.color.set(g.color || '#22d3ee');
      rig.mat.opacity = ratio * 0.62;
    }

    for (let i = count; i < POOL_DASH_GHOSTS; i++) {
      this.dashGhostPool[i].group.visible = false;
    }
  }

  private updateLevelUpBeam(flash: number, px: number, pz: number, elapsedSec: number): void {
    const rig = this.levelUpBeam;
    if (flash <= 0.01) {
      rig.group.visible = false;
      return;
    }
    const f = Math.min(1, flash);
    const progress = 1 - f;
    rig.group.visible = true;
    rig.group.position.set(px, 0, pz);

    const wScale = 0.45 + f * 0.72;
    rig.core.scale.set(wScale * 0.78, 1, wScale * 0.78);
    rig.outer.scale.set(wScale * (1.1 + Math.sin(elapsedSec * 30) * 0.08), 1, wScale * (1.1 + Math.sin(elapsedSec * 30) * 0.08));
    rig.coreMat.opacity = Math.min(1, f * 1.25);
    rig.outerMat.opacity = f * 0.52;

    rig.ring.scale.setScalar(1.2 + progress * 4.8);
    rig.ringMat.opacity = f * 0.92;
  }

  // --- 3D Instanced Floor Decals ---

  private updateDecals(decals: RenderState['decals']): void {
    // Draw newest decals if count ever exceeds MAX_DECALS
    const total = decals.length;
    const startIdx = total > MAX_DECALS ? total - MAX_DECALS : 0;
    const count = total - startIdx;

    for (let i = 0; i < count; i++) {
      const d = decals[startIdx + i];
      const r = Math.max(0.18, d.radius * WORLD_SCALE);
      const rot = ((d.x * 13.7 + d.y * 7.3) % (Math.PI * 2));
      const sx = d.kind === 'blood' ? r * 1.12 : r;
      const sz = d.kind === 'blood' ? r * 0.84 : r * 0.96;

      this.tmpPos.set(toWorldX(d.x), 0.025 + (i % 20) * 0.0007, toWorldZ(d.y));
      this.tmpQuat.setFromAxisAngle(this.upVec, rot);
      this.tmpScale.set(sx, 1, sz);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.decalMesh.setMatrixAt(i, this.tmpMat);

      this.tmpColor.set(d.color);
      this.decalMesh.setColorAt(i, this.tmpColor);
    }

    this.finalizeInstanced(this.decalMesh, count, true);
  }

  // --- Dynamic Action Lights ---

  private allocateLights(lights: ActionLightAllocator, elapsedSec: number): void {
    let used = 0;
    const maxBudget = 5;

    // 1. Level-Up golden light pillar flash
    if (this.levelUpFlashAmount > 0.02 && used < maxBudget) {
      const f = Math.min(1, this.levelUpFlashAmount);
      lights.allocateActionLight(
        this.playerWorldX,
        2.8,
        this.playerWorldZ,
        0xfacc15,
        14 * f,
        18
      );
      used++;
    }

    // 2. Orbital nuke strikes (massive amber-white flash!)
    for (let i = 0; i < this.nukeLightList.length && used < maxBudget; i++) {
      const p = this.nukeLightList[i];
      const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
      lights.allocateActionLight(
        toWorldX(p.x),
        3.2,
        toWorldZ(p.y),
        0xfbbf24,
        14 * ratio,
        22
      );
      used++;
    }

    // 3. Lightning strikes (dramatic electric-cyan flash!)
    for (let i = 0; i < this.lightningLightList.length && used < maxBudget; i++) {
      const p = this.lightningLightList[i];
      const ratio = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
      const isEmp = p.weaponId === 'emp_storm';
      lights.allocateActionLight(
        toWorldX(p.x),
        2.4,
        toWorldZ(p.y),
        isEmp ? 0x38bdf8 : 0x67e8f9,
        (isEmp ? 12 : 9) * ratio,
        isEmp ? 16 : 13
      );
      used++;
    }

    // 4. Active Supply Beacon glow
    if (this.beaconLightTarget && used < maxBudget) {
      const b = this.beaconLightTarget;
      const capturing = b.progress > 0.01;
      const pulse = 0.88 + Math.sin(elapsedSec * 7) * 0.14;
      lights.allocateActionLight(
        toWorldX(b.x),
        2.1,
        toWorldZ(b.y),
        capturing ? 0xfacc15 : 0x22d3ee,
        (capturing ? 6.2 : 4.5) * pulse,
        13.5
      );
      used++;
    }

    // 5. Fire zones (Molotov amber / Napalm cyan inferno)
    for (let i = 0; i < this.fireLightList.length && used < maxBudget; i++) {
      const p = this.fireLightList[i];
      const fade = Math.min(1, Math.max(0, p.life / 0.45));
      const isNapalm = p.weaponId === 'napalm_hell';
      const flicker = 0.85 + Math.sin(elapsedSec * 19 + p.uid * 2.1) * 0.2;
      lights.allocateActionLight(
        toWorldX(p.x),
        1.25,
        toWorldZ(p.y),
        isNapalm ? 0x38bdf8 : 0xf97316,
        (isNapalm ? 5.8 : 4.6) * fade * flicker,
        isNapalm ? 11.5 : 9.5
      );
      used++;
    }

    // 6. Flamethrower lead puff glow
    if (this.flameLightSample && used < maxBudget) {
      const p = this.flameLightSample;
      const isHell = p.weaponId === 'hellstorm_jet';
      const flicker = 0.85 + Math.sin(elapsedSec * 24 + p.uid) * 0.2;
      lights.allocateActionLight(
        toWorldX(p.x),
        1.1,
        toWorldZ(p.y),
        isHell ? 0x38bdf8 : 0xf97316,
        (isHell ? 5.2 : 4.2) * flicker,
        9.0
      );
      used++;
    }

    // 7. Active bosses aura light
    for (let i = 0; i < this.bossLightList.length && used < maxBudget; i++) {
      const e = this.bossLightList[i];
      const isApex = e.type === 'patient_zero';
      lights.allocateActionLight(
        toWorldX(e.x),
        1.8,
        toWorldZ(e.y),
        isApex ? 0xef4444 : 0xf59e0b,
        isApex ? 4.2 : 3.4,
        10.5
      );
      used++;
    }
  }

  public dispose(): void {
    this.scene.remove(this.root);
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
