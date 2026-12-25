// Shared 3D WebGL coordinate, camera, and subsystem contracts for Outbreak Survivors.

export const WORLD_SCALE = 0.04; // 25 px = 1 m
export const HOSPITAL_CORRIDOR_HALF_Z = 340 * WORLD_SCALE; // 13.6 m playable half-width
export const HOSPITAL_WALL_Z = 14.4; // Solid corridor wall faces
export const SUBWAY_CORRIDOR_HALF_Z = 11.8; // 295 px playable half-width
export const SUBWAY_WALL_Z = 12.6; // Narrow tunnel wall faces
export const BIOLAB_CORRIDOR_HALF_Z = 16.8; // 420 px playable half-width
export const BIOLAB_WALL_Z = 17.6; // Containment wall faces
export const ROOFTOP_HALF_X = 20.8; // 520 px playable half-width
export const ROOFTOP_HALF_Z = 16.0; // 400 px playable half-depth
export const ROOFTOP_RAIL_X = 21.6; // Parapet rail outer X
export const ROOFTOP_RAIL_Z = 16.8; // Parapet rail outer Z

export type CameraMode = 'isometric' | 'tactical' | 'topdown';

export const CAMERA_MODES: CameraMode[] = ['isometric', 'tactical', 'topdown'];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  isometric: 'ISOMÉTRICA',
  tactical: 'TÁCTICA',
  topdown: 'CENITAL',
};

export interface CameraPreset {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  lookY: number;
  fov: number;
}

export const CAMERA_PRESETS: Record<CameraMode, CameraPreset> = {
  isometric: { offsetX: 0, offsetY: 24, offsetZ: 20, lookY: 0.4, fov: 42 },
  tactical: { offsetX: 0, offsetY: 14.5, offsetZ: 16.5, lookY: 0.8, fov: 45 },
  topdown: { offsetX: 0, offsetY: 32, offsetZ: 9, lookY: 0, fov: 42 },
};

export function toWorldX(x: number): number {
  return x * WORLD_SCALE;
}

export function toWorldZ(y: number): number {
  return y * WORLD_SCALE;
}

export interface ActionLightAllocator {
  allocateActionLight(
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number
  ): void;
}
