# bituniverse client

React frontend for bituniverse, built with React and Three.js.

## Development

```bash
npm start    # start Vite dev server on port 3218
npm test     # run tests (Vitest)
npm run build # production build to build/
```

## Key Dependencies

- **react** / **react-dom** — UI framework
- **three** — 3D WebGL engine

## Directory Structure

```
src/
├── assets/
│   └── fonts/             # Self-hosted Inter and Space Grotesk variable fonts and OFL notices
├── components/
│   ├── 3d/                # Three.js mesh & post-processing components (ThreeElements, Galaxy, ProceduralPlanet, BloomComposer, ScenePrimitives, SceneCallout, TerrainPrimitives)
│   ├── Explorer.jsx       # Main HUD & navigation shell
│   ├── Inspector.jsx      # Location details & 256-bit key inspector
│   └── *Overlay / Tools   # GuidedTour, KeyLookup, BruteForceCalculator, ScaleComparison, Bookmarks, NavigationHistory, ShareOverlay, ControlsOverlay, AutoExplore, CanvasErrorBoundary
├── views/                 # Route-level 3D scale views (GalaxiesView, SolarSystemView, PlanetView, RegionView, TerrainTileView, GrainView, MoleculeView, AtomView, QuarkView, KeyView)
├── shaders/               # Custom GLSL shaders (CosmicShaders, GalaxyShaders)
├── config/
│   ├── planetTypes.js     # Planet generation parameters
│   ├── renderConfig.js    # Camera, bloom, fog settings
│   └── starDistributions.js
├── utils/                 # Three.js canvas host (threeHost), keyspace hierarchy, Bitcoin key utils, router, camera/scene helpers, soundscape
├── App.js                 # Root component with routing
├── Scene.js               # Main Three.js canvas wrapper
└── index.js               # Entry point that imports index.css
```

## Three.js Host

Scenes are React components that render no DOM. There is no separate React renderer for Three.js:

- `utils/threeHost.js` owns the renderer, scene, camera, frame loop and pointer events. It exports `Canvas`, `useThree` (read host state), `useFrame` (run a callback every frame), `useThreeObject` (attach an object you create and dispose) and `useSceneEnvironment` (background and fog).
- `components/3d/ThreeElements.js` declares scene components on top of it, such as `<Mesh>`, `<Group>`, `<SphereGeometry>` and `<MeshBasicMaterial>`. `args` are constructor arguments; other props are assigned to the object. To use another Three.js class, add a line there.

An element disposes the object it created. Geometries, materials and objects passed in as props belong to the component that created them.

`utils/threeTestUtils.jsx` mounts real scenes in tests, with only drawing and layout replaced.

## Rendering Pipeline

The scene uses a multi-layer approach:
1. Background star field (14,000 stars at Galaxy, 5,000 at Star System and Planet, and 1,200 at Molecule and deeper; Region to Grain have none)
2. Galaxy/Solar System/Planet geometry
3. Bloom post-processing pass
