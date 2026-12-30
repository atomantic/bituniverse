<div align="center">
  <img src="./client/public/bituniverse-1024.png" alt="BitUniverse logo" width="88" />
  <h1>BitUniverse</h1>
  <p><strong>Fly from a spiral galaxy to a single 256-bit value, then flip a bit and see where you land.</strong></p>
  <p>
    <strong><a href="https://adameivy.com/bituniverse/">Launch Live Demo →</a></strong> ·
    <a href="#the-12-scale-layers">12 Scale Layers</a> ·
    <a href="#features">Features</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#keyboard-controls">Controls</a> ·
    <a href="./docs/bituniverse-demo.webm">Original WebM demo</a>
  </p>
</div>

![BitUniverse explorer open on the spiral galaxy Xaremias](./docs/screenshots/explorer.jpg)

## Take a trip

1. Start **Guided tour** or press **T**. Use the bottom row to jump between scales. On a phone, swipe the row to reveal more stops. Press **Pause** to drag and zoom. End the tour to tap an object and enter it.
2. At the last stop, choose **Inspect bits**. Flip the top left square. The number changes by 2²⁵⁵, moving you about 500 billion galaxies. **Undo all** returns to the original point.
3. Open **Find a location** with **F** or from **Tools**. Type a public phrase and choose **Trace route**. The browser hashes your text locally using SHA-256, available over HTTPS or localhost. Try changing a single letter.
4. **Share location** offers a link to a single stop or a complete playable tour. The destination is public. The original phrase stays out of the link.

**Use public examples only.** Locations can appear in URLs, browser history, bookmarks and server logs. Never enter wallet keys or seed phrases, or use a displayed value to hold funds.

![A guided tour paused at Zopu, a ringed planet](./docs/screenshots/tour.jpg)

## The 12 Scale Layers

BitUniverse maps all 2²⁵⁶ binary patterns, including zero and the values outside the valid Bitcoin private key range. The inspector identifies whether a value is in range. Each visual scale subdivides a contiguous interval of integers. A scene renders samples, while the arrow keys and hex lookup can navigate beyond the samples.

There are one trillion full galaxy intervals and one small remainder. Whole-number division can also leave a smaller final interval at deeper levels. Open **Location details** to see exact counts and hexadecimal endpoints.

<details>
<summary><strong>Full 12-level hierarchy breakdown (all 12 levels)</strong></summary>

| # | Layer | Keys / Unit | Visual Scale |
|---:|---|---|---|
| 1 | **Galaxy** | `~10⁶⁵` | 280k-star procedural spiral galaxy & dual-layer nebulae |
| 2 | **Star System** | `~10⁶²` | Boiling convective star, volumetric corona, asteroid belt & 10 orbiting worlds |
| 3 | **Planet** | `~10⁶¹` | Procedural planet (10 biomes), cloud deck, atmosphere, rings, moons & 49 regions |
| 4 | **Region** | `~10⁵⁴` | Orbital topographic slab with animated shader liquid & 308 survey sectors |
| 5 | **Sector** | `~10⁴⁷` | Tectonic valley, winding canyon stream & 200 survey areas |
| 6 | **Area** | `~10⁴⁰` | Stratified geological outcrop, boulders, glowing mineral seams & 200 grounds |
| 7 | **Ground** | `~10³³` | Macro rippled soil & faceted pebble bed with 200 grain-bed patches |
| 8 | **Grain** | `~10²⁶` | Macro-lens field of 2,000 faceted mineral/quartz sand grains |
| 9 | **Molecule** | `~10¹⁹` | 729-node dual-species tetrahedral crystal lattice inside a quartz grain |
| 10 | **Atom** | `~10¹²` | 500-atom 3-strand macromolecule with covalent bonds & electron density cloud |
| 11 | **Quark** | `~10⁵` | 500 QCD quarks in nucleon triplets with gluon exchange arcs & electron orbitals |
| 12 | **Bitcoin Key** | `1` | Individual 256-bit key materialized on a `(3, 8)` torus-knot superstring + 500 sibling keys |

</details>

---

## Features

- **Soundscape** — Enable sound in the top bar for an ambient chord and a different chime at each depth. The browser synthesizes audio locally.

