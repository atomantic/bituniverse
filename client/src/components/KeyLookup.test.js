import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "../utils/router";
import { compareHexKeys } from "../utils/keyspaceHierarchy";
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
        <KeyLookup active onClose={() => {}} />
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
        <KeyLookup active onClose={() => {}} />
      </StaticRouter>
    );
    expect(html).toContain('aria-label="Public text"');
    expect(html).not.toMatch(/autofocus/i);
  });
});
