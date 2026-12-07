<div align="center">
  <img src="./client/public/bituniverse-1024.png" alt="BitUniverse logo" width="88" />
  <h1>BitUniverse</h1>
  <p><strong>An interactive 3D journey through all 2<sup>256</sup> possible Bitcoin private keys — from galaxies down to individual Planck-scale keys.</strong></p>
  <p>
    <strong><a href="https://atomantic.github.io/bituniverse/">Launch Live Demo →</a></strong> ·
    <a href="#the-12-scale-layers">12 Scale Layers</a> ·
    <a href="#features">Features</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#keyboard-controls">Controls</a> ·
    <a href="./docs/bituniverse-demo.webm">Watch HD WebM</a>
  </p>
</div>

<p align="center">
  <img src="./docs/bituniverse-demo.gif" alt="BitUniverse 12-layer descent from Galaxy to individual 256-bit Bitcoin private key" width="100%" />
</p>
<p align="center">
  <sub>Stepping through all 12 cosmic-to-quantum scales — from a 500,000-star spiral galaxy down to a live 256-bit Bitcoin private key superstring (<a href="./docs/bituniverse-demo.webm">HD WebM video</a>).</sub>
</p>

---

## The Scale of 2<sup>256</sup>

> Every Universe holds **1 trillion galaxies**. Every galaxy holds **100 billion stars**. Every star averages **10 planets**. Every planet averages **10<sup>19</sup> grains of sand**.
>
> It takes **1.16 × 10<sup>34</sup> universes** — roughly *ten nonillion* universes packed with sandy planets — to map every possible 256-bit key to a single grain. BitUniverse compresses that incomprehensible vastness into **12 continuous, deterministic 3D zoom layers** you can actually fly through.

## The 12 Scale Layers

| Galaxy (`~10⁶⁵` keys) | Star System (`~10⁶²` keys) | Planet (`~10⁶¹` keys) |
| :---: | :---: | :---: |
| ![Galaxy](./docs/screenshots/01-galaxy.png) | ![Star System](./docs/screenshots/02-solar-system.png) | ![Planet](./docs/screenshots/03-planet.png) |
| <sub>500k-star spiral galaxies with dual-layer procedural nebulae</sub> | <sub>Boiling photosphere star, volumetric corona, 2,400-asteroid belt & lit planets</sub> | <sub>10 GPU-shaded planet biomes, clouds, Rayleigh atmosphere, Cassini rings & 7×7 region scanner</sub> |

| Orbital Region (`~10⁵⁴` keys) | Sand Grain Field (`~10²⁶` keys) | Crystal Lattice (`~10¹⁹` keys) |
| :---: | :---: | :---: |
| ![Orbital Region](./docs/screenshots/04-region.png) | ![Sand Grain Field](./docs/screenshots/05-sand-grains.png) | ![Crystal Lattice](./docs/screenshots/06-crystal-lattice.png) |
| <sub>Biome-matched sculpted terrain, animated ocean/magma shader & LIDAR survey grid</sub> | <sub>2,000 faceted macro mineral & quartz grains on a sunlit sediment bed</sub> | <sub>729-node tetrahedral silicate lattice oscillating inside a translucent quartz grain</sub> |

| Molecular Cloud (`~10¹²` keys) | Hadron Nucleus & Quarks (`~10⁵` keys) | 256-Bit Bitcoin Key (`1` key) |
| :---: | :---: | :---: |
| ![Molecular Cloud](./docs/screenshots/07-molecule.png) | ![Hadron Nucleus & Quarks](./docs/screenshots/08-atom-quarks.png) | ![256-Bit Bitcoin Key](./docs/screenshots/09-bitcoin-key.png) |
| <sub>500-atom helical macromolecule with covalent bonds & volumetric electron cloud</sub> | <sub>500 QCD quarks in nucleon triplets, gluon arcs & orbiting electron wavepackets</sub> | <sub>Live 256-bit Calabi-Yau superstring resonator, 16×16 bit matrix, hex key & educational WIF</sub> |

