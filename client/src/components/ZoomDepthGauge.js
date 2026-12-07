import React from "react";
import { Box, Typography } from "@mui/material";
import { useNavigate, useParams } from "react-router-dom";

const ZOOM_LEVELS = [
  { id: "galaxy",      label: "GAL", fullLabel: "Galaxy (~10⁶⁵ keys)" },
  { id: "solarSystem", label: "STR", fullLabel: "Star System (~10⁶² keys)" },
  { id: "planet",      label: "PLN", fullLabel: "Planet (~10⁶¹ keys)" },
  { id: "map",         label: "RGN", fullLabel: "Region (~10⁵⁴ keys)",   urlSegment: "region",   paramName: "regionId" },
  { id: "sector",      label: "SEC", fullLabel: "Sector (~10⁴⁷ keys)",   urlSegment: "sector",   paramName: "sectorId" },
  { id: "region",      label: "ARE", fullLabel: "Area (~10⁴⁰ keys)",     urlSegment: "area",     paramName: "areaId" },
  { id: "area",        label: "GND", fullLabel: "Ground (~10³³ keys)",   urlSegment: "ground",   paramName: "groundId" },
  { id: "ground",      label: "GRN", fullLabel: "Grain (~10²⁶ keys)",    urlSegment: "grain",    paramName: "grainId" },
  { id: "grain",       label: "MOL", fullLabel: "Molecule (~10¹⁹ keys)", urlSegment: "molecule", paramName: "moleculeId" },
  { id: "molecule",    label: "ATM", fullLabel: "Atom (~10¹² keys)",     urlSegment: "atom",     paramName: "atomId" },
  { id: "atom",        label: "QRK", fullLabel: "Quark (~10⁵ keys)",     urlSegment: "quark",    paramName: "quarkId" },
  { id: "quark",       label: "KEY", fullLabel: "Bitcoin Key (1 key)",   urlSegment: "string",   paramName: "stringId" },
];

const DEEP_LEVELS = ZOOM_LEVELS.filter((l) => l.urlSegment);

/**
 * Builds a navigation path to ANY zoom level (both zooming UP to ancestors
 * and stepping DOWN to any deeper level all the way to an individual Bitcoin key!).
 */
function buildNavPath(targetView, params) {
  const gId = params.galaxyId ?? "0";
  const sId = params.starId ?? "0";
  const pId = params.planetId ?? "0";
  const segments = [`/galaxy/${gId}`];
  if (targetView === "galaxy") return segments.join("");
  segments.push(`/star/${sId}`);
  if (targetView === "solarSystem") return segments.join("");
  segments.push(`/planet/${pId}`);
  if (targetView === "planet") return segments.join("");
  for (const level of DEEP_LEVELS) {
    const val = params[level.paramName] ?? "0";
    segments.push(`/${level.urlSegment}/${val}`);
    if (level.id === targetView) break;
  }
  return segments.join("");
}

const containerSx = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  alignSelf: "center",
  pointerEvents: "auto",
  mx: 0.5,
};

export default function ZoomDepthGauge({ view }) {
  const navigate = useNavigate();
  const params = useParams();
  const currentIdx = ZOOM_LEVELS.findIndex((l) => l.id === view);

  return (
    <Box component="nav" aria-label="Zoom depth" sx={containerSx}>
      {ZOOM_LEVELS.map((level, idx) => {
        const isCurrent = idx === currentIdx;
        const isVisited = idx <= currentIdx;
        const isClickable = idx !== currentIdx;
        const isKeyLevel = level.id === "quark";
        const actionSuffix = idx > currentIdx ? " — Dive to level" : idx < currentIdx ? " — Ascend to level" : " (Current level)";

        return (
          <React.Fragment key={level.id}>
            {idx > 0 && (
              <Box
                aria-hidden="true"
                sx={{
                  width: 1,
                  height: 5,
                  background: isVisited
                    ? "rgba(77, 244, 255, 0.35)"
                    : "rgba(77, 244, 255, 0.1)",
                  transition: "background 0.3s",
                }}
              />
            )}
            <Box
              component={isClickable ? "button" : "div"}
              type={isClickable ? "button" : undefined}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={`${level.fullLabel}${actionSuffix}`}
              title={`${level.fullLabel}${idx > currentIdx ? " — Click to dive" : idx < currentIdx ? " — Click to ascend" : ""}`}
              onClick={
                isClickable
                  ? () => navigate(buildNavPath(level.id, params))
                  : undefined
              }
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                cursor: isClickable ? "pointer" : "default",
                py: 0.25,
                px: 0.5,
                borderRadius: "3px",
                border: "none",
                background: "transparent",
                font: "inherit",
                transition: "all 0.2s",
                "&:focus-visible": {
                  outline: "1px solid var(--theme-secondary)",
                  outlineOffset: "1px",
                  "& .gauge-label": { opacity: 1 },
                },
                ...(isCurrent && {
                  background: isKeyLevel ? "rgba(255, 97, 216, 0.14)" : "rgba(77, 244, 255, 0.12)",
                  boxShadow: isKeyLevel
                    ? "0 0 10px rgba(255, 97, 216, 0.3)"
                    : "0 0 8px rgba(77, 244, 255, 0.25)",
                }),
                ...(isClickable && {
                  "&:hover": {
                    background: isKeyLevel ? "rgba(255, 97, 216, 0.18)" : "rgba(77, 244, 255, 0.16)",
                    "& .gauge-dot": {
                      background: isKeyLevel ? "#ff61d8" : "var(--theme-secondary)",
                      boxShadow: isKeyLevel
                        ? "0 0 6px rgba(255, 97, 216, 0.8)"
                        : "0 0 5px var(--theme-glow-secondary)",
                    },
                    "& .gauge-label": { opacity: 0.95 },
                  },
                }),
              }}
            >
              <Box
                className="gauge-dot"
                sx={{
                  width: isCurrent ? 7 : 4,
                  height: isCurrent ? 7 : 4,
                  borderRadius: "50%",
                  background: isCurrent
                    ? isKeyLevel
                      ? "#ff61d8"
                      : "var(--theme-secondary)"
                    : isVisited
                      ? "rgba(77, 244, 255, 0.5)"
                      : isKeyLevel
                        ? "rgba(255, 97, 216, 0.35)"
                        : "rgba(77, 244, 255, 0.18)",
                  boxShadow: isCurrent
                    ? isKeyLevel
                      ? "0 0 8px rgba(255, 97, 216, 0.85)"
                      : "0 0 6px var(--theme-glow-secondary)"
                    : "none",
                  animation: isCurrent
                    ? "depthGaugePulse 2s ease-in-out infinite"
                    : "none",
                  flexShrink: 0,
                  transition: "all 0.2s",
                }}
              />
              <Typography
                className="gauge-label"
                sx={{
                  fontSize: "0.42rem",
                  letterSpacing: "0.08em",
                  color: isCurrent
                    ? isKeyLevel
                      ? "#ff61d8"
                      : "var(--theme-secondary)"
                    : isKeyLevel
                      ? "#ff8ae2"
                      : "var(--theme-accent)",
                  opacity: isCurrent ? 1 : isVisited ? 0.55 : 0.28,
                  whiteSpace: "nowrap",
                  fontWeight: isCurrent ? 700 : 500,
                  lineHeight: 1,
                  transition: "all 0.2s",
                }}
              >
                {level.label}
              </Typography>
            </Box>
          </React.Fragment>
        );
      })}
    </Box>
  );
}
