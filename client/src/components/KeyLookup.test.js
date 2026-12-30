// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import { StaticRouter } from "../utils/router";
import { compareHexKeys, keyToLocation } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";
import KeyLookup, {
  PHRASE_EXAMPLES,
  HEX_EXAMPLES,
  hashPhrase,
  tweakPhraseOneChar,
  incrementHexValue,
  formatComparisonLabel,
} from "./KeyLookup";

describe("KeyLookup helpers and avalanche behavior", () => {
  it("tweaks a single character deterministically across letters, digits, punctuation, and whitespace", () => {
    expect(tweakPhraseOneChar("Hello, universe")).toBe("Hello, universf");
    expect(tweakPhraseOneChar("Voyager 1")).toBe("Voyager 2");
    expect(tweakPhraseOneChar("buzz")).toBe("buzy");
    expect(tweakPhraseOneChar("XYZ")).toBe("XYY");
    expect(tweakPhraseOneChar("99")).toBe("98");
    expect(tweakPhraseOneChar("wow!")).toBe("wow?");
    expect(tweakPhraseOneChar("hello   ")).toBe("hellp   ");
    expect(tweakPhraseOneChar("")).toBe(PHRASE_EXAMPLES[0]);
  });

  it("increments hex values by +1 and wraps cleanly at 2^256", () => {
    expect(incrementHexValue("0")).toBe("1");
    expect(incrementHexValue("0xFF")).toBe("100");
    expect(incrementHexValue("F".repeat(64))).toBe("0");
    expect(incrementHexValue("invalid")).toBe("1");
  });

  it("formats comparison labels cleanly for phrases and hex values", () => {
    expect(formatComparisonLabel("Hello, universe", true)).toBe("“Hello, universe”");
    expect(formatComparisonLabel("A very long public demonstration phrase", true)).toMatch(/^“.*…”$/);
    expect(formatComparisonLabel("0x1", false)).toBe("0x1");
    expect(formatComparisonLabel("8" + "0".repeat(63), false)).toBe("0x8000…0000");
  });

  it("hashes with real SHA-256", async () => {
    // FIPS 180-2 test vector.
    expect(await hashPhrase("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("demonstrates a textbook SHA-256 avalanche when changing one character of the default phrase", async () => {
    const a = await hashPhrase("Hello, universe");
    const b = await hashPhrase(tweakPhraseOneChar("Hello, universe"));
    const diff = compareHexKeys(a, b);
    expect(diff).not.toBeNull();
    expect(diff.flippedBits).toBeGreaterThan(100);
    expect(diff.flippedBits).toBeLessThan(156);
    expect(diff.scale.level.id).toBe("galaxy");
    expect(diff.scale.jumpText).toContain("billion galaxies");
  });

  it("renders accessible example chips and form controls", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <KeyLookup onClose={() => {}} />
      </StaticRouter>
    );
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Public examples"');
    for (const example of PHRASE_EXAMPLES) {
      expect(html).toContain(example);
    }
    expect(HEX_EXAMPLES.length).toBe(4);
    expect(html).toContain('type="submit"');
  });

  // Regression for #127: autoFocus runs before Modal's showModal(), which then moves
  // focus to Close. Focus must be applied by an effect, not the autofocus attribute.
  it("does not rely on the autofocus attribute for the phrase field", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <KeyLookup onClose={() => {}} />
      </StaticRouter>
    );
    expect(html).toContain('aria-label="Public text"');
    expect(html).not.toMatch(/autofocus/i);
  });
});

