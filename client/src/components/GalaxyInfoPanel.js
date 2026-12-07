import React from "react";
import { Box, Typography } from "./ui/Primitives";
import { STAR_TYPES, KEYS_PER_GALAXY, TOTAL_KEYS } from "../utils/constants";
import { toBigIntSafe } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";
import HudWidget, { InfoRow, SectionLabel } from "./HudWidget";

export function GalaxyLocationWidget({
  selectedBody,
  onPrevGalaxy,
  onNextGalaxy,
  onRandomGalaxy,
}) {
  if (!selectedBody || selectedBody.type !== "galaxy") return null;

  const galaxyIndex = parseInt(selectedBody.key, 10);
  const starType = STAR_TYPES[selectedBody.class || "G"];
  const totalGalaxies = Number(TOTAL_KEYS / KEYS_PER_GALAXY);
  const galaxyName = generateGalaxyName(galaxyIndex);

  const navBtnSx = {
    border: "1px solid rgba(77, 244, 255, 0.28)",
    background: "rgba(77, 244, 255, 0.08)",
    color: "var(--theme-secondary)",
    borderRadius: "6px",
    padding: "2px 8px",
    font: "inherit",
    fontSize: "0.62rem",
    fontWeight: 700,
    cursor: "pointer",
    lineHeight: 1.3,
    flexShrink: 0,
  };

  return (
    <HudWidget>
      <Typography
        sx={{ color: "var(--theme-secondary)", fontSize: "0.85rem", fontWeight: 600, lineHeight: 1.2 }}
      >
        {galaxyName}
      </Typography>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 0.5,
          mt: 0.55,
          mb: 0.7,
        }}
      >
        {onPrevGalaxy && (
          <Typography
            component="button"
            type="button"
            className="ui-scene-ascend"
            onClick={onPrevGalaxy}
            aria-label="Previous Galaxy"
            title="Previous Galaxy (←)"
            sx={navBtnSx}
          >
            ←
          </Typography>
        )}
        <Box sx={{ flex: 1, textAlign: onPrevGalaxy ? "center" : "left", minWidth: 0 }}>
          <Typography
            sx={{
              color: "var(--theme-secondary)",
              fontSize: "0.62rem",
              fontWeight: 700,
              lineHeight: 1.25,
              opacity: 0.95,
            }}
          >
            Galaxy #{galaxyIndex.toLocaleString()}
          </Typography>
          <Typography
            sx={{
              color: "var(--theme-accent)",
              fontSize: "0.46rem",
              fontWeight: 400,
              opacity: 0.65,
              lineHeight: 1.2,
            }}
          >
            / {totalGalaxies.toLocaleString()}
          </Typography>
        </Box>
        {onNextGalaxy && (
          <Typography
            component="button"
            type="button"
            className="ui-scene-ascend"
            onClick={onNextGalaxy}
            aria-label="Next Galaxy"
            title="Next Galaxy (→)"
            sx={navBtnSx}
          >
            →
          </Typography>
        )}
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.5 }}>
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: starType.color,
            boxShadow: `0 0 6px ${starType.color}`,
            flexShrink: 0,
          }}
        />
        <Typography sx={{ color: "var(--theme-text)", fontSize: "0.65rem" }}>
          {selectedBody.class || "G"} Type Cluster
        </Typography>
      </Box>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
        <InfoRow label="Stars" value="100B" />
        <InfoRow label="Planets" value="1T" />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mt: 0.75,
          pt: 0.5,
          borderTop: "1px solid rgba(77, 244, 255, 0.12)",
          gap: 0.5,
        }}
      >
        <Typography
          sx={{
            color: "var(--theme-accent)",
            fontSize: "0.46rem",
            opacity: 0.72,
            lineHeight: 1.35,
          }}
        >
          ← / → keys · click any star
        </Typography>
        {onRandomGalaxy && (
          <Typography
            component="button"
            type="button"
            onClick={onRandomGalaxy}
            title="Jump to Random Galaxy (J)"
            sx={{
              border: "1px solid rgba(255, 97, 216, 0.28)",
              background: "rgba(255, 97, 216, 0.08)",
              color: "#ff8ae2",
              borderRadius: "4px",
              padding: "1px 5px",
              font: "inherit",
              fontSize: "0.45rem",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            [J] Random
          </Typography>
        )}
      </Box>
    </HudWidget>
  );
}

export function GalaxyKeyspaceWidget({ selectedBody }) {
  if (!selectedBody || selectedBody.type !== "galaxy") return null;

  const galaxyIndex = parseInt(selectedBody.key, 10);
  const startKey = toBigIntSafe(galaxyIndex) * KEYS_PER_GALAXY;
  const endKey = startKey + KEYS_PER_GALAXY;
  const startKeyHex = startKey.toString(16).padStart(64, "0").toUpperCase();
  const endKeyHex = endKey.toString(16).padStart(64, "0").toUpperCase();
  const keyspacePosition =
    Number(startKey.toString()) / Number(TOTAL_KEYS.toString());

  const keysStr = KEYS_PER_GALAXY.toString();
  const keysExponent = keysStr.length - 1;

  return (
    <HudWidget title="Keyspace">
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
        <InfoRow label="Position" value={`${(keyspacePosition * 100).toFixed(10)}%`} />
        <InfoRow label="Unique Keys" value={`~10^${keysExponent}`} />
      </Box>
      <SectionLabel>Hex Range</SectionLabel>
      <Typography
        sx={{
          color: "var(--theme-text)",
          fontSize: "0.5rem",
          fontFamily: '"Roboto Mono", monospace',
          wordBreak: "break-all",
          opacity: 0.6,
          lineHeight: 1.4,
        }}
      >
        {startKeyHex.slice(0, 20)}...
      </Typography>
      <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.45rem", opacity: 0.4 }}>
        to
      </Typography>
      <Typography
        sx={{
          color: "var(--theme-text)",
          fontSize: "0.5rem",
          fontFamily: '"Roboto Mono", monospace',
          wordBreak: "break-all",
          opacity: 0.6,
          lineHeight: 1.4,
        }}
      >
        {endKeyHex.slice(0, 20)}...
      </Typography>
    </HudWidget>
  );
}

export default GalaxyLocationWidget;
