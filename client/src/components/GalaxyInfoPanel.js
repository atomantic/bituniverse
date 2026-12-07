import React from "react";
import { Box, Typography } from "./ui/Primitives";
import { STAR_TYPES, KEYS_PER_GALAXY, TOTAL_KEYS } from "../utils/constants";
import { toBigIntSafe } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";
import HudWidget, { InfoRow, SectionLabel } from "./HudWidget";

export function GalaxyLocationWidget({
  selectedBody,
  galaxyConfig,
  hoveredStar,
  onPrevGalaxy,
  onNextGalaxy,
  onRandomGalaxy,
  onCameraPreset,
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

  const presetBtnSx = {
    border: "1px solid rgba(77, 244, 255, 0.22)",
    background: "rgba(77, 244, 255, 0.06)",
    color: "var(--theme-accent)",
    borderRadius: "4px",
    padding: "2px 5px",
    font: "inherit",
    fontSize: "0.45rem",
    cursor: "pointer",
    flex: 1,
    textAlign: "center",
  };

  return (
    <HudWidget>
      <Box sx={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 0.5 }}>
        <Typography
          sx={{ color: "var(--theme-secondary)", fontSize: "0.85rem", fontWeight: 600, lineHeight: 1.2 }}
        >
          {galaxyName}
        </Typography>
        {galaxyConfig?.hubbleCode && (
          <Typography
            sx={{
              color: galaxyConfig.hasJets ? "#ff8ae2" : "#70e8ff",
              fontSize: "0.48rem",
              fontWeight: 700,
              px: 0.6,
              py: 0.15,
              borderRadius: "4px",
              border: galaxyConfig.hasJets
                ? "1px solid rgba(255, 138, 226, 0.38)"
                : "1px solid rgba(77, 244, 255, 0.3)",
              background: galaxyConfig.hasJets
                ? "rgba(255, 97, 216, 0.12)"
                : "rgba(77, 244, 255, 0.08)",
            }}
          >
            {galaxyConfig.hubbleCode}
          </Typography>
        )}
      </Box>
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
        <Typography sx={{ color: "var(--theme-text)", fontSize: "0.62rem" }}>
          {galaxyConfig?.archetypeLabel || `${selectedBody.class || "G"} Type Cluster`}
        </Typography>
      </Box>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
        <InfoRow label="Stars" value="100B" />
        <InfoRow label="Planets" value="1T" />
        {galaxyConfig?.globularCount && (
          <InfoRow label="Halo Clusters" value={`${galaxyConfig.globularCount}`} />
        )}
        {galaxyConfig?.hasJets && <InfoRow label="Core" value="Active AGN Jets" />}
      </Box>

      {onCameraPreset && (
        <Box sx={{ mt: 0.7, pt: 0.55, borderTop: "1px solid rgba(77, 244, 255, 0.12)" }}>
          <Typography
            sx={{
              color: "var(--theme-accent)",
              fontSize: "0.44rem",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              opacity: 0.6,
              mb: 0.35,
            }}
          >
            Camera View
          </Typography>
          <Box sx={{ display: "flex", gap: 0.4 }}>
            <Typography component="button" type="button" onClick={() => onCameraPreset("oblique")} sx={presetBtnSx}>
              Oblique
            </Typography>
            <Typography component="button" type="button" onClick={() => onCameraPreset("edge")} sx={presetBtnSx}>
              Edge-On
            </Typography>
            <Typography component="button" type="button" onClick={() => onCameraPreset("top")} sx={presetBtnSx}>
              Top
            </Typography>
            <Typography component="button" type="button" onClick={() => onCameraPreset("core")} sx={presetBtnSx}>
              Core
            </Typography>
          </Box>
        </Box>
      )}

      {hoveredStar && hoveredStar.index !== undefined && (
        <Box
          sx={{
            mt: 0.65,
            px: 0.7,
            py: 0.45,
            borderRadius: "5px",
            background: "rgba(77, 244, 255, 0.1)",
            border: "1px solid rgba(77, 244, 255, 0.3)",
          }}
        >
          <Typography sx={{ color: "#70f4ff", fontSize: "0.52rem", fontWeight: 700, lineHeight: 1.25 }}>
            Star #{hoveredStar.index.toLocaleString()}
          </Typography>
          <Typography sx={{ color: "var(--theme-text)", fontSize: "0.46rem", opacity: 0.82 }}>
            {hoveredStar.temperature ? `${hoveredStar.temperature.toLocaleString()}K · ` : ""}Click to enter system
          </Typography>
        </Box>
      )}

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
