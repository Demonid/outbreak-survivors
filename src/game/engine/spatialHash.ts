export interface SpatialItem {
  x: number;
  y: number;
}

/**
 * Fast fixed-cell spatial hash for proximity queries, collision checks,
 * nearest-enemy targeting, and enemy soft separation.
 */
export class SpatialHash<T extends SpatialItem> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly activeBuckets: T[][] = [];

  constructor(cellSize = 96) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private hashKey(cx: number, cy: number): number {
    // Pack two signed 16-bit cell indices into a safe 32-bit integer key.
    // Offset by 32768 to stay strictly non-negative up to ±3,145,728 px world space.
    return ((cx + 32768) & 0xffff) | (((cy + 32768) & 0xffff) << 16);
  }

  /**
   * Empties all occupied buckets while keeping arrays pooled to avoid GC churn.
   */
  clear(): void {
    for (let i = 0; i < this.activeBuckets.length; i++) {
      this.activeBuckets[i].length = 0;
    }
    this.activeBuckets.length = 0;
  }

  insert(entity: T): void {
    const cx = Math.floor(entity.x * this.invCellSize);
    const cy = Math.floor(entity.y * this.invCellSize);
    const key = this.hashKey(cx, cy);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    if (bucket.length === 0) {
      this.activeBuckets.push(bucket);
    }
    bucket.push(entity);
  }

  /**
   * Returns all entities whose center lies within `radius` of `(x, y)`.
   * Pass a reusable `out` array in hot loops to avoid allocations.
   */
  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCy = Math.floor((y - radius) * this.invCellSize);
    const maxCy = Math.floor((y + radius) * this.invCellSize);
    const r2 = radius * radius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.hashKey(cx, cy));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dy = item.y - y;
          if (dx * dx + dy * dy <= r2) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  /**
   * Returns the nearest entity within `maxRadius` matching optional `filter`, or null.
   */
  findNearest(
    x: number,
    y: number,
    maxRadius: number,
    filter?: (entity: T) => boolean
  ): T | null {
    const minCx = Math.floor((x - maxRadius) * this.invCellSize);
    const maxCx = Math.floor((x + maxRadius) * this.invCellSize);
    const minCy = Math.floor((y - maxRadius) * this.invCellSize);
    const maxCy = Math.floor((y + maxRadius) * this.invCellSize);

    let best: T | null = null;
    let bestDistSq = maxRadius * maxRadius;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.hashKey(cx, cy));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dy = item.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= bestDistSq) {
            if (filter && !filter(item)) continue;
            bestDistSq = d2;
            best = item;
          }
        }
      }
    }
    return best;
  }

  /**
   * Returns the cell size configured for this spatial hash.
   */
  getCellSize(): number {
    return this.cellSize;
  }
}
