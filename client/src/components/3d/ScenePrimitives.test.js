// @vitest-environment happy-dom
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { vi } from "vitest";

const r3fState = {
  camera: null,
  gl: null,
  scene: null,
  size: { width: 800, height: 600 },
  events: { connected: null },
  invalidate: vi.fn(),
  frameCallbacks: [],
};

vi.mock("@react-three/fiber", () => ({
  useThree: (selector) => (selector ? selector(r3fState) : r3fState),
  useFrame: (cb, priority = 0) => {
    r3fState.frameCallbacks.push({ cb, priority });
  },
}));

const mockRoots = [];
const { createRoot: createTestRoot } = await vi.importActual("react-dom/client");
vi.mock("react-dom/client", async (original) => {
  const { createRoot } = await original();
  return {
    createRoot: (container) => {
      const root = createRoot(container);
      vi.spyOn(root, "render");
      mockRoots.push(root);
      return root;
    },
  };
});

vi.mock("../../utils/sceneKit", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, motionTime: vi.fn(actual.motionTime) };
});

import {
  buildStarfieldData,
  StarfieldMaterial,
  calculateScreenPosition,
  isObjectBehindCamera,
  calculateObjectZIndex,
  updateHtmlOverlay,
  OrbitControls,
  Stars,
  Html,
  QuantumFieldShell,
} from "./ScenePrimitives";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { motionTime } from "../../utils/sceneKit";

