import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "../utils/router";
import BreadcrumbNav from "./BreadcrumbNav";
import ZoomDepthGauge from "./ZoomDepthGauge";
import Explorer, { Rail, GALAXY_CAMERA_VIEWS } from "./Explorer";
import { HIERARCHY_LEVELS } from "../utils/keyspaceHierarchy";
import KeyLookup from "./KeyLookup";
import Bookmarks from "./Bookmarks";
import ShareOverlay from "./ShareOverlay";
import BruteForceCalculator from "./BruteForceCalculator";
import NavigationHistory from "./NavigationHistory";
import ScaleComparison from "./ScaleComparison";
import Inspector, { BitEditor } from "./Inspector";
import GuidedTour, { TOUR_TARGET } from "./GuidedTour";
import { resolveLocation } from "../utils/keyspaceHierarchy";
import { flipHexBit } from "../utils/quarkKeyInteraction";
import { describeLocationContext, generateSystemPlanets } from "../utils/solarSystemData";

describe("Accessibility semantics", () => {
  const origWindow = globalThis.window;
  const origLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    globalThis.window = { location: { origin: "http://localhost:3218" } };
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  });

  afterEach(() => {
    globalThis.window = origWindow;
    globalThis.localStorage = origLocalStorage;
  });

  it("BreadcrumbNav renders nav landmark, native button ancestors, and aria-current page", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <BreadcrumbNav
          items={[
            { label: "Universe", path: "/" },
            { label: "Galaxy 0", path: "/galaxy/0" },
          ]}
        />
      </StaticRouter>
    );

    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toMatch(/<button[^>]*type="button"/);
    expect(html).toContain('aria-current="page"');
  });

  it("ZoomDepthGauge renders nav landmark, native buttons for jump targets, and aria-current step", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <ZoomDepthGauge view="galaxy" />
      </StaticRouter>
    );

    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Zoom depth"');
    expect(html).toContain('aria-current="step"');
    expect(html).toMatch(/<button[^>]*type="button"/);
  });

  it.each([0, 4, HIERARCHY_LEVELS.length - 1])("makes depth %i the zoom rail's only tab stop", (index) => {
    const html = renderToStaticMarkup(<Rail index={index} move={() => {}} />);
    expect(html).toContain('role="toolbar"');
    const buttons = html.match(/<button[^>]*>/g);
    expect(buttons).toHaveLength(HIERARCHY_LEVELS.length);
    buttons.forEach((button, i) => {
      expect(button).toContain(`tabindex="${i === index ? 0 : -1}"`);
      expect(button.includes('aria-current="step"')).toBe(i === index);
    });
  });

  it("Modal dialogs expose role=dialog, aria-modal=true, labelled headings, and native buttons", () => {
    const dialogs = [
      <KeyLookup active onClose={() => {}} />,
      <Bookmarks active onClose={() => {}} currentPath="/galaxy/0" currentView="galaxy" currentLabel="Galaxy 0" />,
      <ShareOverlay active onClose={() => {}} view="galaxy" />,
      <BruteForceCalculator active onClose={() => {}} />,
      <NavigationHistory active onClose={() => {}} history={[]} currentPath="/galaxy/0" />,
      <ScaleComparison active onClose={() => {}} view="galaxy" />,
    ];

    for (const el of dialogs) {
      const html = renderToStaticMarkup(<StaticRouter location="/galaxy/0">{el}</StaticRouter>);
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain("aria-labelledby=");
      expect(html).toMatch(/<button[^>]*type="button"/);
      expect(html).toContain('class="shade"');
      expect(html).toContain('class="circle dismiss"');
    }
  });

  it("BruteForceCalculator exposes computing-power presets as pressed-state buttons", () => {
    const html = renderToStaticMarkup(<BruteForceCalculator active onClose={() => {}} />);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Computing power presets"');
    const chips = html.match(/<button[^>]*class="chip"[^>]*>/g) ?? [];
    expect(chips).toHaveLength(5);
    expect(chips.filter((c) => c.includes('aria-pressed="true"'))).toHaveLength(1);
  });

  it("Bookmarks and NavigationHistory mark the current location and render jump buttons", () => {
    globalThis.localStorage = {
      getItem: () =>
        JSON.stringify([
          { id: 1, path: "/galaxy/0", view: "galaxy", label: "Xaremias", name: null, timestamp: Date.now() },
          { id: 2, path: "/galaxy/1", view: "galaxy", label: "Valen", name: "Favorite", timestamp: Date.now() },
        ]),
      setItem: () => {},
      removeItem: () => {},
    };
    const bookmarksHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <Bookmarks active onClose={() => {}} currentPath="/galaxy/0" currentView="galaxy" currentLabel="Xaremias" />
      </StaticRouter>
    );
    expect(bookmarksHtml).toContain("Current location bookmarked");
    expect(bookmarksHtml).toContain('aria-current="location"');
    expect(bookmarksHtml).toContain('aria-label="Rename Favorite"');
    expect(bookmarksHtml).toContain('aria-label="Remove Favorite"');

    const historyHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/1">
        <NavigationHistory
          active
          onClose={() => {}}
          currentPath="/galaxy/1"
          history={[
            { id: 1, path: "/galaxy/0", view: "galaxy", label: "Xaremias", timestamp: Date.now() - 10000 },
            { id: 2, path: "/galaxy/1", view: "galaxy", label: "Valen", timestamp: Date.now() },
          ]}
        />
      </StaticRouter>
    );
    expect(historyHtml).toContain('aria-current="location"');
    expect(historyHtml).toContain("Xaremias");
    expect(historyHtml).toContain("Valen");
  });

  it("Inspector and BitEditor expose modal semantics, a single matrix tab stop, and bit scale labels", () => {
    const keyRange = {
      start: 42n,
      count: 1n,
      ids: { galaxyId: "0", stringId: "42" },
    };
    const inspectorHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <Inspector range={keyRange} index={11} title="0000002A" move={() => {}} close={() => {}} />
      </StaticRouter>
    );
    expect(inspectorHtml).toContain('role="dialog"');
    expect(inspectorHtml).toContain('aria-modal="true"');
    expect(inspectorHtml).toContain('aria-labelledby="inspector-title"');
    expect(inspectorHtml).toContain('id="inspector-title"');
    expect(inspectorHtml).toContain('aria-label="256-bit binary matrix"');
    expect(inspectorHtml).toContain("View galaxy");
    expect(inspectorHtml).toContain("~500 billion galaxies");

    const editorHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <BitEditor value={42n} move={() => {}} close={() => {}} />
      </StaticRouter>
    );
    const matrixChunk = editorHtml.split('aria-label="256-bit binary matrix"')[1].split("</div>")[0];
    const bitButtons = matrixChunk.match(/<button[^>]*>/g) ?? [];
    expect(bitButtons).toHaveLength(256);
    expect(bitButtons.filter((b) => b.includes('tabindex="0"'))).toHaveLength(1);
    expect(bitButtons.filter((b) => b.includes('tabindex="-1"'))).toHaveLength(255);
    expect(bitButtons[0]).toContain('tabindex="0"');
    expect(bitButtons[0]).toContain("Bit 255, value 0, flips by ~500 billion galaxies");
    expect(bitButtons[255]).toContain("Bit 0, value 0, flips by 1 Bitcoin key");
  });

  it("GuidedTour renders native button controls, live caption, and aria-hidden progress bar", () => {
    const html = renderToStaticMarkup(
      <GuidedTour
        index={0}
        move={() => {}}
        finish={() => {}}
        close={() => {}}
        paused={false}
        setPaused={() => {}}
        range={resolveLocation("galaxy", TOUR_TARGET)}
      />
    );
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('class="tour-progress" aria-hidden="true"');
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(4);
    buttons.forEach((btn) => expect(btn).toContain('type="button"'));
  });

  it("Explorer exposes accessible Galaxy camera viewpoint menu without legacy detached hover pill", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const html = renderToStaticMarkup(
        <Explorer
          index={0}
          title="Xaremias"
          range={resolveLocation("galaxy", { galaxyId: "0" })}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail="Grand-Design Spiral"
          auto={false}
        />
      );
      expect(html).toContain('aria-haspopup="menu"');
      expect(html).toContain('aria-controls="galaxy-view-menu"');
      expect(html).toContain("Oblique view");
      expect(html).not.toContain('class="target"');
      expect(GALAXY_CAMERA_VIEWS.map((v) => v.label)).toEqual([
        "Oblique",
        "Edge-on",
        "Top",
        "Core",
      ]);
    } finally {
      globalThis.document = origDocument;
    }
  });

  it("Explorer renders an accessible status banner for 3D bit flips on Level 12", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const flip = flipHexBit("0".repeat(64), 0);
      const html = renderToStaticMarkup(
        <Explorer
          index={11}
          title="00000000"
          range={resolveLocation("quark", flip.location)}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail={`${flip.galaxyName} · 256 bits`}
          auto={false}
          bitFlip={flip}
          onUndoBitFlip={() => {}}
          onDismissBitFlip={() => {}}
        />
      );
      expect(html).toContain('class="bit-flip-banner"');
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain("Bit 255");
      expect(html).toContain("View galaxy");
      expect(html).toContain("Undo");
      expect(html).toContain('aria-label="Dismiss bit flip notice"');
      expect(html).toContain(`${flip.galaxyName} · 256 bits`);
    } finally {
      globalThis.document = origDocument;
    }
  });

  it("Explorer exposes accessible Star System worlds trigger and Inspector renders contextual telemetry", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const planets = generateSystemPlanets("0", "42");
      const starCtx = describeLocationContext(1, { galaxyId: "0", starId: "42" });
      const html = renderToStaticMarkup(
        <Explorer
          index={1}
          title="Star System 42"
          range={resolveLocation("solarSystem", { galaxyId: "0", starId: "42" })}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail={starCtx.detail}
          auto={false}
          systemPlanets={planets}
          focusedPlanetId={3}
          onPlanetFocus={() => {}}
          onPlanetSelect={() => {}}
        />
      );
      expect(html).toContain('aria-haspopup="menu"');
      expect(html).toContain('aria-controls="system-worlds-menu"');
      expect(html).toContain(`${planets[3].proceduralName} · ${planets[3].name}`);
      expect(html).toContain(starCtx.detail);

      const regionParams = { galaxyId: "0", starId: "42", planetId: "3", regionId: "24" };
      const regionCtx = describeLocationContext(3, regionParams);
      const regionInspector = renderToStaticMarkup(
        <StaticRouter location="/galaxy/0/star/42/planet/3/region/24">
          <Inspector
            range={resolveLocation("map", regionParams)}
            index={3}
            title="Region 24"
            move={() => {}}
            close={() => {}}
            locationRows={regionCtx.inspectorRows}
          />
        </StaticRouter>
      );
      expect(regionInspector).toContain("World");
      expect(regionInspector).toContain(regionCtx.inspectorRows.World);
      expect(regionInspector).toContain("Biome");
      expect(regionInspector).toContain(regionCtx.inspectorRows.Biome);
      expect(regionInspector).toContain("~1,000 km");
    } finally {
      globalThis.document = origDocument;
    }
  });

  it("ScaleComparison exposes an accessible 12-level scale toolbar with roving tabindex and live analogy spotlight", () => {
    const html = renderToStaticMarkup(
      <ScaleComparison active onClose={() => {}} view="grain" onSelectLevel={() => {}} />
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="Inspect a BitUniverse scale"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Current view (Molecule)");
    expect(html).toContain("roughly matches every grain of sand on Earth");

    const toolbarChunk = html
      .split('aria-label="Inspect a BitUniverse scale"')[1]
      .split("</div>")[0];
    const levelButtons = toolbarChunk.match(/<button[^>]*>/g) ?? [];
    expect(levelButtons).toHaveLength(HIERARCHY_LEVELS.length);
    expect(levelButtons.filter((b) => b.includes('tabindex="0"'))).toHaveLength(1);
    expect(levelButtons.filter((b) => b.includes('aria-pressed="true"'))).toHaveLength(1);
    expect(levelButtons[8]).toContain('tabindex="0"');
    expect(levelButtons[8]).toContain('aria-pressed="true"');
  });
});
