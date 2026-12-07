import React, { useState, useEffect, useMemo } from "react";
import { Box, Typography } from "@mui/material";
import HudWidget, { InfoRow, SectionLabel } from "./HudWidget";
import {
  KEYS_PER_SECTOR,
  KEYS_PER_AREA,
  KEYS_PER_GROUND,
  KEYS_PER_GRAIN,
  KEYS_PER_MOLECULE,
  KEYS_PER_ATOM,
  KEYS_PER_QUARK,
  KEYS_PER_STRING,
  SECTORS_PER_REGION,
  AREAS_PER_SECTOR,
  GROUNDS_PER_AREA,
  GRAINS_PER_GROUND,
  MOLECULES_PER_GRAIN,
  ATOMS_PER_MOLECULE,
  QUARKS_PER_ATOM,
  STRINGS_PER_QUARK,
  VISIBLE_SECTORS,
  VISIBLE_AREAS,
  VISIBLE_GROUNDS,
  VISIBLE_GRAINS,
  VISIBLE_MOLECULES,
  VISIBLE_ATOMS,
  VISIBLE_QUARKS,
  VISIBLE_STRINGS,
  formatKeysCount,
} from "../utils/keyspaceHierarchy";
import { computeKeyMetrics, computeBitcoinWif } from "../utils/bitcoinKeyUtils";

function DeepWidget({
  title,
  subtitle,
  visibleLabel,
  visibleCount,
  totalLabel,
  totalCount,
  keysPerUnit,
  hoveredChild,
  hoveredLabel,
}) {
  return (
    <HudWidget>
      <Typography sx={{ color: "var(--theme-secondary)", fontSize: "0.8rem", fontWeight: 600, lineHeight: 1.2 }}>
        {title}
      </Typography>
      <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.55rem", mb: 0.5, opacity: 0.7 }}>
        {subtitle}
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
        <InfoRow label={visibleLabel} value={visibleCount.toLocaleString()} />
        <InfoRow label={totalLabel} value={formatKeysCount(totalCount)} />
        <InfoRow label="Keys" value={formatKeysCount(keysPerUnit)} />
      </Box>
      {hoveredChild !== null && hoveredChild !== undefined && (
        <Box sx={{ mt: 0.5, pt: 0.5, borderTop: "1px solid rgba(77, 244, 255, 0.14)" }}>
          <Typography sx={{ color: "var(--theme-secondary)", fontSize: "0.6rem" }}>
            {hoveredLabel} #{hoveredChild.toLocaleString()}
          </Typography>
        </Box>
      )}
    </HudWidget>
  );
}

export function MapWidget({ regionId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Region #${parseInt(regionId || 0, 10).toLocaleString()}`}
      subtitle="Orbital Topography"
      visibleLabel="Visible Sectors"
      visibleCount={VISIBLE_SECTORS}
      totalLabel="Total Sectors"
      totalCount={SECTORS_PER_REGION}
      keysPerUnit={KEYS_PER_SECTOR}
      hoveredChild={hoveredChild}
      hoveredLabel="Sector"
    />
  );
}

export function SectorWidget({ sectorId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Sector #${parseInt(sectorId || 0, 10).toLocaleString()}`}
      subtitle="Tectonic Valley"
      visibleLabel="Visible Areas"
      visibleCount={VISIBLE_AREAS}
      totalLabel="Total Areas"
      totalCount={AREAS_PER_SECTOR}
      keysPerUnit={KEYS_PER_AREA}
      hoveredChild={hoveredChild}
      hoveredLabel="Area"
    />
  );
}

export function RegionWidget({ areaId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Area #${parseInt(areaId || 0, 10).toLocaleString()}`}
      subtitle="Geological Outcrop"
      visibleLabel="Visible Grounds"
      visibleCount={VISIBLE_GROUNDS}
      totalLabel="Total Grounds"
      totalCount={GROUNDS_PER_AREA}
      keysPerUnit={KEYS_PER_GROUND}
      hoveredChild={hoveredChild}
      hoveredLabel="Ground"
    />
  );
}

export function AreaWidget({ groundId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Ground #${parseInt(groundId || 0, 10).toLocaleString()}`}
      subtitle="Macro Soil & Pebbles"
      visibleLabel="Visible Grains"
      visibleCount={VISIBLE_GRAINS}
      totalLabel="Total Grains"
      totalCount={GRAINS_PER_GROUND}
      keysPerUnit={KEYS_PER_GRAIN}
      hoveredChild={hoveredChild}
      hoveredLabel="Grain"
    />
  );
}

export function GroundWidget({ grainId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Grain #${parseInt(grainId || 0, 10).toLocaleString()}`}
      subtitle="Macro Sand Field"
      visibleLabel="Visible Molecules"
      visibleCount={VISIBLE_MOLECULES}
      totalLabel="Total Molecules"
      totalCount={MOLECULES_PER_GRAIN}
      keysPerUnit={KEYS_PER_MOLECULE}
      hoveredChild={hoveredChild}
      hoveredLabel="Molecule"
    />
  );
}

export function GrainWidget({ moleculeId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Molecule #${parseInt(moleculeId || 0, 10).toLocaleString()}`}
      subtitle="Silicate Crystal Lattice"
      visibleLabel="Visible Atoms"
      visibleCount={VISIBLE_ATOMS}
      totalLabel="Total Atoms"
      totalCount={ATOMS_PER_MOLECULE}
      keysPerUnit={KEYS_PER_ATOM}
      hoveredChild={hoveredChild}
      hoveredLabel="Atom"
    />
  );
}

