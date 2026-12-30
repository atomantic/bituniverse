import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "../utils/router";
import Explorer, { Power, Rail, Tools, GALAXY_CAMERA_VIEWS, formatLiveAnnouncement, shortcuts } from "./Explorer";
import { PANEL_LABELS, formatDocumentTitle, getCameraRotateCommand } from "../Scene";
import ControlsOverlay from "./ControlsOverlay";
import { HIERARCHY_LEVELS } from "../utils/keyspaceHierarchy";
import KeyLookup from "./KeyLookup";
import Bookmarks from "./Bookmarks";
import ShareOverlay from "./ShareOverlay";
import BruteForceCalculator from "./BruteForceCalculator";
import NavigationHistory from "./NavigationHistory";
import ScaleComparison from "./ScaleComparison";
import Inspector, { BitEditor } from "./Inspector";
import GuidedTour, { CAPTIONS, TOUR_TARGET } from "./GuidedTour";
import { resolveLocation } from "../utils/keyspaceHierarchy";
import { flipHexBit } from "../utils/quarkKeyInteraction";
import { describeLocationContext, generateSystemPlanets } from "../utils/solarSystemData";

describe("Accessibility semantics", () => {
  it("announces powers without changing their visible notation", () => {
    const html = renderToStaticMarkup(<Power base={10} exponent={65} />);
    expect(html).toBe('10<sup aria-hidden="true">65</sup><span class="sr-only"> to the power 65</span>');
  });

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

  it("all nine overlays render a native dialog with a labelled panel and one dismiss button", () => {
    const onClose = () => {};
    const dialogs = [
      ["lookup", "lookup-title", <KeyLookup onClose={onClose} />],
      ["bookmarks", "bookmarks-title", <Bookmarks onClose={onClose} currentPath="/galaxy/0" />],
      ["share", "share-title", <ShareOverlay onClose={onClose} view="galaxy" />],
      ["calculator", "brute-force-title", <BruteForceCalculator onClose={onClose} />],
      ["history", "navigation-history-title", <NavigationHistory onClose={onClose} history={[]} />],
      ["compare", "scale-comparison-title", <ScaleComparison onClose={onClose} view="galaxy" />],
      ["controls", "controls-title", <ControlsOverlay onClose={onClose} />],
      ["tools", "tools-title", <Tools onClose={onClose} show={() => {}} />],
      ["info", "inspector-title", (
        <Inspector onClose={onClose} range={resolveLocation("galaxy", { galaxyId: 0 })} index={0} title="Xaremias" />
      )],
    ];

    for (const [panel, titleId, overlay] of dialogs) {
      const html = renderToStaticMarkup(
        <StaticRouter location="/galaxy/0">
          {React.cloneElement(overlay, { label: PANEL_LABELS[panel] })}
        </StaticRouter>
      );
      expect(html.match(/<dialog\b/g)).toHaveLength(1);
      expect(html).toContain(`<dialog class="modal" aria-label="${PANEL_LABELS[panel]}">`);
      expect(html).not.toContain('role="dialog"');
      expect(html).toMatch(new RegExp(`<(section|form)[^>]*aria-labelledby="${titleId}"`));
      expect(html).toContain(`<h2 id="${titleId}">`);
      expect(html.match(/<button type="button" class="circle dismiss"/g)).toHaveLength(1);
    }

    for (const [, [panelKey, expectedLabel]] of Object.entries(shortcuts)) {
      expect(PANEL_LABELS[panelKey]).toBe(expectedLabel);
    }
    expect(PANEL_LABELS.tools).toBe("Tools");
  });

  it("BruteForceCalculator exposes computing-power presets as pressed-state buttons and a live Insight region", () => {
    const html = renderToStaticMarkup(<BruteForceCalculator onClose={() => {}} />);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Computing power presets"');
    const chips = html.match(/<button[^>]*class="chip"[^>]*>/g) ?? [];
    expect(chips).toHaveLength(5);
    expect(chips.filter((c) => c.includes('aria-pressed="true"'))).toHaveLength(1);
    expect(html).toMatch(/<p aria-live="polite">[^<]+<\/p>/);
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
        <Bookmarks onClose={() => {}} currentPath="/galaxy/0" currentLabel="Xaremias" />
      </StaticRouter>
    );
    expect(bookmarksHtml).toContain('<ul class="list-scroll">');
    expect(bookmarksHtml).toContain('<li class="list-row current">');
    expect(bookmarksHtml).toContain('<button type="button" class="glass bookmark-add" aria-disabled="true">');
    expect(bookmarksHtml).toContain("Current location bookmarked");
    expect(bookmarksHtml).toContain('aria-current="location"');
    expect(bookmarksHtml).toContain('aria-label="Rename Favorite"');
    expect(bookmarksHtml).toContain('aria-label="Remove Favorite"');

    const historyHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/1">
        <NavigationHistory
          onClose={() => {}}
          currentPath="/galaxy/1"
          history={[
            { id: 1, path: "/galaxy/0", view: "galaxy", label: "Xaremias", timestamp: Date.now() - 10000 },
            { id: 2, path: "/galaxy/1", view: "galaxy", label: "Valen", timestamp: Date.now() },
          ]}
        />
      </StaticRouter>
    );
    expect(historyHtml).toContain('<ul class="list-scroll">');
    expect(historyHtml).toContain('aria-label="Close Navigation history"');
    expect(historyHtml).toContain('<li data-current="true">');
    expect(historyHtml).toContain('aria-current="location"');
    expect(historyHtml).toContain("Xaremias");
    expect(historyHtml).toContain("Valen");
  });

  it("Inspector and BitEditor omit nested dialog roles, expose a single matrix tab stop, and announce metrics without duplicating readout", () => {
    const keyRange = {
      start: 42n,
      count: 1n,
      ids: { galaxyId: "0", stringId: "42" },
    };
    const inspectorHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <Inspector range={keyRange} index={11} title="0000002A" move={() => {}} onClose={() => {}} />
      </StaticRouter>
    );
    expect(inspectorHtml).not.toContain('role="dialog"');
    expect(inspectorHtml).not.toContain('aria-modal="true"');
    expect(inspectorHtml).toContain('aria-labelledby="inspector-title"');
    expect(inspectorHtml).toContain('id="inspector-title"');
    expect(inspectorHtml).toContain('aria-label="256-bit binary matrix"');
    expect(inspectorHtml).toContain("View galaxy");
    expect(inspectorHtml).toContain("~500 billion galaxies");
    const routeHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <Inspector range={keyRange} index={2} title="Solar system" move={() => {}} onClose={() => {}} />
      </StaticRouter>
    );
    expect(routeHtml).toContain('aria-current="location"');
    expect((routeHtml.match(/aria-current="location"/g) ?? [])).toHaveLength(1);

    const editorHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <BitEditor value={42n} move={() => {}} close={() => {}} />
      </StaticRouter>
    );
    expect(editorHtml).not.toMatch(/class="bit-readout[^"]*"[^>]*aria-live/);
    expect(editorHtml).toContain('<p class="bit-metrics" aria-live="polite">');
    expect(editorHtml).toContain('class="copy-status" role="status" aria-live="polite" aria-atomic="true"></span>');
    expect(editorHtml).toContain('class="glass">Copy hex</button>');
    expect(editorHtml).toMatch(/<button type="button" class="glass" aria-disabled="true">Undo all<\/button>/);
    const matrixChunk = editorHtml.split('aria-label="256-bit binary matrix"')[1].split("</div>")[0];
    const bitButtons = matrixChunk.match(/<button[^>]*>/g) ?? [];
    expect(bitButtons).toHaveLength(256);
    expect(bitButtons.filter((b) => b.includes('tabindex="0"'))).toHaveLength(1);
    expect(bitButtons.filter((b) => b.includes('tabindex="-1"'))).toHaveLength(255);
    expect(bitButtons[0]).toContain('tabindex="0"');
    expect(bitButtons[0]).toContain("Bit 255, value 0, flips by ~500 billion galaxies");
    expect(bitButtons[255]).toContain("Bit 0, value 0, flips by 1 Bitcoin key");
  });

  it("GuidedTour renders native button controls, non-live caption, and aria-hidden progress bar", () => {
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
    expect(html).not.toContain("aria-live");
    expect(html).toContain('<div class="tour-caption">');
    expect(html).toContain('class="tour-progress" aria-hidden="true"');
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(4);
    buttons.forEach((btn) => expect(btn).toContain('type="button"'));
  });

  it("Explorer uses a fixed Sound label with aria-pressed and KeyLookup keeps aria-live off the hex card", () => {
    const origDocument = globalThis.document;
    const origAudioContext = globalThis.AudioContext;
    globalThis.document = { fullscreenEnabled: false };
    globalThis.AudioContext = function AudioContext() {};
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
      expect(html).toContain('aria-label="Sound"');
      expect(html).toContain('aria-pressed="false"');
      expect(html).not.toContain("Mute sound");
      expect(html).not.toContain("Enable sound");
    } finally {
      globalThis.document = origDocument;
      globalThis.AudioContext = origAudioContext;
    }

    const lookupHtml = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <KeyLookup onClose={() => {}} />
      </StaticRouter>
    );
    expect(lookupHtml).not.toMatch(/class="result lookup-card[^"]*"[^>]*aria-live/);
    expect(lookupHtml).toContain('<div class="sr-only" aria-live="polite" aria-atomic="true"></div>');
  });

  it("Explorer exposes the Galaxy camera viewpoint dropdown without menu roles", () => {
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
      expect(html).not.toContain('aria-haspopup="menu"');
      expect(html).not.toContain('role="menu"');
      expect(html).not.toContain('role="menuitemradio"');
      expect(html).toContain('aria-expanded="false"');
      expect(html).not.toContain('aria-controls="galaxy-view-menu"');
      expect(html).toContain("Oblique view");
      expect(html).not.toContain('class="target"');
      expect(html).not.toMatch(/<h1[^>]*aria-live/);
      expect(html.match(/aria-live=/g) ?? []).toHaveLength(1);
      expect(html).toContain(
        '<div class="sr-only" aria-live="polite" aria-atomic="true">Galaxy Xaremias, level 1 of 12</div>'
      );
      const remainderHtml = renderToStaticMarkup(
        <Explorer
          index={0}
          title="Remainder"
          range={resolveLocation("galaxy", { galaxyId: "1000000000000" })}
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
      expect(remainderHtml).toContain('~10<sup aria-hidden="true">12</sup><span class="sr-only"> to the power 12</span> possible keys');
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

  it("Explorer announces 3D bit flips once via the persistent live region and keeps the banner non-live", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const flip = flipHexBit("0".repeat(64), 0);
      const html = renderToStaticMarkup(
        <Explorer
          index={11}
          title="00000000"
          range={resolveLocation("string", flip.location)}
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
      expect(html).toContain('<div class="bit-flip-banner">');
      expect(html).not.toContain('role="status"');
      expect(html.match(/aria-live=/g) ?? []).toHaveLength(1);
      expect(html).toContain(
        `<div class="sr-only" aria-live="polite" aria-atomic="true">Bit 255 0 → 1, Jumped ${flip.scale.jumpText} → ${flip.galaxyName}</div>`
      );
      expect(html).toContain("Bit 255");
      expect(html).toContain("View galaxy");
      expect(html).toContain("Undo");
      expect(html).toContain('aria-label="Dismiss bit flip notice"');
      expect(html).toContain(`${flip.galaxyName} · 256 bits`);
    } finally {
      globalThis.document = origDocument;
    }
  });

  it("Explorer maintains one persistent live region across locations and tour stops and formats document titles", () => {
    expect(formatDocumentTitle("Xaremias")).toBe("Xaremias • BitUniverse");
    expect(formatDocumentTitle("Star System 42")).toBe("Star System 42 • BitUniverse");
    expect(formatDocumentTitle("")).toBe("BitUniverse • Bitcoin Keyspace Explorer");

    expect(formatLiveAnnouncement({ index: 0, title: "Xaremias" })).toBe(
      "Galaxy Xaremias, level 1 of 12"
    );
    expect(formatLiveAnnouncement({ index: 1, title: "Star System 42" })).toBe(
      "Star System 42, level 2 of 12"
    );
    expect(formatLiveAnnouncement({ index: 2, title: "Aurelia" })).toBe(
      "Planet Aurelia, level 3 of 12"
    );
    expect(formatLiveAnnouncement({ index: 3, title: "Region 24" })).toBe(
      "Region 24, level 4 of 12"
    );
    expect(formatLiveAnnouncement({ index: 11, title: "0000002A" })).toBe(
      "Bitcoin Key 0000002A, level 12 of 12"
    );
    expect(formatLiveAnnouncement({ index: 1, title: "Star System 42", tour: { paused: false } })).toBe(
      `Star System 42, level 2 of 12. ${CAPTIONS[1]}`
    );
    const partialPlanet = resolveLocation("planet", { galaxyId: "1000000000000", starId: "0", planetId: "0" });
    expect(
      formatLiveAnnouncement({
        index: 2,
        title: "Aurelia",
        tour: { paused: false, range: partialPlanet },
      })
    ).toBe("Planet Aurelia, level 3 of 12. This is the partial range left over at the end of its parent.");

    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const starHtml = renderToStaticMarkup(
        <Explorer
          index={1}
          title="Star System 42"
          range={resolveLocation("star", { galaxyId: "0", starId: "42" })}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail="G-type · 10 planets"
          auto={false}
        />
      );
      expect(starHtml.match(/aria-live=/g) ?? []).toHaveLength(1);
      expect(starHtml).toContain(
        '<div class="sr-only" aria-live="polite" aria-atomic="true">Star System 42, level 2 of 12</div>'
      );

      const tourHtml = renderToStaticMarkup(
        <Explorer
          index={1}
          title="Star System 42"
          range={resolveLocation("star", { galaxyId: "0", starId: "42" })}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={{
            paused: false,
            setPaused: () => {},
            range: resolveLocation("star", { galaxyId: "0", starId: "42" }),
            close: () => {},
            finish: () => {},
          }}
          onCamera={() => {}}
          detail="G-type · 10 planets"
          auto={false}
        />
      );
      expect(tourHtml.match(/aria-live=/g) ?? []).toHaveLength(1);
      expect(tourHtml).toContain('<div class="tour-caption">');
      expect(tourHtml).toContain(
        `<div class="sr-only" aria-live="polite" aria-atomic="true">Star System 42, level 2 of 12. ${CAPTIONS[1]}</div>`
      );
      const localFlip = flipHexBit("0".repeat(64), 255);
      expect(formatLiveAnnouncement({
        index: 11,
        title: "00000001",
        flipSummary: {
          bitLabel: `Bit ${localFlip.bit}`,
          transitionLabel: `${localFlip.from} → ${localFlip.to}`,
          jumpLabel: `Moved ${localFlip.scale.jumpText}`,
          destinationLabel: null,
        },
      })).toBe(`Bit 0 0 → 1, Moved ${localFlip.scale.jumpText}`);

      const autoHtml = renderToStaticMarkup(
        <Explorer
          index={11}
          title="00000001"
          range={resolveLocation("string", localFlip.location)}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail="Xaremias · 256 bits"
          auto={true}
          bitFlip={localFlip}
        />
      );
      expect(autoHtml.match(/aria-live=/g) ?? []).toHaveLength(1);
      expect(autoHtml).toContain(
        '<div class="sr-only" aria-live="polite" aria-atomic="true">Bitcoin Key 00000001, level 12 of 12</div>'
      );

      for (const variantHtml of [starHtml, tourHtml, autoHtml]) {
        expect(variantHtml.startsWith('<div class="explorer"><div class="sr-only" aria-live="polite" aria-atomic="true">')).toBe(true);
      }
    } finally {
      globalThis.document = origDocument;
    }
  });

  it("Explorer exposes the Star System worlds dropdown and Inspector renders contextual telemetry", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const planets = generateSystemPlanets("0", "42");
      const starCtx = describeLocationContext(1, { galaxyId: "0", starId: "42" });
      const html = renderToStaticMarkup(
        <Explorer
          index={1}
          title="Star System 42"
          range={resolveLocation("star", { galaxyId: "0", starId: "42" })}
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
      expect(html).not.toContain('aria-haspopup="menu"');
      expect(html).not.toContain('role="menu"');
      expect(html).not.toContain('role="menuitem"');
      expect(html).toContain('aria-expanded="false"');
      expect(html).not.toContain('aria-controls="system-worlds-menu"');
      expect(html).toContain(`${planets[3].proceduralName} · ${planets[3].name}`);
      expect(html).toContain(starCtx.detail);

      const regionParams = { galaxyId: "0", starId: "42", planetId: "3", regionId: "24" };
      const regionCtx = describeLocationContext(3, regionParams);
      const regionInspector = renderToStaticMarkup(
        <StaticRouter location="/galaxy/0/star/42/planet/3/region/24">
          <Inspector
            range={resolveLocation("region", regionParams)}
            index={3}
            title="Region 24"
            move={() => {}}
            onClose={() => {}}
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
      <ScaleComparison onClose={() => {}} view="molecule" onSelectLevel={() => {}} />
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

  it("maps Shift+Arrow keys to camera rotation without intercepting plain arrows or modified chords", () => {
    expect(getCameraRotateCommand({ key: "ArrowLeft", shiftKey: true })).toBe("left");
    expect(getCameraRotateCommand({ key: "ArrowRight", shiftKey: true })).toBe("right");
    expect(getCameraRotateCommand({ key: "ArrowUp", shiftKey: true })).toBe("up");
    expect(getCameraRotateCommand({ key: "ArrowDown", shiftKey: true })).toBe("down");

    expect(getCameraRotateCommand({ key: "ArrowLeft", shiftKey: false })).toBeNull();
    expect(getCameraRotateCommand({ key: "ArrowRight", shiftKey: false })).toBeNull();
    expect(getCameraRotateCommand({ key: "ArrowLeft", shiftKey: true, ctrlKey: true })).toBeNull();
    expect(getCameraRotateCommand({ key: "ArrowRight", shiftKey: true, metaKey: true })).toBeNull();
    expect(getCameraRotateCommand({ key: "ArrowUp", shiftKey: true, altKey: true })).toBeNull();
  });

  it("Explorer renders native Rotate left and Rotate right camera buttons and ControlsOverlay documents Shift+Arrow", () => {
    const origDocument = globalThis.document;
    globalThis.document = { fullscreenEnabled: false };
    try {
      const html = renderToStaticMarkup(
        <Explorer
          index={2}
          title="Aurelia"
          range={resolveLocation("planet", { galaxyId: "0", starId: "42", planetId: "3" })}
          move={() => {}}
          step={() => {}}
          random={() => {}}
          show={() => {}}
          startTour={() => {}}
          tour={null}
          onCamera={() => {}}
          detail="Rocky · 1.0 g"
          auto={false}
        />
      );
      const cameraChunk = html.split('<div class="camera">')[1].split("</div>")[0];
      expect(cameraChunk).toContain('aria-label="Rotate left"');
      expect(cameraChunk).toContain('aria-label="Rotate right"');
      const cameraButtons = cameraChunk.match(/<button[^>]*>/g) ?? [];
      expect(cameraButtons).toHaveLength(5);
      cameraButtons.forEach((btn) => expect(btn).toContain('type="button"'));
    } finally {
      globalThis.document = origDocument;
    }

    const controlsHtml = renderToStaticMarkup(<ControlsOverlay onClose={() => {}} />);
    expect(controlsHtml).toContain("Rotate camera");
    expect(controlsHtml).toContain("Shift + ← ↑ ↓ →");
  });
});