<details>
<summary><strong>Full 12-level hierarchy breakdown (all 12 levels)</strong></summary>

| # | Layer | Keys / Unit | Visual Scale |
|---:|---|---|---|
| 1 | **Galaxy** | `~10⁶⁵` | 500k-star procedural spiral galaxy & dual-layer nebulae |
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

- **12-Layer Continuous 3D Descent** — Fly seamlessly from galaxies to stars, planets, terrain, sand grains, crystal lattices, molecules, quarks, and individual 256-bit Bitcoin keys.
- **Procedural Determinism** — Zero stored universe data: every coordinate deterministically generates the exact same cosmic, geological, and quantum structure.
- **Custom GLSL Shaders & Adaptive Bloom** — GPU simplex/fBm photospheres, multi-biome planets with Rayleigh atmospheric scattering, Cassini ring shadows, animated liquid/magma shaders, and quantum probability clouds.
- **Live 256-Bit Bitcoin Key Inspector** — At the deepest layer, inspect all 256 bits materialized in 3D and as a 16×16 binary matrix, check secp256k1 validity and bit entropy, copy the 64-character hex key, or step through sequential keys (`←` / `→`) and watch the bits flip live.
- **Deep-Linkable URLs & Built-in Tools** — Every location down to a single key is shareable by URL, alongside Guided Tour (`t`), Key Lookup (`f`), Brute-Force Calculator (`b`), Scale Comparison (`x`), Bookmarks (`k`), History (`h`), and Auto-Explore (`a`).

---

## Quick Start

### Docker

```bash
mkdir -p ~/.bituniverse

docker run --rm --name bituniverse \
  -p 3233:3233 \
  -v ~/.bituniverse:/app/server/data \
  ghcr.io/atomantic/bituniverse:latest

open http://localhost:3233
```

### Local Development

Requires Node.js (see [`.nvmrc`](./.nvmrc)).

```bash
# Install dependencies for server and client
npm run setup

# Start Express API (port 3233) + Vite dev server (port 3218)
npm run dev
```

Run tests or build for production:

```bash
npm test
npm run build --prefix client
```

---

## Keyboard Controls

| Key | Action |
|-----|--------|
| `←` `→` | Step between siblings at the current zoom level (including consecutive Bitcoin keys at depth 12) |
| `Enter` / `Space` / `Click` | Zoom into hovered selection (or step down one level) |
| `Esc` / `Backspace` | Ascend one level |
| `j` | Jump to a random galaxy across the full 256-bit keyspace |
| `m` / `o` | Focus galaxy center / reset camera |
| `t` | Guided tour across all 12 scales |
| `f` | Key lookup — jump directly to any 256-bit hex key |
| `b` | Brute-force calculator |
| `x` | Scale comparison |
| `a` | Auto-explore |
| `s` / `k` / `h` | Share link / Bookmarks / Navigation history |
| `i` / `c` | Toggle info HUD / Controls overlay |

### Deep-Linkable URL Routes

- `/galaxy/:galaxyId`
- `/galaxy/:galaxyId/star/:starId`
- `/galaxy/:galaxyId/star/:starId/planet/:planetId`
- `/galaxy/:g/star/:s/planet/:p/region/:r/sector/:sec/area/:a/ground/:gr/grain/:grn/molecule/:m/atom/:at/quark/:q/string/:str`

---

## Architecture

```text
bituniverse/
├── client/                  # React + Three.js / React Three Fiber frontend (Vite)
│   └── src/
│       ├── views/           # 12 route-level 3D scale views (Galaxy → Bitcoin Key)
│       ├── shaders/         # Custom GLSL photosphere, planet, liquid & quantum shaders
│       ├── components/      # 3D procedural objects, HUD widgets & interactive overlays
│       ├── utils/           # BigInt keyspace hierarchy, Bitcoin key metrics & camera rig
│       └── config/          # Render settings, star distributions & 10 planet biomes
├── docs/                    # README demo video/GIF and scale showcase stills
├── server/                  # Express.js static & API server
└── Dockerfile               # Multi-stage production container build
```

## License

MIT
