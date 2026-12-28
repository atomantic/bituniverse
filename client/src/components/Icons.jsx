import React from "react";

const shapes = {
  play: <path fill="currentColor" d="M6 4.7q0-2 1.8-1L21 11.2q1 .8 0 1.6L7.8 20.3Q6 21.3 6 19.3Z" />,
  pause: <path strokeWidth="4" d="M8 5v14m8-14v14" />,
  search: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 6 6" />
    </>
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="5" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m9 10.5 6-4m0 11-6-4" />
    </>
  ),
  sound: <path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4" />,
  muted: <path d="M3 10v4m4-8v12m5-15v18m4-12 6 6m0-6-6 6" />,
  grid: [3, 14].flatMap((x) =>
    [3, 14].map((y) => <rect key={x + "," + y} x={x} y={y} width="7" height="7" rx="2" />),
  ),
  up: <path d="M12 20V4m-7 7 7-7 7 7" />,
  down: <path d="M12 4v16m-7-7 7 7 7-7" />,
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  shuffle: <path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3M15 8q1-2 3-2h3m-3-3 3 3-3 3" />,
  close: <path d="M5 5l14 14M19 5 5 19" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-9v.3" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  rotateLeft: (
    <>
      <path d="M9 4 4 8l5 4" />
      <path d="M4 8h9a6 6 0 1 1 0 12H8" />
    </>
  ),
  rotateRight: (
    <>
      <path d="m15 4 5 4-5 4" />
      <path d="M20 8h-9a6 6 0 1 0 0 12h5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  edit: <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />,
  reset: <path d="M3 4v6h6M3.5 10A8.5 8.5 0 1 1 5 17" />,
  expand: <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" />,
  galaxy: (
    <>
      <path d="M20 8C16-2 2 4 6 13c2 4 8 3 8-1S8 9 10 13m-6 3c4 10 18 4 14-5-1-2-3-3-5-3" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  solarSystem: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
    </>
  ),
  planet: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12C-10 25 34 5 20 10" />
    </>
  ),
  map: <path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zm7-3v15m6-12v15" />,
  sector: <path d="M3 7 12 2l9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10" />,
  region: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />,
  area: <path d="M2 8 12 3l10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5" />,
  ground: <path d="m3 9 5-6 9 1 5 7-6 10-10-2zM3 9l8 4 6-9m-6 9 5 8" />,
  grain: (
    <>
      <path d="m7 8 4 6m4-1 3-4" />
      <circle cx="5" cy="6" r="3" />
      <circle cx="13" cy="17" r="4" />
      <circle cx="19" cy="7" r="2.5" />
    </>
  ),
  molecule: (
    <>
      {[0, 60, 120].map((a) => (
        <ellipse key={a} transform={"rotate(" + a + " 12 12)"} cx="12" cy="12" rx="10.7" ry="4.2" />
      ))}
    </>
  ),
  atom: (
    <>
      <circle cx="12" cy="7" r="4" />
      <circle cx="7" cy="16" r="4" />
      <circle cx="17" cy="16" r="4" />
    </>
  ),
  quark: <path d="M11 16a7 7 0 1 0-3-3l-6 6v3h4v-3h3zm5-9h.2" />,
};

export function Icon({ name, size = 19 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  );
}

export function Mark() {
  return (
    <svg width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <g transform="rotate(-34 20 20)" stroke="currentColor" strokeWidth="2.2">
        <ellipse cx="20" cy="20" rx="20" ry="7.2" />
        <ellipse cx="20" cy="20" rx="15" ry="14.8" strokeDasharray="36 11" strokeDashoffset="-5" />
      </g>
      <circle cx="20" cy="20" r="4" fill="white" />
    </svg>
  );
}
