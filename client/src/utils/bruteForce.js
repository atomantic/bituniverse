// Arithmetic and copy behind the Time Calculator and the Scale Comparison
// footnote. Every sentence shown to a visitor is built from these numbers, so
// a claim cannot drift away from what the sliders and bars actually show.

export const KEYSPACE_LOG10 = 256 * Math.log10(2); // 2^256 ≈ 1.16 × 10^77
export const AGE_OF_UNIVERSE_SECONDS = 4.35e17; // ~13.8 billion years
const SECONDS_PER_YEAR = 3.156e7;

export const COMPUTER_PRESETS = [
  { label: "1 laptop", value: 1, rate: 1e6 },
  { label: "1,000 gaming PCs", value: 1000, rate: 1e9 },
  { label: "Bitcoin network", value: 1, rate: 1e21 },
  { label: "All computers on Earth", value: 1e10, rate: 1e12 },
  { label: "Every atom in the universe is a computer", value: 1e80, rate: 1e12, everyAtom: true },
];

// The time slider counts stops, not seconds, so that both of its end labels
// and the age of the universe land exactly on a stop.
export const AGE_STEP = 176; // stops between 1 second and the age of the universe
export const LAST_STEP = AGE_STEP + 700; // then ten stops per power of ten, up to 10^70 ages

export function stepToSeconds(step) {
  const logAge = Math.log10(AGE_OF_UNIVERSE_SECONDS);
  return 10 ** (step <= AGE_STEP ? (step / AGE_STEP) * logAge : logAge + (step - AGE_STEP) / 10);
}

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function superscript(n) {
  return String(n).replace(/[-\d]/g, (c) => (c === "-" ? "⁻" : SUPERSCRIPTS[c]));
}

// "4.35 × 10³⁸" from a log10, so values print the same way at any size.
// The spaces are non-breaking so a number never wraps in the middle.
export function formatPow10(log10) {
  let exponent = Math.floor(log10);
  let mantissa = 10 ** (log10 - exponent);
  if (mantissa >= 9.995) {
    // toFixed(2) would print "10.00"
    mantissa = 1;
    exponent += 1;
  }
  return `${mantissa.toFixed(2)}\u00a0×\u00a010${superscript(exponent)}`;
}

// The same number for aria-valuetext: screen readers read "10⁸⁰" unevenly.
const POWER_OF_TEN = new RegExp(`\u00a0×\u00a010([⁻${SUPERSCRIPTS}]+)`, "g");

export function spoken(shown) {
  return shown.replace(POWER_OF_TEN, (_, exponent) => {
    const digits = [...exponent].map((c) => (c === "⁻" ? "minus " : SUPERSCRIPTS.indexOf(c)));
    return " times 10 to the " + digits.join("");
  });
}

const trim = (n) => Number(n.toFixed(1));
const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;

export function formatCount(n) {
  if (n === 0) return "0";
  if (n < 1 || n >= 1e15) return formatPow10(Math.log10(n));
  if (n < 1000) return String(trim(n));
  if (n < 1e6) return trim(n / 1e3) + " thousand";
  if (n < 1e9) return trim(n / 1e6) + " million";
  if (n < 1e12) return trim(n / 1e9) + " billion";
  return trim(n / 1e12) + " trillion";
}

export function formatTime(seconds) {
  if (seconds < 1) return formatPow10(Math.log10(seconds)) + " seconds";
  for (const [limit, size, unit] of [
    [60, 1, "second"],
    [3600, 60, "minute"],
    [86400, 3600, "hour"],
    [SECONDS_PER_YEAR, 86400, "day"],
  ]) {
    if (seconds < limit) return plural(trim(seconds / size), unit);
  }
  const years = seconds / SECONDS_PER_YEAR;
  return years < 1000 ? plural(trim(years), "year") : formatCount(years) + " years";
}

// Counts stay in log10: "how far short" is the number that matters, and it
// would round to zero as a plain fraction.
export function searchStats(rate, seconds) {
  const logChecked = Math.log10(rate) + Math.log10(seconds);
  const logShort = KEYSPACE_LOG10 - logChecked; // powers of ten still unsearched
  const totalSeconds = 10 ** (KEYSPACE_LOG10 - Math.log10(rate));
  return {
    logChecked,
    logShort,
    exhausted: logShort <= 0,
    doublings: Math.max(0, Math.ceil(logShort / Math.log10(2))),
    totalSeconds,
    universes: totalSeconds / AGE_OF_UNIVERSE_SECONDS,
  };
}

export function formatCoverage(logShort) {
  if (logShort <= 0) return "100% (every key checked)";
  const logPercent = 2 - logShort;
  if (logPercent >= -2) return Math.min(10 ** logPercent, 99.99).toFixed(2) + "%";
  return formatPow10(logPercent) + "% (essentially 0%)";
}

export function insight(preset, seconds) {
  const { logShort, exhausted, doublings, totalSeconds, universes } = searchStats(
    preset.value * preset.rate,
    seconds,
  );
  if (!exhausted) {
    const reach =
      logShort < 2
        ? `covered ${formatCoverage(logShort)} of the keyspace`
        : `tried 1 key in every ${formatCount(10 ** logShort)}`;
    return (
      `After ${formatTime(seconds)} this setup would have ${reach}. To finish in that time, ` +
      `computing power would have to double ${plural(doublings, "more time")}.`
    );
  }
  if (preset.everyAtom) {
    return (
      `That covers the keyspace in ${formatTime(totalSeconds)}, but only by turning all 10⁸⁰ atoms ` +
      "in the observable universe into computers. It is a thought experiment, not a machine anyone could build."
    );
  }
  return (
    `That covers the keyspace, but only after ${formatCount(universes)} times the age of the ` +
    "universe, far longer than any star will keep shining."
  );
}