- **12-Layer 3D Descent** — Fly from galaxies to stars, planets, terrain, sand grains, crystal lattices, molecules, quarks, and individual 256-bit values.
- **Procedural Determinism** — Zero stored universe data: every coordinate deterministically generates the exact same cosmic, geological, and quantum structure.
- **Custom GLSL Shaders & Adaptive Bloom** — GPU simplex/fBm photospheres, multi-biome planets with Rayleigh atmospheric scattering, Cassini ring shadows, animated liquid/magma shaders, and quantum probability clouds.
- **Live 256-Bit Bitcoin Key Inspector** — At the deepest layer, inspect all 256 bits materialized in 3D and as a 16×16 binary matrix, check whether it is in the Bitcoin private key range and the count of ones and zeros, and copy the 64-character hex key. With the inspector closed, `←` / `→` step through sequential keys and the 3D bits update live.
- **Deep-Linkable URLs & Built-in Tools** — Every location down to a single key is shareable by URL, alongside Guided Tour (`t`), Find a location (`f`), Time calculator (`b`), Compare scales (`x`), Share location (`s`), Bookmarks (`k`), History (`h`), and Auto-Explore (`a`).

---

## Quick Start

### Docker

```bash
docker compose up --build

open http://localhost:3233
```

### Local Development

Requires Node.js (see [`.nvmrc`](./.nvmrc)).

```bash
# Install client dependencies
npm run setup

# Start the Vite development server on port 3218
npm run dev
```

Build for production and serve `client/build` on port 3233:

```bash
npm run build --prefix client
npm start
```

Use `npm run dev:server` to watch `server/` while working on the static server, and `npm test` to run the server and client test suites.

---

## Keyboard Controls

| Key | Action |
|-----|--------|
| `Tab` to the zoom rail | Focus the current level. Browse with `←` `→`, jump to either end with `Home` / `End`, then press `Enter` or `Space` to visit the focused level. |
| `←` `→` | Step between siblings at the current zoom level (including consecutive Bitcoin keys at depth 12) |
| `Shift` + `←` `↑` `↓` `→` | Rotate the 3D camera around the current view |
| `Enter` / `Space` / `Click` | Zoom into hovered selection or step down one level (at Bitcoin Key, `Enter` / `Space` opens the bit inspector and clicking a 3D crystal flips that bit) |
| `Esc` / `Backspace` | Ascend one level |
| `j` | Jump to a random galaxy across the full 256-bit keyspace |
| `m` / `o` | Focus galaxy core / reset camera |
| `t` | Start or end a guided tour. `Space` pauses playback, and `←` `→` (`p` / `n`) step between stops |
| `f` | Find a location by hashing a public phrase or looking up a hexadecimal value |
| `b` | Time calculator |
| `x` | Compare scales |
| `a` | Auto-explore |
| `s` / `k` / `h` | Share location / Bookmarks / Navigation history |
| `i` / `c` | Location details or bit inspector / Controls |

### Deep-Linkable URL Routes

- `/galaxy/:galaxyId`
- `/galaxy/:galaxyId/star/:starId`
- `/galaxy/:galaxyId/star/:starId/planet/:planetId`
- `/galaxy/:g/star/:s/planet/:p/region/:r/sector/:sec/area/:a/ground/:gr/grain/:grn/molecule/:m/atom/:at/quark/:q/string/:str`

---

## Architecture

```text
bituniverse/
├── client/                  # React + Three.js frontend (Vite)
│   └── src/
│       ├── views/           # 3D scale views for all 12 route levels (Galaxy → Bitcoin Key)
│       ├── shaders/         # Custom GLSL photosphere, planet, liquid & quantum shaders
│       ├── components/      # 3D procedural objects, HUD widgets & interactive overlays
│       ├── utils/           # BigInt keyspace hierarchy, Bitcoin key metrics & camera rig
│       └── config/          # Render settings, star distributions & 10 planet biomes
├── docs/                    # README demo video/GIF and scale showcase stills
├── server/                  # Node.js static file server (node:http)
└── Dockerfile               # Multi-stage production container build
```

## License

MIT
