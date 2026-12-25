import React from "react";
import { Html } from "./ScenePrimitives";

export function SceneCalloutBody({ title, subtitle, action, accent }) {
  return (
    <div className="scene-callout">
      <div className="scene-callout-head">
        <span
          className="scene-callout-dot"
          style={accent ? { background: accent, boxShadow: `0 0 10px ${accent}` } : undefined}
          aria-hidden="true"
        />
        <span className="scene-callout-title">{title}</span>
      </div>
      {(subtitle || action) && (
        <div className="scene-callout-meta">
          {subtitle && <span>{subtitle}</span>}
          {subtitle && action && <span className="scene-callout-sep" aria-hidden="true">·</span>}
          {action && <span className="scene-callout-action">{action}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Unified frosted-glass 3D callout anchored to a world position via <Html>.
 * Matches the Explorer HUD design system (Space Grotesk + Inter, lilac accent).
 */
export default function SceneCallout({ position, title, subtitle, action, accent }) {
  return (
    <Html position={position} center style={{ pointerEvents: "none" }}>
      <SceneCalloutBody title={title} subtitle={subtitle} action={action} accent={accent} />
    </Html>
  );
}
