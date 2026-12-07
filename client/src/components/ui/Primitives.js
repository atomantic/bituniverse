// Owned UI primitives replacing @mui/material, @mui/icons-material, and @emotion.
// Theme palette/reset tokens live in client/src/theme.css via CSS custom properties.
// `sx` supports standard camelCase CSS properties, spacing shorthands (8px scale),
// and `bgcolor`; pseudo-selectors (&:hover, &:focus-visible) and @keyframes belong in theme.css.
import React from "react";

const SPACING_UNIT_PX = 8;

const SPACING_MAP = {
  p: ["padding"],
  px: ["paddingLeft", "paddingRight"],
  py: ["paddingTop", "paddingBottom"],
  pt: ["paddingTop"],
  pb: ["paddingBottom"],
  pl: ["paddingLeft"],
  pr: ["paddingRight"],
  m: ["margin"],
  mx: ["marginLeft", "marginRight"],
  my: ["marginTop", "marginBottom"],
  mt: ["marginTop"],
  mb: ["marginBottom"],
  ml: ["marginLeft"],
  mr: ["marginRight"],
  gap: ["gap"],
  rowGap: ["rowGap"],
  columnGap: ["columnGap"],
};

function toSpacingValue(value) {
  if (typeof value === "number") {
    return value === 0 ? 0 : `${value * SPACING_UNIT_PX}px`;
  }
  return value;
}

function applySxObject(target, sxObj) {
  if (!sxObj || typeof sxObj !== "object") return;
  for (const [key, value] of Object.entries(sxObj)) {
    if (value === undefined || value === null || typeof value === "object") continue;
    if (key.startsWith("&") || key.startsWith("@")) continue;

    if (key === "bgcolor") {
      target.backgroundColor = value;
      continue;
    }

    const mapped = SPACING_MAP[key];
    if (mapped) {
      const cssVal = toSpacingValue(value);
      for (const prop of mapped) {
        target[prop] = cssVal;
      }
      continue;
    }

    target[key] = value;
  }
}

export function resolveSx(sx) {
  if (!sx) return undefined;
  const resolved = {};
  if (Array.isArray(sx)) {
    for (const item of sx) {
      if (item && typeof item === "object") {
        applySxObject(resolved, item);
      }
    }
  } else if (typeof sx === "object") {
    applySxObject(resolved, sx);
  }
  return Object.keys(resolved).length > 0 ? resolved : undefined;
}

export const Box = React.forwardRef(function Box(
  { component: Component = "div", sx, style, ...rest },
  ref
) {
  const sxStyle = resolveSx(sx);
  const mergedStyle = sxStyle && style ? { ...sxStyle, ...style } : sxStyle || style;
  return <Component ref={ref} style={mergedStyle} {...rest} />;
});

const TYPOGRAPHY_BASE_STYLE = {
  margin: 0,
  fontFamily: '"Roboto Mono", monospace',
};

export const Typography = React.forwardRef(function Typography(
  { component: Component = "p", sx, style, ...rest },
  ref
) {
  const sxStyle = resolveSx(sx);
  const mergedStyle =
    sxStyle || style
      ? { ...TYPOGRAPHY_BASE_STYLE, ...sxStyle, ...style }
      : TYPOGRAPHY_BASE_STYLE;
  return <Component ref={ref} style={mergedStyle} {...rest} />;
});

const ICON_BASE_STYLE = {
  display: "inline-block",
  width: "1em",
  height: "1em",
  flexShrink: 0,
  fill: "currentColor",
};

export const ArrowBackIcon = React.forwardRef(function ArrowBackIcon(
  { sx, style, ...rest },
  ref
) {
  const sxStyle = resolveSx(sx);
  const mergedStyle =
    sxStyle || style ? { ...ICON_BASE_STYLE, ...sxStyle, ...style } : ICON_BASE_STYLE;
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={mergedStyle}
      {...rest}
    >
      <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
    </svg>
  );
});
