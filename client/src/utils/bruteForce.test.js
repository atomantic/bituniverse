import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TOTAL_KEYS } from "./constants";
import {
  AGE_OF_UNIVERSE_SECONDS,
  AGE_STEP,
  COMPUTER_PRESETS,
  KEYSPACE_LOG10,
  LAST_STEP,
  formatCount,
  formatCoverage,
  formatPow10,
  formatTime,
  insight,
  searchStats,
  spoken,
  stepToSeconds,
} from "./bruteForce";
import BruteForceCalculator from "../components/BruteForceCalculator";
import ScaleComparison from "../components/ScaleComparison";

const AGE = BigInt(AGE_OF_UNIVERSE_SECONDS);
// Numbers are joined with non-breaking spaces; compare them as plain text.
const text = (shown) => shown.replaceAll("\u00a0", " ");
const rateOf = (preset) => preset.value * preset.rate;

describe("Brute-force arithmetic", () => {
  it("keeps computing-power presets strictly increasing", () => {
    const rates = COMPUTER_PRESETS.map(rateOf);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(new Set(rates).size).toBe(rates.length);
    expect(rateOf(COMPUTER_PRESETS[2])).toBe(1e21);
    expect(rateOf(COMPUTER_PRESETS[3])).toBe(1e22);
  });

  it("measures the same keyspace as the rest of the app", () => {
    expect(Math.floor(KEYSPACE_LOG10)).toBe(TOTAL_KEYS.toString().length - 1);
    expect(text(formatPow10(KEYSPACE_LOG10))).toBe("1.16 × 10⁷⁷");
  });

  it("puts both slider labels and the age of the universe on a stop", () => {
    expect(stepToSeconds(0)).toBe(1);
    expect(stepToSeconds(AGE_STEP)).toBeCloseTo(AGE_OF_UNIVERSE_SECONDS, -4);
    expect(stepToSeconds(LAST_STEP) / AGE_OF_UNIVERSE_SECONDS / 1e70).toBeCloseTo(1, 9);
    for (let step = 1; step <= LAST_STEP; step++) {
      expect(stepToSeconds(step)).toBeGreaterThan(stepToSeconds(step - 1));
    }
  });

  it("prints every size the same way", () => {
    expect(text(formatPow10(38.42))).toBe("2.63 × 10³⁸");
    expect(text(formatPow10(-36.42))).toBe("3.80 × 10⁻³⁷");
    expect(text(formatPow10(20.9999))).toBe("1.00 × 10²¹");
    expect(text(formatCount(1e6))).toBe("1 million");
    expect(text(formatCount(115792))).toBe("115.8 thousand");
    expect(text(formatCount(1e21))).toBe("1.00 × 10²¹");
    expect(text(formatTime(1))).toBe("1 second");
    expect(text(formatTime(90))).toBe("1.5 minutes");
    expect(text(formatTime(stepToSeconds(75)))).toBe("1 year");
    expect(text(formatTime(AGE_OF_UNIVERSE_SECONDS))).toBe("13.8 billion years");
    expect(text(formatTime(1.158e-15))).toBe("1.16 × 10⁻¹⁵ seconds");
  });

  it("gives the slider a value a screen reader can say", () => {
    expect(spoken(formatTime(AGE_OF_UNIVERSE_SECONDS))).toBe("13.8 billion years");
    expect(spoken(formatTime(stepToSeconds(LAST_STEP)))).toBe("1.38 times 10 to the 80 years");
    expect(spoken(formatTime(1.158e-15))).toBe("1.16 times 10 to the minus 15 seconds");
    for (let step = 0; step <= LAST_STEP; step++) {
      expect(spoken(formatTime(stepToSeconds(step)))).toMatch(/^[\w ,.]+$/);
    }
  });

  it("counts the doublings still needed, checked against exact integers", () => {
    const checked = 10n ** 22n * AGE; // all computers on Earth for the age of the universe
    const { doublings, exhausted, logShort } = searchStats(1e22, AGE_OF_UNIVERSE_SECONDS);
    expect(exhausted).toBe(false);
    expect(doublings).toBe(125);
    expect(checked * 2n ** BigInt(doublings) >= TOTAL_KEYS).toBe(true);
    expect(checked * 2n ** BigInt(doublings - 1) < TOTAL_KEYS).toBe(true);
    expect((TOTAL_KEYS / checked).toString()).toHaveLength(Math.floor(logShort) + 1);
  });

  it("stops at 100% once every key is checked", () => {
    expect(text(formatCoverage(-32.6))).toBe("100% (every key checked)");
    expect(text(formatCoverage(0))).toBe("100% (every key checked)");
    expect(text(formatCoverage(0.43))).toBe("37.15%");
    expect(text(formatCoverage(0.000001))).toBe("99.99%");
    expect(text(formatCoverage(38.42))).toBe("3.80 × 10⁻³⁷% (essentially 0%)");
  });

  it("never shows raw exponents or a plural of one, at any preset or slider stop", () => {
    for (const preset of COMPUTER_PRESETS) {
      for (let step = 0; step <= LAST_STEP; step++) {
        const seconds = stepToSeconds(step);
        const { logChecked, logShort, totalSeconds, universes } = searchStats(rateOf(preset), seconds);
        const shown = [
          formatTime(seconds),
          formatCount(10 ** logChecked),
          formatCoverage(logShort),
          formatTime(totalSeconds),
          formatCount(universes),
          insight(preset, seconds),
        ].join(" | ");
        expect(shown).not.toMatch(/e[+-]\d|\^|NaN|Infinity|undefined/);
        expect(shown).not.toMatch(/(^|[^\d.])1 (seconds|minutes|hours|days|years|more times)/);
      }
    }
  });

  it("only promises what the numbers support", () => {
    const [laptop, , , everyComputer, everyAtom] = COMPUTER_PRESETS;
    expect(text(insight(everyComputer, AGE_OF_UNIVERSE_SECONDS))).toBe(
      "After 13.8 billion years this setup would have tried 1 key in every 2.66 × 10³⁷. " +
        "To finish in that time, computing power would have to double 125 more times.",
    );
    expect(text(insight(laptop, 1))).toContain("After 1 second this setup would have tried 1 key in every 1.16 × 10⁷¹");
    // Every atom in the universe finishes at once, and says what that assumes.
    expect(text(insight(everyAtom, 1))).toContain("thought experiment");
    expect(text(insight(everyAtom, 1))).toContain("1.16 × 10⁻¹⁵ seconds");
    // Anything slower only finishes on a timescale far beyond the last stars
    // (~10¹⁴ years), which is what its insight says.
    for (const preset of COMPUTER_PRESETS.filter((p) => !p.everyAtom)) {
      const { universes } = searchStats(rateOf(preset), 1);
      expect(universes).toBeGreaterThan(1e6);
      expect(text(insight(preset, stepToSeconds(LAST_STEP)))).toContain("times the age of the universe");
    }
  });
});

describe("Brute-force panels", () => {
  it("opens the calculator on the age of the universe, with a slider that starts at 1 second", () => {
    const html = text(renderToStaticMarkup(<BruteForceCalculator onClose={() => {}} />));
    expect(html).toContain(`min="0" max="${LAST_STEP}" step="1"`);
    expect(html).toContain(`value="${AGE_STEP}"`);
    expect(html).toContain('aria-valuetext="13.8 billion years"');
    expect(html).toContain("double 125 more times");
    expect(html).not.toContain("^");
  });

  it("states a footnote that matches its own chart", () => {
    const html = text(renderToStaticMarkup(<ScaleComparison onClose={() => {}} view="galaxy" />));
    // 10^9.9 people × 10^9 keys a second × the age of the universe.
    const tried = 7943282347n * 10n ** 9n * AGE;
    const share = (TOTAL_KEYS / tried).toString();
    expect(share).toHaveLength(41);
    expect(share.slice(0, 2)).toBe("33");
    expect(html).toContain("every person on Earth");
    expect(html).toContain("just 1 key in every 3.35 × 10⁴⁰");
    expect(html).not.toContain("every atom in the observable universe checked");
    expect(html).toContain("~1.16 × 10⁶⁵ keys");
  });
});
