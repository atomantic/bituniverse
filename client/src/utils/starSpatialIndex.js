/** Compact typed-array 3D grid for allocation-free galaxy star picking. */
const NX = 24;
const NY = 12;
const NZ = 24;

/** Build a CSR grid over packed xyz star positions. */
export function buildStarSpatialIndex(positions) {
  const count = positions ? Math.floor(positions.length / 3) : 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = positions[i * 3 + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  if (!count) return {
    positions: positions || new Float32Array(0), count: 0, min: [0, 0, 0], size: [1, 1, 1],
    offsets: new Uint32Array(NX * NY * NZ + 1), indices: new Uint32Array(0), cells: new Uint16Array(0),
  };

  const dims = [NX, NY, NZ];
  const size = dims.map((n, axis) => (max[axis] - min[axis]) / n || 1);
  const cellCount = NX * NY * NZ;
  const cellOf = new Uint16Array(count);
  const offsets = new Uint32Array(cellCount + 1);
  for (let i = 0; i < count; i++) {
    const p = i * 3;
    const cell = (Math.min(NX - 1, Math.floor((positions[p] - min[0]) / size[0])) * NY +
      Math.min(NY - 1, Math.floor((positions[p + 1] - min[1]) / size[1]))) * NZ +
      Math.min(NZ - 1, Math.floor((positions[p + 2] - min[2]) / size[2]));
    cellOf[i] = cell;
    offsets[cell + 1]++;
  }
  for (let c = 1; c <= cellCount; c++) offsets[c] += offsets[c - 1];
  const next = offsets.slice();
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) indices[next[cellOf[i]]++] = i;
  const cells = [];
  for (let c = 0; c < cellCount; c++) if (offsets[c] < offsets[c + 1]) cells.push(c);
  return { positions, count, min, size, offsets, indices, cells: new Uint16Array(cells) };
}

/** Return the lowest-index star with the best angular offset inside the pick cone, or -1. */
export function pickStarInSpatialIndex(index, ox, oy, oz, dirX, dirY, dirZ, threshold,
  { near = 0, far = Infinity } = {}) {
  if (!index?.count || !Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz) ||
      !Number.isFinite(dirX) || !Number.isFinite(dirY) || !Number.isFinite(dirZ) ||
      !(threshold > 0) || !Number.isFinite(threshold) || !(near >= 0) || Number.isNaN(far) || far < near) {
    return -1;
  }
  const length = Math.hypot(dirX, dirY, dirZ);
  if (!(length > 0) || !Number.isFinite(length)) return -1;
  const dx = dirX / length;
  const dy = dirY / length;
  const dz = dirZ / length;
  const { positions, min, size, offsets, indices, cells } = index;
  const reach = Math.hypot(...size) * 0.501 + threshold;
  const reachSq = reach * reach;
  const thresholdSq = threshold * threshold;
  let bestIndex = -1;
  let bestScore = Infinity;

  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c];
    const cx = min[0] + (Math.floor(cell / (NY * NZ)) + 0.5) * size[0] - ox;
    const cy = min[1] + (Math.floor(cell / NZ) % NY + 0.5) * size[1] - oy;
    const cz = min[2] + (cell % NZ + 0.5) * size[2] - oz;
    const along = cx * dx + cy * dy + cz * dz;
    if (cx * cx + cy * cy + cz * cz - along * along > reachSq) continue;

    for (let k = offsets[cell]; k < offsets[cell + 1]; k++) {
      const star = indices[k];
      const p = star * 3;
      const vx = positions[p] - ox;
      const vy = positions[p + 1] - oy;
      const vz = positions[p + 2] - oz;
      const depth = vx * dx + vy * dy + vz * dz;
      if (depth < near || depth > far) continue;
      const rx = vx - depth * dx;
      const ry = vy - depth * dy;
      const rz = vz - depth * dz;
      const offsetSq = rx * rx + ry * ry + rz * rz;
      if (offsetSq >= thresholdSq) continue;
      const score = offsetSq / Math.max(depth * depth, 1);
      if (score < bestScore || (score === bestScore && (bestIndex < 0 || star < bestIndex))) {
        bestScore = score;
        bestIndex = star;
      }
    }
  }
  return bestIndex;
}