describe("KeyLookup interactions", () => {
  const HASH_ERROR = "Hashing requires HTTPS or localhost. Hex lookup is still available.";
  const HEX_ERROR = "Use only digits and letters A–F, up to 64 digits.";
  let root;

  const input = () => document.querySelector("input");
  const card = () => document.querySelector(".lookup-card");
  const shownHex = () => document.querySelector(".lookup-hex")?.textContent ?? null;
  const pill = () => document.querySelector(".lookup-avalanche-pill")?.textContent ?? null;
  const button = (text) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
  const click = (text) => {
    const b = button(text);
    if (!b) throw new Error("no button: " + text);
    return act(async () => b.click());
  };
  const type = (value) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input(), value);
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
  // Real digests settle outside React's queue, so flush inside act on every poll.
  const waitFor = (assertion) =>
    vi.waitFor(async () => {
      await act(async () => {});
      assertion();
    });
  const digestOf = async (phrase) => (await hashPhrase(phrase)).toUpperCase();
  const pillFor = (before, after) => {
    const { flippedBits, flippedPercent } = compareHexKeys(before, after);
    return `${flippedBits}/256 bits (${flippedPercent}%)`;
  };
  const expectDestination = (hex) => {
    const { galaxyId, starId, planetId } = keyToLocation(hex);
    expect(shownHex()).toBe(hex);
    expect(card().querySelector("strong").textContent).toBe(generateGalaxyName(galaxyId));
    expect(card().textContent).toContain(`Star ${starId} · Planet ${planetId}`);
    expect(card().textContent).toContain(`Galaxy #${galaxyId.toLocaleString("en-US")}`);
  };
  const expectActions = (enabled) => {
    expect(button("Jump").disabled).toBe(!enabled);
    expect(button("Trace route").disabled).toBe(!enabled);
  };

  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () =>
      root.render(
        <StaticRouter location="/galaxy/0">
          <KeyLookup onClose={() => {}} onTrace={() => {}} />
        </StaticRouter>
      )
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("maps a chosen or typed phrase to its digest and destination", async () => {
    expectActions(false);
    for (const [enter, phrase] of [
      [() => click("BitUniverse"), "BitUniverse"],
      [() => type("a public phrase"), "a public phrase"],
    ]) {
      const hex = await digestOf(phrase);
      await enter();
      await waitFor(() => expect(shownHex()).toBe(hex));
      expect(input().value).toBe(phrase);
      expectDestination(hex);
      expectActions(true);
    }
  });

  it("compares a one-letter change and reverts it", async () => {
    const phrase = "Hello, universe";
    const before = await digestOf(phrase);
    const after = await digestOf(tweakPhraseOneChar(phrase));
    await click(phrase);
    await waitFor(() => expect(shownHex()).toBe(before));
    expect(pill()).toBeNull();

    await click("Change 1 letter");
    await waitFor(() => expect(shownHex()).toBe(after));
    expect(input().value).toBe(tweakPhraseOneChar(phrase));
    expect(pill()).toBe(pillFor(before, after));
    expect(card().textContent).toContain(`vs “${phrase}”`);

    await click("Revert");
    await waitFor(() => expect(shownHex()).toBe(before));
    expect(input().value).toBe(phrase);
    expect(pill()).toBeNull();
  });

  it("shows an empty-state hint for the selected lookup mode", async () => {
    expect(card().textContent).toContain("type any public phrase");
    await click("Hex lookup");
    expect(card().textContent).toBe("Pick an example above or enter up to 64 hexadecimal digits to map its 256-bit coordinates.");
    expectActions(false);
    await click("Hash a phrase");
    expect(card().textContent).toContain("type any public phrase");
  });

  it("uses singular fingerprint counts at each extreme", async () => {
    await click("Hex lookup");
    await type("1");
    const label = () => card().querySelector(".lookup-fingerprint").getAttribute("aria-label");
    expect(label()).toContain("1 one, 255 zeros");
    await type("F".repeat(63) + "E");
    expect(label()).toMatch(/255 ones, 1 zero(?:,|$)/);
  });

  it("rejects invalid hex and compares a +1 step from a valid key", async () => {
    await click("Hex lookup");
    await type("not hex");
    expect(card().textContent).toBe(HEX_ERROR);
    expectActions(false);

    const before = "2A".padStart(64, "0");
    const after = "2B".padStart(64, "0");
    await type("2a");
    expectDestination(before);
    expectActions(true);
    await click("+1 key");
    expect(input().value).toBe("2B");
    expectDestination(after);
    expect(compareHexKeys(before, after).flippedBits).toBe(1);
    expect(pill()).toBe(pillFor(before, after));
    expect(card().textContent).toContain("vs 0x2A");
  });

  it("explains unavailable Web Crypto and leaves Hex lookup working", async () => {
    vi.spyOn(crypto.subtle, "digest").mockRejectedValue(new Error("insecure context"));
    await type("Voyager 1");
    await waitFor(() => expect(card().textContent).toBe(HASH_ERROR));
    expectActions(false);

    await click("Hex lookup");
    await type("2a");
    expectDestination("2A".padStart(64, "0"));
    expectActions(true);
  });

  describe("stale hashes", () => {
    let pending;
    const settle = (call, outcome, value) =>
      act(async () => {
        pending[call][outcome](value);
        await new Promise((done) => setTimeout(done, 0));
      });
    const bytes = (fill) => new Uint8Array(32).fill(fill).buffer;

    beforeEach(() => {
      pending = [];
      vi.spyOn(crypto.subtle, "digest").mockImplementation(
        () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
      );
    });

    it("keeps the newer phrase when an older digest resolves last", async () => {
      await type("older phrase");
      await type("newer phrase");
      expect(pending).toHaveLength(2);

      await settle(1, "resolve", bytes(0x22));
      expectDestination("22".repeat(32));
      await settle(0, "resolve", bytes(0x11));
      expectDestination("22".repeat(32));
      expect(pill()).toBeNull();
      expectActions(true);
    });

    it.each([
      ["digest", "resolve", bytes(0x11)],
      ["failure", "reject", new Error("late failure")],
    ])("ignores a phrase %s that arrives after switching to Hex lookup", async (_, outcome, value) => {
      await type("older phrase");
      await click("Hex lookup");
      const empty = card().textContent;

      await settle(0, outcome, value);
      expect(card().textContent).toBe(empty);
      expect(shownHex()).toBeNull();
      expectActions(false);
    });
  });
});
