// Pure client-side 256-bit Bitcoin key inspection utilities (zero external deps).
// Educational visualization only — never connects to any network or wallet.

export const SECP256K1_ORDER = BigInt(
  "0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141"
);

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function normalizeHexKey(hexKey) {
  if (typeof hexKey !== "string") return "0".repeat(64);
  const cleaned = hexKey.replace(/^0x/i, "").replace(/[^0-9a-fA-F]/g, "");
  return cleaned.padStart(64, "0").slice(-64).toUpperCase();
}

export function hexToBits(hexKey) {
  const norm = normalizeHexKey(hexKey);
  const bits = new Array(256);
  for (let i = 0; i < 64; i++) {
    const nibble = parseInt(norm[i], 16);
    const base = i * 4;
    bits[base] = (nibble >> 3) & 1;
    bits[base + 1] = (nibble >> 2) & 1;
    bits[base + 2] = (nibble >> 1) & 1;
    bits[base + 3] = nibble & 1;
  }
  return bits;
}

export function isValidSecp256k1Key(hexKey) {
  const norm = normalizeHexKey(hexKey);
  const val = BigInt("0x" + norm);
  return val >= 1n && val < SECP256K1_ORDER;
}

export function computeKeyMetrics(hexKey) {
  const norm = normalizeHexKey(hexKey);
  const bits = hexToBits(norm);
  let ones = 0;
  let leadingZeros = 0;
  let countingZeros = true;
  for (let i = 0; i < 256; i++) {
    if (bits[i] === 1) {
      ones++;
      countingZeros = false;
    } else if (countingZeros) {
      leadingZeros++;
    }
  }
  const zeros = 256 - ones;
  const p1 = ones / 256;
  const p0 = zeros / 256;
  const entropy =
    (p1 > 0 ? -p1 * Math.log2(p1) : 0) + (p0 > 0 ? -p0 * Math.log2(p0) : 0);

  return {
    hex: norm,
    bits,
    ones,
    zeros,
    leadingZeros,
    entropyBitsPerBit: entropy,
    validSecp256k1: isValidSecp256k1Key(norm),
    chunks: norm.match(/.{1,8}/g) || [],
  };
}

export function encodeBase58(bytes) {
  let num = 0n;
  for (let i = 0; i < bytes.length; i++) {
    num = (num << 8n) + BigInt(bytes[i]);
  }
  let encoded = "";
  while (num > 0n) {
    const rem = Number(num % 58n);
    encoded = BASE58_ALPHABET[rem] + encoded;
    num /= 58n;
  }
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    encoded = "1" + encoded;
  }
  return encoded || "1";
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Compute standard mainnet compressed Bitcoin WIF (Wallet Import Format)
 * using native Web Crypto SHA-256 double-hash Base58Check.
 */
export async function computeBitcoinWif(hexKey) {
  const norm = normalizeHexKey(hexKey);
  if (!isValidSecp256k1Key(norm)) return null;
  if (typeof crypto === "undefined" || !crypto.subtle) return null;

  const keyBytes = hexToBytes(norm);
  // 0x80 (mainnet private key prefix) + 32-byte key + 0x01 (compressed pubkey flag)
  const payload = new Uint8Array(34);
  payload[0] = 0x80;
  payload.set(keyBytes, 1);
  payload[33] = 0x01;

  const h1 = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
  const h2 = new Uint8Array(await crypto.subtle.digest("SHA-256", h1));

  const full = new Uint8Array(38);
  full.set(payload, 0);
  full.set(h2.subarray(0, 4), 34);
  return encodeBase58(full);
}