function createFakeDomElement() {
  const listeners = new Map();
  const children = [];
  const docListeners = new Map();
  const doc = {
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    _listeners: docListeners,
  };
  const makeNode = (tag = "div") => ({
    tagName: tag.toUpperCase(),
    style: { cssText: "", touchAction: "" },
    className: "",
    children,
    parentNode: null,
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    getRootNode() {
      return doc;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    _listeners: listeners,
    _doc: doc,
  });
  return makeNode("canvas");
}

function makeCamera(pos = [0, 0, 10], lookAt = [0, 0, 0]) {
  const cam = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.lookAt(lookAt[0], lookAt[1], lookAt[2]);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

describe("ScenePrimitives parity tests", () => {
  beforeEach(() => {
    r3fState.camera = makeCamera();
    const parent = createFakeDomElement();
    const canvas = createFakeDomElement();
    parent.appendChild(canvas);
    r3fState.gl = { domElement: canvas };
    r3fState.scene = new THREE.Scene();
    r3fState.size = { width: 800, height: 600 };
    r3fState.events = { connected: null };
    r3fState.invalidate = vi.fn();
    r3fState.frameCallbacks = [];
    mockRoots.length = 0;
  });

  describe("buildStarfieldData & StarfieldMaterial", () => {
    it("generates positions, HSL colors, and sizes matching drei Stars geometry", () => {
      const data = buildStarfieldData({
        radius: 100,
        depth: 50,
        count: 200,
        factor: 4,
        saturation: 1,
      });

      expect(data.positions).toBeInstanceOf(Float32Array);
      expect(data.colors).toBeInstanceOf(Float32Array);
      expect(data.sizes).toBeInstanceOf(Float32Array);
      expect(data.positions.length).toBe(200 * 3);
      expect(data.colors.length).toBe(200 * 3);
      expect(data.sizes.length).toBe(200);

      for (let i = 0; i < 200; i++) {
        const x = data.positions[i * 3];
        const y = data.positions[i * 3 + 1];
        const z = data.positions[i * 3 + 2];
        const dist = Math.hypot(x, y, z);
        expect(dist).toBeGreaterThanOrEqual(100 - 1e-3);
        expect(dist).toBeLessThanOrEqual(150 + 1e-3);
        expect(data.sizes[i]).toBeGreaterThanOrEqual(2);
        expect(data.sizes[i]).toBeLessThanOrEqual(4);
      }

      const expectedFirst = new THREE.Color().setHSL(0, 1, 0.9);
      expect(data.colors[0]).toBeCloseTo(expectedFirst.r, 5);
      expect(data.colors[1]).toBeCloseTo(expectedFirst.g, 5);
      expect(data.colors[2]).toBeCloseTo(expectedFirst.b, 5);
    });

    it("handles count=0 cleanly", () => {
      const data = buildStarfieldData({ radius: 100, depth: 50, count: 0, factor: 4, saturation: 0 });
      expect(data.positions.length).toBe(0);
      expect(data.colors.length).toBe(0);
      expect(data.sizes.length).toBe(0);
    });

    it("configures StarfieldMaterial uniforms, blending, and modern colorspace chunk", () => {
      const mat = new StarfieldMaterial();
      expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
      expect(mat.uniforms.time.value).toBe(0);
      expect(mat.blending).toBe(THREE.AdditiveBlending);
      expect(mat.depthWrite).toBe(false);
      expect(mat.transparent).toBe(true);
      expect(mat.vertexColors).toBe(true);
      expect(mat.fragmentShader).toContain("#include <tonemapping_fragment>");
      expect(mat.fragmentShader).toContain("#include <colorspace_fragment>");
      mat.dispose();
    });
  });

  describe("Html projection helpers", () => {
    it("projects origin to viewport center and offsets symmetrically", () => {
      const camera = makeCamera([0, 0, 10], [0, 0, 0]);
      const size = { width: 800, height: 600 };

      const centerGroup = new THREE.Group();
      centerGroup.updateMatrixWorld(true);
      const [cx, cy] = calculateScreenPosition(centerGroup, camera, size);
      expect(cx).toBeCloseTo(400, 3);
      expect(cy).toBeCloseTo(300, 3);

      const parent = new THREE.Group();
      parent.position.set(2, 1, 0);
      const child = new THREE.Group();
      child.position.set(1, 0.5, 0);
      parent.add(child);
      parent.updateMatrixWorld(true);

      const [px, py] = calculateScreenPosition(child, camera, size);
      expect(px).toBeGreaterThan(400);
      expect(py).toBeLessThan(300);
    });

    it("detects whether an object is behind the camera", () => {
      const camera = makeCamera([0, 0, 10], [0, 0, 0]);

      const inFront = new THREE.Group();
      inFront.position.set(0, 0, 0);
      inFront.updateMatrixWorld(true);
      expect(isObjectBehindCamera(inFront, camera)).toBe(false);

      const behind = new THREE.Group();
      behind.position.set(0, 0, 20);
      behind.updateMatrixWorld(true);
      expect(isObjectBehindCamera(behind, camera)).toBe(true);
    });

    it("assigns higher zIndex to closer objects", () => {
      const camera = makeCamera([0, 0, 10], [0, 0, 0]);
      const nearObj = new THREE.Group();
      nearObj.position.set(0, 0, 5);
      nearObj.updateMatrixWorld(true);

      const farObj = new THREE.Group();
      farObj.position.set(0, 0, -50);
      farObj.updateMatrixWorld(true);

      const zNear = calculateObjectZIndex(nearObj, camera);
      const zFar = calculateObjectZIndex(farObj, camera);

      expect(zNear).toBeGreaterThan(zFar);
      expect(zNear).toBeLessThanOrEqual(16777271);
      expect(zFar).toBeGreaterThanOrEqual(0);
    });

    it("returns undefined zIndex for non-camera objects", () => {
      const obj = new THREE.Group();
      expect(calculateObjectZIndex(obj, new THREE.Object3D())).toBeUndefined();
    });

    it("updates DOM transform, zIndex, display, and skips sub-epsilon updates via updateHtmlOverlay", () => {
      const camera = makeCamera([0, 0, 10], [0, 0, 0]);
      const size = { width: 800, height: 600 };
      const group = new THREE.Group();
      group.position.set(0, 0, 0);
      const el = createFakeDomElement();
      const tracking = { initialized: false, visible: true, zoom: 0, position: [0, 0] };

      // First update paints transform, display, and zIndex
      expect(updateHtmlOverlay(el, group, camera, size, tracking)).toBe(true);
      expect(el.style.display).toBe("block");
      expect(el.style.transform).toBe("translate3d(400px,300px,0)");
      expect(Number(el.style.zIndex)).toBeGreaterThan(0);

      // Unchanged frame is skipped (sub-epsilon)
      expect(updateHtmlOverlay(el, group, camera, size, tracking)).toBe(false);

      // Moving behind the camera hides the tooltip
      group.position.set(0, 0, 20);
      expect(updateHtmlOverlay(el, group, camera, size, tracking)).toBe(true);
      expect(el.style.display).toBe("none");

      // Moving back in front re-shows the tooltip
      group.position.set(1, 0, 0);
      expect(updateHtmlOverlay(el, group, camera, size, tracking)).toBe(true);
      expect(el.style.display).toBe("block");
      expect(el.style.transform).not.toBe("translate3d(400px,300px,0)");

      // Camera zoom change triggers update even at same position
      camera.zoom = 1.5;
      camera.updateProjectionMatrix();
      expect(updateHtmlOverlay(el, group, camera, size, tracking)).toBe(true);
    });

    it("clamps horizontal overlay position to stay 8px inside left and right edges while staying centered away from edges", () => {
      const camera = makeCamera([0, 0, 10], [0, 0, 0]);
      const size = { width: 1280, height: 720 };
      const el = createFakeDomElement();
      el.firstElementChild = { offsetWidth: 200 }; // inset = 200 / 2 + 8 = 108

      // Near left edge (projected x < 108 -> clamped to 108)
      const leftGroup = new THREE.Group();
      leftGroup.position.set(-10, 0, 0);
      const leftTracking = { initialized: false, visible: true, zoom: 0, position: [0, 0] };
      expect(updateHtmlOverlay(el, leftGroup, camera, size, leftTracking)).toBe(true);
      expect(el.style.transform).toBe("translate3d(108px,360px,0)");

      // Near right edge (projected x > 1280 - 108 = 1172 -> clamped to 1172)
      const rightGroup = new THREE.Group();
      rightGroup.position.set(10, 0, 0);
      const rightTracking = { initialized: false, visible: true, zoom: 0, position: [0, 0] };
      expect(updateHtmlOverlay(el, rightGroup, camera, size, rightTracking)).toBe(true);
      expect(el.style.transform).toBe("translate3d(1172px,360px,0)");

      // Centered away from edges (projected x = 640 -> stays 640)
      const centerGroup = new THREE.Group();
      centerGroup.position.set(0, 0, 0);
      const centerTracking = { initialized: false, visible: true, zoom: 0, position: [0, 0] };
      expect(updateHtmlOverlay(el, centerGroup, camera, size, centerTracking)).toBe(true);
      expect(el.style.transform).toBe("translate3d(640px,360px,0)");
    });
  });

  describe("OrbitControls component", () => {
    it("registers a priority -1 frame loop and renders a primitive wrapping Three OrbitControls", () => {
      // react-dom/server warns on R3F camelCase props placed on <primitive>
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const html = renderToStaticMarkup(
          <OrbitControls minDistance={5} maxDistance={40} dampingFactor={0.07} />
        );
        expect(html).toContain("<primitive");
        expect(r3fState.frameCallbacks.length).toBe(1);
        expect(r3fState.frameCallbacks[0].priority).toBe(-1);
        // Frame callback runs safely when invoked
        expect(() => r3fState.frameCallbacks[0].cb()).not.toThrow();
      } finally {
        errSpy.mockRestore();
      }
    });

    it("connects and disconnects Three OrbitControls cleanly on a DOM element", () => {
      const dom = createFakeDomElement();
      const ctrl = new ThreeOrbitControls(r3fState.camera);
      ctrl.connect(dom);
      expect(dom.style.touchAction).toBe("none");
      expect(dom._listeners.get("pointerdown")?.size).toBe(1);
      expect(dom._listeners.get("wheel")?.size).toBe(1);

      ctrl.dispose();
      expect(dom.style.touchAction).toBe("auto");
      expect(dom._listeners.get("pointerdown")?.size).toBe(0);
      expect(dom._listeners.get("wheel")?.size).toBe(0);
    });
  });

  describe("Stars component", () => {
    it("renders a points primitive and advances shader time uniform on frame ticks", () => {
      let createdMaterial = null;
      const origSetValues = THREE.ShaderMaterial.prototype.setValues;
      const spy = vi
        .spyOn(THREE.ShaderMaterial.prototype, "setValues")
        .mockImplementation(function (values) {
          if (this instanceof StarfieldMaterial) {
            createdMaterial = this;
          }
          return origSetValues.call(this, values);
        });
      try {
        const html = renderToStaticMarkup(
          <Stars radius={420} depth={50} count={100} factor={3} saturation={1} speed={0.5} />
        );
        expect(html).toContain("<points");
        expect(createdMaterial).toBeInstanceOf(StarfieldMaterial);
        expect(createdMaterial.uniforms.time.value).toBe(0);
        expect(r3fState.frameCallbacks.length).toBe(1);

        r3fState.frameCallbacks[0].cb({ clock: { elapsedTime: 10 } });
        expect(createdMaterial.uniforms.time.value).toBeCloseTo(5, 5);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe("Html component", () => {
    it("reuses measured width across frames and renders the nested root only for content changes", async () => {
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      let resize;
      const disconnect = vi.fn();
      vi.stubGlobal("ResizeObserver", class {
        constructor(callback) {
          resize = callback;
        }
        observe() {}
        disconnect = disconnect;
      });
      const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
      const anchor = new THREE.Group();
      anchor.position.x = -20;
      const createElement = document.createElement.bind(document);
      vi.spyOn(document, "createElement").mockImplementation((tag, options) => {
        const element = createElement(tag, options);
        if (tag === "group") {
          element.matrixWorld = anchor.matrixWorld;
          element.updateWorldMatrix = anchor.updateWorldMatrix.bind(anchor);
        }
        return element;
      });
      const host = document.body.appendChild(document.createElement("div"));
      const target = host.appendChild(document.createElement("div"));
      r3fState.events.connected = target;
      const root = createTestRoot(host.appendChild(document.createElement("div")));
      const style = { pointerEvents: "none" };
      const render = (children, labelStyle = style) => act(async () => {
        root.render(<Html position={[0, 0, 0]} style={labelStyle}>{children}</Html>);
      });
      try {
        await render("Star");
        const nested = mockRoots[0];
        expect(nested.render).toHaveBeenCalledTimes(1);
        expect(width).not.toHaveBeenCalled();

        resize();
        expect(width).toHaveBeenCalledTimes(1);
        for (let i = 0; i < 3; i++) r3fState.frameCallbacks.at(-1).cb();
        expect(target.firstElementChild.style.transform).toMatch(/^translate3d\(68px,/);
        expect(width).toHaveBeenCalledTimes(1);

        await render("Star");
        expect(nested.render).toHaveBeenCalledTimes(1);
        await render("Planet");
        expect(nested.render).toHaveBeenCalledTimes(2);
        await render("Planet", { ...style, fontSize: "20px" });
        expect(nested.render).toHaveBeenCalledTimes(3);

        width.mockReturnValue(200);
        resize();
        r3fState.frameCallbacks.at(-1).cb();
        expect(target.firstElementChild.style.transform).toMatch(/^translate3d\(108px,/);
        expect(width).toHaveBeenCalledTimes(2);
      } finally {
        await act(async () => root.unmount());
        host.remove();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      }
      expect(disconnect).toHaveBeenCalledTimes(1);
    });

    it("renders an R3F anchor group and registers a projection frame loop", () => {
      const origDoc = globalThis.document;
      globalThis.document = {
        createElement: () => createFakeDomElement(),
      };
      try {
        const html = renderToStaticMarkup(
          <Html position={[0, 2.35, 0]} center style={{ pointerEvents: "none" }}>
            <div>Tooltip</div>
          </Html>
        );
        expect(html).toContain("<group");
        expect(r3fState.frameCallbacks.length).toBe(1);
      } finally {
        globalThis.document = origDoc;
      }
    });
  });

  describe("QuantumFieldShell", () => {
    it("renders a sphere sized by radius and segments with the requested scale", () => {
      const html = renderToStaticMarkup(
        <QuantumFieldShell
          radius={9.4}
          scale={[0.78, 1.15, 0.78]}
          colorA="#4df4ff"
          colorB="#ff61d8"
          pulseAmp={0.45}
          opacity={0.16}
        />
      );

      expect(html).toContain("<mesh");
      expect(html).toContain("9.4,48,48");
      expect(html).toContain("0.78,1.15,0.78");
    });

    it("honors an explicit segment count", () => {
      const html = renderToStaticMarkup(
        <QuantumFieldShell radius={1.65} segments={40} colorA="#ff61d8" colorB="#4df4ff" pulseAmp={0.18} opacity={0.34} />
      );
      expect(html).toContain("1.65,40,40");
    });

    it("drives its time uniform through motionTime(clock) so reduced motion can freeze it", () => {
      r3fState.frameCallbacks = [];
      renderToStaticMarkup(
        <QuantumFieldShell radius={2} colorA="#ffffff" colorB="#000000" pulseAmp={0.1} opacity={0.5} />
      );

      const shellFrame = r3fState.frameCallbacks.at(-1);
      expect(shellFrame).toBeDefined();
      const clock = { getElapsedTime: () => 3.5 };
      shellFrame.cb({ clock });

      expect(motionTime).toHaveBeenCalledWith(clock);
    });
  });
});
