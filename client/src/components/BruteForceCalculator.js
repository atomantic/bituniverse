import React, { useState, useEffect } from "react";
import { Box, Typography } from "./ui/Primitives";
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
} from "../utils/bruteForce";

export default function BruteForceCalculator({ active, onClose }) {
  const [presetIdx, setPresetIdx] = useState(3); // default: all computers on Earth
  const [step, setStep] = useState(AGE_STEP); // default: the age of the universe

  useEffect(() => {
    if (!active) return;
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [active, onClose]);

  const preset = COMPUTER_PRESETS[presetIdx];
  const totalRate = preset.value * preset.rate;
  const elapsedSeconds = stepToSeconds(step);
  const universeAges = elapsedSeconds / AGE_OF_UNIVERSE_SECONDS;
  const { logChecked, logShort, exhausted, totalSeconds, universes } = searchStats(totalRate, elapsedSeconds);

  if (!active) return null;

  return (
    <Box
      role="dialog"
      aria-modal="true"
      aria-labelledby="brute-force-title"
      onClick={onClose}
      sx={{
        position: "absolute",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(4px)",
      }}
    >
      <Box
        onClick={(e) => e.stopPropagation()}
        sx={{
          width: 520,
          maxWidth: "92vw",
          maxHeight: "85vh",
          overflowY: "auto",
          background: "rgba(10, 6, 30, 0.95)",
          border: "1px solid rgba(77, 244, 255, 0.2)",
          borderRadius: "6px",
          padding: "20px 24px",
          boxShadow: "0 0 40px rgba(77, 244, 255, 0.08)",
        }}
      >
        {/* Header */}
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}>
          <Typography
            component="h2"
            id="brute-force-title"
            sx={{ color: "var(--theme-secondary)", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.15em", m: 0 }}
          >
            Brute Force Calculator
          </Typography>
          <Box
            component="button"
            type="button"
            className="ui-esc-btn"
            aria-label="Close Brute Force Calculator"
            onClick={onClose}
            sx={{
              color: "var(--theme-accent)",
              fontSize: "0.6rem",
              cursor: "pointer",
              background: "none",
              border: "none",
              padding: "2px 4px",
              fontFamily: "inherit",
            }}
          >
            ESC
          </Box>
        </Box>

        <Typography sx={{ color: "var(--theme-text)", fontSize: "0.6rem", opacity: 0.6, mb: 2, lineHeight: 1.6 }}>
          How long would it take to find a specific key in the 256-bit keyspace ({formatPow10(KEYSPACE_LOG10)} total keys)?
          Adjust the computing power and see why brute force is impossible.
        </Typography>

        {/* Computing Power Presets */}
        <SectionHeader>Computing Power</SectionHeader>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 1.5 }}>
          {COMPUTER_PRESETS.map((p, i) => (
            <PresetButton
              key={i}
              label={p.label}
              active={presetIdx === i}
              onClick={() => setPresetIdx(i)}
            />
          ))}
        </Box>

        {/* Rate display */}
        <Box sx={{ mb: 2 }}>
          <ResultRow label="Keys checked per second" value={formatCount(totalRate)} highlight />
        </Box>

        {/* Time Slider */}
        <SectionHeader>Time Elapsed</SectionHeader>
        <Box sx={{ mb: 0.5 }}>
          <input
            type="range"
            aria-label="Time elapsed"
            aria-valuetext={spoken(formatTime(elapsedSeconds))}
            min={0}
            max={LAST_STEP}
            step={1}
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
            style={{
              width: "100%",
              height: 4,
              accentColor: "#4df4ff",
              cursor: "pointer",
            }}
          />
          <Box sx={{ display: "flex", justifyContent: "space-between", mt: 0.25 }}>
            <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.5rem", opacity: 0.5 }}>1 second</Typography>
            <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.5rem", opacity: 0.5 }}>10⁷⁰ universe ages</Typography>
          </Box>
        </Box>
        <Box sx={{ mb: 2 }}>
          <ResultRow label="Time elapsed" value={formatTime(elapsedSeconds)} />
          {universeAges > 1.01 && (
            <ResultRow label="Universe ages" value={`${formatCount(universeAges)}×`} />
          )}
        </Box>

        {/* Results */}
        <SectionHeader>Results</SectionHeader>
        <Box sx={{
          background: "rgba(77, 244, 255, 0.03)",
          border: "1px solid rgba(77, 244, 255, 0.1)",
          borderRadius: "4px",
          padding: "10px 12px",
          mb: 2,
        }}>
          <ResultRow
            label="Keys checked"
            value={exhausted ? `${formatPow10(KEYSPACE_LOG10)} (all of them)` : formatCount(10 ** logChecked)}
          />
          <ResultRow label="Keyspace covered" value={formatCoverage(logShort)} highlight />
          <Box sx={{ height: 6, background: "rgba(77, 244, 255, 0.08)", borderRadius: 3, my: 0.75, overflow: "hidden" }}>
            {/* The bar is almost always invisibly thin — that's the point.
                The 2 in the exponent converts the keyspace fraction to a percent. */}
            <Box sx={{
              height: "100%",
              width: `${Math.min(10 ** (2 - logShort), 100)}%`,
              minWidth: 1,
              background: "var(--theme-secondary)",
              borderRadius: 3,
              transition: "width 0.3s",
            }} />
          </Box>
          <ResultRow label="Time to search all keys" value={formatTime(totalSeconds)} />
          <ResultRow
            label="That's about"
            value={universes < 1 ? "less than one universe lifetime" : `${formatCount(universes)} universe lifetimes`}
          />
        </Box>

        {/* Insight */}
        <Box sx={{
          background: "rgba(255, 200, 50, 0.04)",
          border: "1px solid rgba(255, 200, 50, 0.12)",
          borderRadius: "4px",
          padding: "10px 12px",
        }}>
          <Typography sx={{ color: "#ffc832", fontSize: "0.55rem", textTransform: "uppercase", letterSpacing: "0.12em", mb: 0.5, opacity: 0.8 }}>
            Insight
          </Typography>
          <Typography sx={{ color: "var(--theme-text)", fontSize: "0.55rem", lineHeight: 1.6, opacity: 0.85 }}>
            {insight(preset, elapsedSeconds)}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

function SectionHeader({ children }) {
  return (
    <Typography sx={{
      color: "var(--theme-secondary)",
      fontSize: "0.55rem",
      textTransform: "uppercase",
      letterSpacing: "0.12em",
      mb: 0.5,
      opacity: 0.7,
    }}>
      {children}
    </Typography>
  );
}

function ResultRow({ label, value, highlight }) {
  return (
    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.3 }}>
      <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.55rem", opacity: 0.7 }}>{label}</Typography>
      <Typography sx={{
        color: highlight ? "var(--theme-secondary)" : "var(--theme-text)",
        fontSize: "0.55rem",
        fontFamily: '"Roboto Mono", monospace',
        textAlign: "right",
      }}>
        {value}
      </Typography>
    </Box>
  );
}

function PresetButton({ label, active, onClick }) {
  return (
    <Box
      component="button"
      type="button"
      className={active ? "ui-preset-btn ui-preset-btn--active" : "ui-preset-btn"}
      aria-pressed={active}
      onClick={onClick}
      sx={{
        padding: "5px 10px",
        minHeight: 40,
        display: "flex",
        alignItems: "center",
        font: "inherit",
        borderRadius: "4px",
        cursor: "pointer",
        transition: "all 0.15s",
      }}
    >
      <Typography component="span" sx={{
        color: active ? "var(--theme-secondary)" : "var(--theme-text)",
        fontSize: "0.5rem",
        whiteSpace: "nowrap",
      }}>
        {label}
      </Typography>
    </Box>
  );
}
