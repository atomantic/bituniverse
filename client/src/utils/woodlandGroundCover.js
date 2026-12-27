import { createSeededRandom } from "./sceneKit";

const FLOWER_COLORS = ["#ff6688", "#ffdd44", "#aa66ff", "#ff8844", "#ffffff"];

// PlaneGeometry's two triangles in each cell share the bottom-left to
// top-right diagonal. Interpolate its actual Float32 vertices: the procedural
// height function may jump at terraces, but the rendered surface is linear
// within each triangle. O(1) per candidate, with no per-frame raycasts.
function surfaceHeight(geometry, x, z) {
  const { width, height, widthSegments, heightSegments } = geometry.parameters;
  const positions = geometry.attributes.position;
  const col = Math.max(0, Math.min(widthSegments - 1, Math.floor((x / width + 0.5) * widthSegments)));
  const row = Math.max(0, Math.min(heightSegments - 1, Math.floor((z / height + 0.5) * heightSegments)));
  const stride = widthSegments + 1;
  const a = row * stride + col;
  const b = a + stride;
  const c = b + 1;
  const d = a + 1;
  const u = (x - positions.getX(a)) / (positions.getX(d) - positions.getX(a));
  const v = (z - positions.getZ(a)) / (positions.getZ(b) - positions.getZ(a));

  if (u + v <= 1) {
    return positions.getY(a) * (1 - u - v) + positions.getY(d) * u + positions.getY(b) * v;
  }
  return positions.getY(c) * (u + v - 1) + positions.getY(d) * (1 - v) + positions.getY(b) * (1 - u);
}

export function buildWoodlandGroundCover(seedVal, cfg, terrainGeometry) {
  const random = createSeededRandom(`ground-cover:${seedVal}`);
  const grass = [];
  const flowers = [];
  for (let i = 0; i < 320; i++) {
    const x = (random() - 0.5) * (cfg.slabW - 2.2);
    const z = (random() - 0.5) * (cfg.slabD - 2.2);
    const y = surfaceHeight(terrainGeometry, x, z);
    if (y < cfg.streamY + 0.35) continue;

    const scale = 0.65 + random() * 0.7;
    const rotation = random() * Math.PI * 2;
    grass.push({ x, y: y + 0.16 * scale, z, scale, rotation });
    if (random() < 0.15) {
      const color = FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length)];
      flowers.push({ x, y: y + 0.31 * scale, z, scale, rotation, color });
    }
  }
  return { grass, flowers };
}
