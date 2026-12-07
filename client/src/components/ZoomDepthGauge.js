import React from "react";
import { Box, Typography } from "./ui/Primitives";
import { useNavigate, useParams } from "../utils/router";
import { HIERARCHY_LEVELS, buildHierarchyPath } from "../utils/keyspaceHierarchy";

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
  const currentIdx = HIERARCHY_LEVELS.findIndex((l) => l.id === view);

  return (
    <Box component="nav" aria-label="Zoom depth" sx={containerSx}>
      {HIERARCHY_LEVELS.map((level, idx) => {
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
              className={[
                "ui-gauge-step",
                isCurrent && "ui-gauge-step--current",
                isVisited && "ui-gauge-step--visited",
                isKeyLevel && "ui-gauge-step--key",
                isClickable && "ui-gauge-step--clickable",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={`${level.fullLabel}${actionSuffix}`}
              title={`${level.fullLabel}${idx > currentIdx ? " — Click to dive" : idx < currentIdx ? " — Click to ascend" : ""}`}
              onClick={
                isClickable
                  ? () => navigate(buildHierarchyPath(level.id, params))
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
                font: "inherit",
                transition: "all 0.2s",
              }}
            >
              <Box
                className="gauge-dot"
                sx={{
                  width: isCurrent ? 7 : 4,
                  height: isCurrent ? 7 : 4,
                  borderRadius: "50%",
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
                  whiteSpace: "nowrap",
                  fontWeight: isCurrent ? 700 : 500,
                  lineHeight: 1,
                  transition: "all 0.2s",
                }}
              >
                {level.shortLabel}
              </Typography>
            </Box>
          </React.Fragment>
        );
      })}
    </Box>
  );
}
