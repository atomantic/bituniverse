import {
  normalizeHexKey,
  hexToBits,
  isValidSecp256k1Key,
  computeKeyMetrics,
  computeBitcoinWif,
} from "./bitcoinKeyUtils";

describe("bitcoinKeyUtils", () => {
  it("normalizes short hex keys and strips prefixes", () => {
    expect(normalizeHexKey("0xff")).toBe("0".repeat(62) + "FF");
    expect(normalizeHexKey("1")).toBe("0".repeat(63) + "1");
  });

  it("expands hex keys into exact 256-bit arrays", () => {
    const bits = hexToBits("0".repeat(63) + "A"); // 1010
    expect(bits).toHaveLength(256);
    expect(bits.slice(252)).toEqual([1, 0, 1, 0]);
    expect(bits.slice(0, 252).every((b) => b === 0)).toBe(true);
  });

  it("validates secp256k1 private key range accurately", () => {
    expect(isValidSecp256k1Key("0".repeat(64))).toBe(false);
    expect(isValidSecp256k1Key("0".repeat(63) + "1")).toBe(true);
    expect(isValidSecp256k1Key("F".repeat(64))).toBe(false);
    expect(
      isValidSecp256k1Key(
        "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364140"
      )
    ).toBe(true);
    expect(
      isValidSecp256k1Key(
        "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141"
      )
    ).toBe(false);
  });

  it("computes accurate Hamming weight and metrics", () => {
    const m = computeKeyMetrics("F".repeat(32) + "0".repeat(32));
    expect(m.ones).toBe(128);
    expect(m.zeros).toBe(128);
    expect(m.leadingZeros).toBe(0);
    expect(m.entropyBitsPerBit).toBeCloseTo(1.0, 5);
    expect(m.chunks).toHaveLength(8);
  });

  it("computes standard Bitcoin compressed WIF for private key 1", async () => {
    // Known canonical Bitcoin test vector: private key 0x01 compressed WIF = KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn
    const wif = await computeBitcoinWif("0".repeat(63) + "1");
    expect(wif).toBe("KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn");
  });
});
