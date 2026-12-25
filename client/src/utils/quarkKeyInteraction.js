import { describeBitScale, keyToLocation } from "./keyspaceHierarchy";
import { generateGalaxyName } from "./galaxyNames";
import { superscript } from "./bruteForce";

export const BIT_ONE_ACCENT = "#ff61d8";
export const BIT_ZERO_ACCENT = "#4df4ff";

/**
 * Flip a single bit (cellIndex 0 = MSB bit 255, cellIndex 255 = LSB bit 0)
 * of a 256-bit hexadecimal key and describe the cosmic jump across BitUniverse.
 */
export function flipHexBit(hexKey, cellIndex) {
  if (typeof hexKey !== "string") return null;
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex > 255) return null;
  const cleaned = hexKey.replace(/^0x/i, "").replace(/\s/g, "");
  if (!/^[0-9a-fA-F]{1,64}$/.test(cleaned)) return null;

  const padded = cleaned.padStart(64, "0").toUpperCase();
  const bit = 255 - cellIndex;
  const value = BigInt("0x" + padded);
  const from = Number((value >> BigInt(bit)) & 1n);
  const to = from ^ 1;
  const nextValue = value ^ (1n << BigInt(bit));
  const nextHex = nextValue.toString(16).padStart(64, "0").toUpperCase();
  const prevLocation = keyToLocation(padded);
  const location = keyToLocation(nextHex);
  const scale = describeBitScale(bit);

  return {
    cellIndex,
    bit,
    from,
    to,
    nextHex,
    location,
    scale,
    galaxyChanged: prevLocation.galaxyId !== location.galaxyId,
    galaxyName: generateGalaxyName(location.galaxyId),
  };
}

/**
 * Format 3D SceneCallout content for a hovered bit crystal on the Level-12 superstring.
 */
export function formatBitCallout(cellIndex, bitValue) {
  const safeIdx = Math.max(0, Math.min(255, Math.floor(Number(cellIndex) || 0)));
  const bit = 255 - safeIdx;
  const scale = describeBitScale(bit);
  const isOne = Boolean(bitValue);
  return {
    bit,
    title: `Bit ${bit} · ${isOne ? 1 : 0}`,
    subtitle: `2${superscript(bit)} · ${scale.jumpText}`,
    action: "Click to flip",
    accent: isOne ? BIT_ONE_ACCENT : BIT_ZERO_ACCENT,
  };
}

/**
 * Format concise HUD copy describing a completed 3D bit flip and the scale crossed.
 */
export function formatBitFlipSummary(flip) {
  if (!flip) return null;
  const verb = flip.scale?.level?.id === "galaxy" ? "Jumped" : "Moved";
  return {
    bitLabel: `Bit ${flip.bit}`,
    transitionLabel: `${flip.from} → ${flip.to}`,
    jumpLabel: `${verb} ${flip.scale.jumpText}`,
    destinationLabel: flip.galaxyChanged ? flip.galaxyName : null,
  };
}

/**
 * Raycast across multiple 3D targets and return the closest valid hit by ray distance.
 * Prevents background objects (such as outer sibling keys) from intercepting hover
 * when the pointer is directly over a foreground object (such as the 256-bit superstring).
 */
export function pickClosestTarget(raycaster, targets) {
  if (!raycaster || !Array.isArray(targets)) return null;
  let best = null;
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (!target?.object) continue;
    const hits = raycaster.intersectObject(target.object, false);
    if (!hits || hits.length === 0) continue;
    const hit = hits[0];
    const index = target.extractHit ? target.extractHit(hit) : (hit.instanceId ?? null);
    if (index == null) continue;
    const distance = typeof hit.distance === "number" ? hit.distance : Infinity;
    if (!best || distance < best.distance) {
      best = { kind: target.kind, index, distance, hit };
    }
  }
  return best;
}
