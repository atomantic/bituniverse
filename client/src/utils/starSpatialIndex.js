/**
 * Compact typed-array 3D uniform grid spatial index for fast, allocation-free
 * ray picking against 280,000+ galaxy stars.
 */

const DEFAULT_NX = 24;
const DEFAULT_NY = 12;
const DEFAULT_NZ = 24;
const EPS = 1e-12;

function clampInt(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Build a flat CSR (Compressed Sparse Row) 3D spatial grid over a packed
 * Float32Array of xyz star positions.
 */
export function buildStarSpatialIndex(
  positions,
  { nx = DEFAULT_NX, ny = DEFAULT_NY, nz = DEFAULT_NZ } = {}
) {
  const count = positions ? Math.floor(positions.length / 3) : 0;
  const cellCount = nx * ny * nz;

  if (count === 0) {
    return {
      positions: positions || new Float32Array(0),
      count: 0,
      nx,
      ny,
      nz,
      minX: 0,
      minY: 0,
      minZ: 0,
      maxX: 0,
      maxY: 0,
      maxZ: 0,
      cellX: 1,
      cellY: 1,
      cellZ: 1,
      invCellX: 1,
      invCellY: 1,
      invCellZ: 1,
      offsets: new Int32Array(cellCount + 1),
      indices: new Int32Array(0),
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const x = positions[i3];
    const y = positions[i3 + 1];
    const z = positions[i3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const spanX = maxX > minX ? maxX - minX : 1;
  const spanY = maxY > minY ? maxY - minY : 1;
  const spanZ = maxZ > minZ ? maxZ - minZ : 1;
  const cellX = spanX / nx;
  const cellY = spanY / ny;
  const cellZ = spanZ / nz;
  const invCellX = nx / spanX;
  const invCellY = ny / spanY;
  const invCellZ = nz / spanZ;
  const maxIx = nx - 1;
  const maxIy = ny - 1;
  const maxIz = nz - 1;

  const counts = new Int32Array(cellCount);
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const ix = clampInt(((positions[i3] - minX) * invCellX) | 0, 0, maxIx);
    const iy = clampInt(((positions[i3 + 1] - minY) * invCellY) | 0, 0, maxIy);
    const iz = clampInt(((positions[i3 + 2] - minZ) * invCellZ) | 0, 0, maxIz);
    counts[(ix * ny + iy) * nz + iz]++;
  }

  const offsets = new Int32Array(cellCount + 1);
  let sum = 0;
  for (let c = 0; c < cellCount; c++) {
    offsets[c] = sum;
    sum += counts[c];
    counts[c] = offsets[c];
  }
  offsets[cellCount] = sum;

  const indices = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const ix = clampInt(((positions[i3] - minX) * invCellX) | 0, 0, maxIx);
    const iy = clampInt(((positions[i3 + 1] - minY) * invCellY) | 0, 0, maxIy);
    const iz = clampInt(((positions[i3 + 2] - minZ) * invCellZ) | 0, 0, maxIz);
    const cell = (ix * ny + iy) * nz + iz;
    indices[counts[cell]++] = i;
  }

  return {
    positions,
    count,
    nx,
    ny,
    nz,
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    cellX,
    cellY,
    cellZ,
    invCellX,
    invCellY,
    invCellZ,
    offsets,
    indices,
  };
}

/**
 * Pick the star with the smallest angular offset from a local-space ray
 * (minimizing perpendicular distance / max(along-ray distance, 1)), matching
 * Three.js Points.raycast within `threshold` and `[near, far]`.
 *
 * Returns the star index or -1 if no star lies within the pick cone.
 */
export function pickStarInSpatialIndex(
  index,
  ox,
  oy,
  oz,
  dirX,
  dirY,
  dirZ,
  threshold,
  { near = 0, far = Infinity } = {}
) {
  if (!index || index.count === 0 || !(threshold > 0)) return -1;

  const dirLen = Math.hypot(dirX, dirY, dirZ);
  if (!(dirLen > 0)) return -1;
  const dx = dirX / dirLen;
  const dy = dirY / dirLen;
  const dz = dirZ / dirLen;

  const {
    positions,
    nx,
    ny,
    nz,
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    cellX,
    cellY,
    cellZ,
    invCellX,
    invCellY,
    invCellZ,
    offsets,
    indices,
  } = index;

  // Clip ray against grid AABB expanded by threshold on all sides
  let tEnter = near > 0 ? near : 0;
  let tExit = far;

  if (Math.abs(dx) > EPS) {
    const invD = 1 / dx;
    const t1 = (minX - threshold - ox) * invD;
    const t2 = (maxX + threshold - ox) * invD;
    const lo = t1 < t2 ? t1 : t2;
    const hi = t1 < t2 ? t2 : t1;
    if (lo > tEnter) tEnter = lo;
    if (hi < tExit) tExit = hi;
  } else if (ox < minX - threshold || ox > maxX + threshold) {
    return -1;
  }

  if (Math.abs(dy) > EPS) {
    const invD = 1 / dy;
    const t1 = (minY - threshold - oy) * invD;
    const t2 = (maxY + threshold - oy) * invD;
    const lo = t1 < t2 ? t1 : t2;
    const hi = t1 < t2 ? t2 : t1;
    if (lo > tEnter) tEnter = lo;
    if (hi < tExit) tExit = hi;
  } else if (oy < minY - threshold || oy > maxY + threshold) {
    return -1;
  }

  if (Math.abs(dz) > EPS) {
    const invD = 1 / dz;
    const t1 = (minZ - threshold - oz) * invD;
    const t2 = (maxZ + threshold - oz) * invD;
    const lo = t1 < t2 ? t1 : t2;
    const hi = t1 < t2 ? t2 : t1;
    if (lo > tEnter) tEnter = lo;
    if (hi < tExit) tExit = hi;
  } else if (oz < minZ - threshold || oz > maxZ + threshold) {
    return -1;
  }

  if (tExit < tEnter) return -1;

  const thresholdSq = threshold * threshold;
  const maxIx = nx - 1;
  const maxIy = ny - 1;
  const maxIz = nz - 1;
  const hasDx = Math.abs(dx) > EPS;
  const hasDy = Math.abs(dy) > EPS;
  const invDx = hasDx ? 1 / dx : 0;
  const invDy = hasDy ? 1 / dy : 0;

  const xa = ox + tEnter * dx;
  const xb = ox + tExit * dx;
  const xMinSeg = (xa < xb ? xa : xb) - threshold;
  const xMaxSeg = (xa < xb ? xb : xa) + threshold;
  const ixStart = clampInt(Math.floor((xMinSeg - minX) * invCellX), 0, maxIx);
  const ixEnd = clampInt(Math.floor((xMaxSeg - minX) * invCellX), 0, maxIx);

  let bestIndex = -1;
  let bestScoreSq = Infinity;

  for (let ix = ixStart; ix <= ixEnd; ix++) {
    const cMinX = minX + ix * cellX - threshold;
    const cMaxX = minX + (ix + 1) * cellX + threshold;

    let tx0 = tEnter;
    let tx1 = tExit;
    if (hasDx) {
      const t1 = (cMinX - ox) * invDx;
      const t2 = (cMaxX - ox) * invDx;
      const lo = t1 < t2 ? t1 : t2;
      const hi = t1 < t2 ? t2 : t1;
      if (lo > tx0) tx0 = lo;
      if (hi < tx1) tx1 = hi;
      if (tx1 < tx0) continue;
    } else if (ox < cMinX || ox > cMaxX) {
      continue;
    }

    const ya = oy + tx0 * dy;
    const yb = oy + tx1 * dy;
    const yMinSeg = (ya < yb ? ya : yb) - threshold;
    const yMaxSeg = (ya < yb ? yb : ya) + threshold;
    const iyStart = clampInt(Math.floor((yMinSeg - minY) * invCellY), 0, maxIy);
    const iyEnd = clampInt(Math.floor((yMaxSeg - minY) * invCellY), 0, maxIy);

    for (let iy = iyStart; iy <= iyEnd; iy++) {
      const cMinY = minY + iy * cellY - threshold;
      const cMaxY = minY + (iy + 1) * cellY + threshold;

      let ty0 = tx0;
      let ty1 = tx1;
      if (hasDy) {
        const t1 = (cMinY - oy) * invDy;
        const t2 = (cMaxY - oy) * invDy;
        const lo = t1 < t2 ? t1 : t2;
        const hi = t1 < t2 ? t2 : t1;
        if (lo > ty0) ty0 = lo;
        if (hi < ty1) ty1 = hi;
        if (ty1 < ty0) continue;
      } else if (oy < cMinY || oy > cMaxY) {
        continue;
      }

      const za = oz + ty0 * dz;
      const zb = oz + ty1 * dz;
      const zMinSeg = (za < zb ? za : zb) - threshold;
      const zMaxSeg = (za < zb ? zb : za) + threshold;
      const izStart = clampInt(Math.floor((zMinSeg - minZ) * invCellZ), 0, maxIz);
      const izEnd = clampInt(Math.floor((zMaxSeg - minZ) * invCellZ), 0, maxIz);

      const cellBase = (ix * ny + iy) * nz;
      for (let iz = izStart; iz <= izEnd; iz++) {
        const cell = cellBase + iz;
        const start = offsets[cell];
        const end = offsets[cell + 1];
        for (let k = start; k < end; k++) {
          const starIdx = indices[k];
          const p3 = starIdx * 3;
          const vx = positions[p3] - ox;
          const vy = positions[p3 + 1] - oy;
          const vz = positions[p3 + 2] - oz;
          const proj = vx * dx + vy * dy + vz * dz;
          if (proj < near || proj > far) continue;

          const rx = vx - proj * dx;
          const ry = vy - proj * dy;
          const rz = vz - proj * dz;
          const perpSq = rx * rx + ry * ry + rz * rz;
          if (perpSq >= thresholdSq) continue;

          const denom = proj > 1 ? proj * proj : 1;
          const scoreSq = perpSq / denom;
          if (
            scoreSq < bestScoreSq ||
            (scoreSq === bestScoreSq && (bestIndex === -1 || starIdx < bestIndex))
          ) {
            bestScoreSq = scoreSq;
            bestIndex = starIdx;
          }
        }
      }
    }
  }

  return bestIndex;
}
