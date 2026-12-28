# bituniverse client

React frontend for bituniverse, built with Three.js and React Three Fiber.

## Development

```bash
npm start    # start Vite dev server on port 3218
npm test     # run tests (Vitest)
npm run build # production build to /build
```

## Key Dependencies

- **react** / **react-dom** — UI framework
- **three** — 3D WebGL engine
- **@react-three/fiber** — React renderer for Three.js
- **@fontsource-variable/inter** / **@fontsource-variable/space-grotesk** — Self-hosted UI & display typography

## Directory Structure

```
src/
├── components/
│   ├── 3d/                # Three.js mesh & post-processing components (Galaxy, ProceduralPlanet, BloomComposer, ScenePrimitives, SceneCallout)
│   ├── Explorer.jsx       # Main HUD & navigation shell
│   ├── Inspector.jsx      # Location details & 256-bit key inspector
│   └── *Overlay / Tools   # GuidedTour, KeyLookup, BruteForceCalculator, ScaleComparison, Bookmarks, NavigationHistory, ShareOverlay, ControlsOverlay, AutoExplore, CanvasErrorBoundary
├── views/                 # Route-level 3D scale views (GalaxiesView, SolarSystemView, PlanetView, GlobeView, RegionView, ContinentView, TerrainTileView, AreaView, GroundView, GrainView, MoleculeView, AtomView, QuarkView)
├── shaders/               # Custom GLSL shaders (CosmicShaders, GalaxyShaders)
├── config/
│   ├── planetTypes.js     # Planet generation parameters
│   ├── renderConfig.js    # Camera, bloom, fog settings
│   └── starDistributions.js
├── utils/                 # Keyspace hierarchy, Bitcoin key utils, router, camera/scene helpers, soundscape
├── App.js                 # Root component with routing
├── Scene.js               # Main Three.js canvas wrapper
└── index.js               # Entry point & CSS imports (index.css, theme.css, explorer.css)
```

## Rendering Pipeline

The scene uses a multi-layer approach:
1. Background star field (14,000 stars at Galaxy, 5,000 at Star System and Planet, and 1,200 at Molecule and deeper; Region to Grain have none)
2. Galaxy/Solar System/Planet geometry
3. Bloom post-processing pass
