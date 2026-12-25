// Main Three.js WebGL 3D Renderer for Outbreak Survivors.
// Coordinates Environment3D, Models3D, Vfx3D, and the projected 2D Overlay2D canvas.

import * as THREE from 'three';
import type { GraphicsQuality, RenderState } from '../game/types';
import type { SpriteAtlas } from '../graphics/spriteAtlas';
import {
  CAMERA_MODES,
  CAMERA_PRESETS,
  type CameraMode,
  toWorldX,
  toWorldZ,
} from './constants3d';
import { Environment3D } from './environment3d';
import { Models3D } from './models';
import { Overlay2D } from './overlay2d';
import { Vfx3D } from './vfx3d';

export class Renderer3D {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly environment: Environment3D;
  private readonly models: Models3D;
  private readonly vfx: Vfx3D;
  private readonly overlay: Overlay2D;

  private cameraMode: CameraMode = 'isometric';
  private curCamX = 0;
  private curCamZ = 0;
  private camInitialized = false;

  private curOffX = CAMERA_PRESETS.isometric.offsetX;
  private curOffY = CAMERA_PRESETS.isometric.offsetY;
  private curOffZ = CAMERA_PRESETS.isometric.offsetZ;
  private curLookY = CAMERA_PRESETS.isometric.lookY;
  private curFov = CAMERA_PRESETS.isometric.fov;

  private lastStageId: RenderState['stageId'] | null = null;
  private width = 1280;
  private height = 720;
  private readonly isMobile: boolean;
  private cutsceneMode = false;
  private quality: GraphicsQuality = 'high';

  constructor(canvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement, atlas: SpriteAtlas) {
    this.canvas = canvas;
    this.isMobile =
      (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)) ||
      (typeof navigator !== 'undefined' && /Android|Mobile/i.test(navigator.userAgent));

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090d14');

    this.camera = new THREE.PerspectiveCamera(CAMERA_PRESETS.isometric.fov, 16 / 9, 0.5, 160);

    this.environment = new Environment3D(this.scene, this.renderer);
    this.models = new Models3D(this.scene);
    this.vfx = new Vfx3D(this.scene);
    this.overlay = new Overlay2D(overlayCanvas, atlas);

    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight));
    this.width = w;
    this.height = h;

    const maxPr = this.quality === 'low' ? 1.0 : this.quality === 'medium' ? 1.25 : this.isMobile ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));
    this.renderer.setSize(w, h, false);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.overlay.resize(w, h);
  }

  public getViewportSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public setCutsceneMode(active: boolean): void {
    this.cutsceneMode = active;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const maxPr = quality === 'low' ? 1.0 : quality === 'medium' ? 1.25 : this.isMobile ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.needsUpdate = true;
    this.environment.setGraphicsQuality(quality);
    this.resize();
  }

  public cycleCameraMode(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.cameraMode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this.cameraMode = next;
    return next;
  }

  public render(state: RenderState): void {
    // Switch stage environment cleanly when stage changes
    if (this.lastStageId !== state.stageId) {
      this.environment.setStage(state.stageId);
      this.lastStageId = state.stageId;
    }

    const targetX = toWorldX(state.cameraX);
    const targetZ = toWorldZ(state.cameraY);

    if (!this.camInitialized || Math.hypot(targetX - this.curCamX, targetZ - this.curCamZ) > 20) {
      this.curCamX = targetX;
      this.curCamZ = targetZ;
      this.camInitialized = true;
    } else {
      const follow = 0.22;
      this.curCamX += (targetX - this.curCamX) * follow;
      this.curCamZ += (targetZ - this.curCamZ) * follow;
    }

    // Smoothly transition between camera angle presets (+ portrait adaptation / cinematic cutscene framing)
    const preset = CAMERA_PRESETS[this.cameraMode];
    const aspect = this.width / Math.max(1, this.height);
    const portraitFactor = aspect < 1.15 ? Math.min(1, (1.15 - aspect) / 0.65) : 0;
    const distScale = 1 + portraitFactor * 0.45;
    const nowSec = performance.now() * 0.001;
    const targetOffX = this.cutsceneMode
      ? Math.sin(nowSec * 0.42) * 3.8
      : preset.offsetX * distScale;
    const targetOffY = this.cutsceneMode
      ? 10.5 * (1 + portraitFactor * 0.25)
      : preset.offsetY * distScale;
    const targetOffZ = this.cutsceneMode
      ? 14.5 * (1 + portraitFactor * 0.28)
      : preset.offsetZ * distScale;
    const targetLookY = this.cutsceneMode ? 1.2 : preset.lookY;
    const targetFov = (this.cutsceneMode ? 44 : preset.fov) + portraitFactor * 10;

    const presetLerp = this.cutsceneMode ? 0.09 : 0.14;
    this.curOffX += (targetOffX - this.curOffX) * presetLerp;
    this.curOffY += (targetOffY - this.curOffY) * presetLerp;
    this.curOffZ += (targetOffZ - this.curOffZ) * presetLerp;
    this.curLookY += (targetLookY - this.curLookY) * presetLerp;

    if (Math.abs(targetFov - this.curFov) > 0.05) {
      this.curFov += (targetFov - this.curFov) * presetLerp;
      this.camera.fov = this.curFov;
      this.camera.updateProjectionMatrix();
    }

    // Decaying 3D camera shake
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (state.shakeTimer > 0 && state.shakeIntensity > 0) {
      const mag = Math.min(1.6, state.shakeIntensity * 0.045 * Math.min(1, state.shakeTimer * 4));
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag * 0.55;
      shakeZ = (Math.random() * 2 - 1) * mag;
    }

    // Gentle cinematic sway only when showcasing the empty idle menu backdrop
    const isIdleMenu = !this.cutsceneMode && state.enemies.length === 0 && state.elapsedSec === 0;
    const swayX = isIdleMenu ? Math.sin(performance.now() * 0.00035) * 2.8 : 0;
    const swayZ = isIdleMenu ? Math.cos(performance.now() * 0.00028) * 1.4 : 0;

    this.camera.position.set(
      this.curCamX + this.curOffX + shakeX + swayX,
      this.curOffY + shakeY,
      this.curCamZ + this.curOffZ + shakeZ + swayZ
    );
    this.camera.lookAt(
      this.curCamX + shakeX * 0.35,
      this.curLookY,
      this.curCamZ + shakeZ * 0.35
    );
    this.camera.updateMatrixWorld();

    // Update 3D world, lights, articulated/instanced models, and VFX
    this.environment.resetActionLights();
    this.environment.update(state.stageId, this.curCamX, this.curCamZ, state.elapsedSec);
    this.models.update(state, state.elapsedSec, this.environment);
    this.vfx.update(state, state.elapsedSec, this.environment);

    // Render 3D scene + crisp projected 2D overlay
    this.renderer.render(this.scene, this.camera);
    this.overlay.render(state, this.camera);
  }

  public dispose(): void {
    this.vfx.dispose();
    this.models.dispose();
    this.environment.dispose();
    this.renderer.dispose();
  }
}