export function MoleculeWidget({ atomId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Atom #${parseInt(atomId || 0, 10).toLocaleString()}`}
      subtitle="Molecular Electron Cloud"
      visibleLabel="Visible Quarks"
      visibleCount={VISIBLE_QUARKS}
      totalLabel="Total Quarks"
      totalCount={QUARKS_PER_ATOM}
      keysPerUnit={KEYS_PER_QUARK}
      hoveredChild={hoveredChild}
      hoveredLabel="Quark"
    />
  );
}

export function AtomWidget({ quarkId, hoveredChild }) {
  return (
    <DeepWidget
      title={`Quark #${parseInt(quarkId || 0, 10).toLocaleString()}`}
      subtitle="Hadron Nucleus & QCD"
      visibleLabel="Visible Keys"
      visibleCount={VISIBLE_STRINGS}
      totalLabel="Total Keys"
      totalCount={STRINGS_PER_QUARK}
      keysPerUnit={KEYS_PER_STRING}
      hoveredChild={hoveredChild}
      hoveredLabel="Bitcoin Key"
    />
  );
}

export function QuarkWidget({ stringId, hexKey, isPreviewing }) {
  const [wif, setWif] = useState(null);
  const [copied, setCopied] = useState(false);

  const metrics = useMemo(() => (hexKey ? computeKeyMetrics(hexKey) : null), [hexKey]);

  useEffect(() => {
    let cancelled = false;
    if (!hexKey) {
      setWif(null);
      return;
    }
    computeBitcoinWif(hexKey).then((res) => {
      if (!cancelled) setWif(res);
    });
    return () => {
      cancelled = true;
    };
  }, [hexKey]);

  const handleCopy = () => {
    if (!hexKey || !navigator.clipboard) return;
    navigator.clipboard.writeText(hexKey).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <HudWidget glowColor="#ff61d8">
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Typography sx={{ color: "#ff61d8", fontSize: "0.78rem", fontWeight: 700, lineHeight: 1.2 }}>
          Bitcoin Key #{parseInt(stringId || 0, 10).toLocaleString()}
        </Typography>
        {isPreviewing && (
          <Typography sx={{ color: "#4df4ff", fontSize: "0.45rem", textTransform: "uppercase" }}>
            Hover
          </Typography>
        )}
      </Box>
      <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.52rem", mb: 0.6, opacity: 0.75 }}>
        Planck Superstring · 1 of 2²⁵⁶
      </Typography>

      {metrics && (
        <>
          {/* Live 16x16 = 256-Bit Binary Matrix */}
          <SectionLabel>256-Bit Quantum Matrix</SectionLabel>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(16, 1fr)",
              gap: "2px",
              p: 0.5,
              background: "rgba(4, 2, 16, 0.75)",
              borderRadius: "4px",
              border: "1px solid rgba(255, 97, 216, 0.2)",
              mb: 0.6,
            }}
          >
            {metrics.bits.map((b, i) => (
              <Box
                key={i}
                sx={{
                  width: "100%",
                  aspectRatio: "1 / 1",
                  borderRadius: "1px",
                  background: b === 1 ? "#ff61d8" : "rgba(77, 244, 255, 0.22)",
                  boxShadow: b === 1 ? "0 0 3px rgba(255, 97, 216, 0.8)" : "none",
                }}
              />
            ))}
          </Box>

          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.2, mb: 0.5 }}>
            <InfoRow label="1-Bits / 0-Bits" value={`${metrics.ones} / ${metrics.zeros}`} />
            <InfoRow label="secp256k1" value={metrics.validSecp256k1 ? "Valid Key" : "Zero / Out"} />
            <InfoRow label="Entropy" value={`${(metrics.entropyBitsPerBit * 100).toFixed(1)}%`} />
          </Box>

          <Box sx={{ pt: 0.5, borderTop: "1px solid rgba(77, 244, 255, 0.14)" }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.25 }}>
              <Typography sx={{ color: "var(--theme-secondary)", fontSize: "0.52rem", fontWeight: 600 }}>
                256-Bit Hex Private Key
              </Typography>
              <Typography
                component="button"
                type="button"
                onClick={handleCopy}
                sx={{
                  background: "rgba(77, 244, 255, 0.1)",
                  border: "1px solid rgba(77, 244, 255, 0.3)",
                  borderRadius: "3px",
                  px: 0.6,
                  py: 0.15,
                  color: copied ? "#7bffa0" : "#4df4ff",
                  fontSize: "0.45rem",
                  fontFamily: '"Roboto Mono", monospace',
                  cursor: "pointer",
                  "&:hover": { background: "rgba(77, 244, 255, 0.2)" },
                }}
              >
                {copied ? "Copied!" : "Copy"}
              </Typography>
            </Box>
            <Typography
              sx={{
                color: "var(--theme-text)",
                fontSize: "0.44rem",
                fontFamily: '"Roboto Mono", monospace',
                wordBreak: "break-all",
                opacity: 0.92,
                lineHeight: 1.45,
                letterSpacing: "0.04em",
              }}
            >
              {metrics.hex}
            </Typography>
          </Box>

          {wif && (
            <Box sx={{ mt: 0.5, pt: 0.5, borderTop: "1px solid rgba(77, 244, 255, 0.1)" }}>
              <Typography sx={{ color: "#ffd166", fontSize: "0.5rem", mb: 0.2 }}>
                WIF (Compressed · Educational)
              </Typography>
              <Typography
                sx={{
                  color: "var(--theme-text)",
                  fontSize: "0.43rem",
                  fontFamily: '"Roboto Mono", monospace',
                  wordBreak: "break-all",
                  opacity: 0.78,
                  lineHeight: 1.35,
                }}
              >
                {wif}
              </Typography>
            </Box>
          )}
        </>
      )}
    </HudWidget>
  );
}
