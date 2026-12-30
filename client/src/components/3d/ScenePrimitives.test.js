// @vitest-environment happy-dom
import React, { createRef } from "react";
import * as THREE from "three";
import { vi } from "vitest";
import { createStage, stubLayout } from "../../utils/threeTestUtils";

const mockRoots = [];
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
import { Group } from "./ThreeElements";

function makeCamera(pos = [0, 0, 10], lookAt = [0, 0, 0]) {
  const cam = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.lookAt(lookAt[0], lookAt[1], lookAt[2]);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

describe("ScenePrimitives parity tests", () => {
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
      const el = { style: {} };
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
      const el = { style: {}, firstElementChild: { offsetWidth: 200 } }; // inset = 200 / 2 + 8 = 108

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

  describe("components", () => {
    let stage;
    let resize;

    beforeEach(() => {
      mockRoots.length = 0;
      resize = stubLayout({ width: 800, height: 600 });
      stage = createStage();
    });

    afterEach(() => {
      stage.unmount();
      vi.restoreAllMocks();
    });

    const only = () => {
      expect(stage.state.scene.children).toHaveLength(1);
      return stage.state.scene.children[0];
    };

    describe("OrbitControls", () => {
      it("exposes three's controls with its props applied and updates them each frame", () => {
        const ref = createRef();
        stage.render(<OrbitControls ref={ref} minDistance={5} maxDistance={40} target={[1, 2, 3]} />);
        const controls = ref.current;
        expect(controls).toBeInstanceOf(ThreeOrbitControls);
        expect(controls).toMatchObject({ minDistance: 5, maxDistance: 40, enableDamping: true });
        expect(controls.target.toArray()).toEqual([1, 2, 3]);

        // The camera is farther out than this maxDistance, so the next update pulls it in.
        stage.render(<OrbitControls ref={ref} minDistance={5} maxDistance={6} target={[1, 2, 3]} />);
        expect(ref.current).toBe(controls);
        stage.frame();
        expect(stage.state.camera.position.distanceTo(controls.target)).toBeCloseTo(6, 5);
      });

      it("keeps the visitor's pan when a re-render repeats the same target", () => {
        const ref = createRef();
        stage.render(<OrbitControls ref={ref} target={[0, 0, 0]} />);
        ref.current.target.set(4, 0, 0);
        stage.render(<OrbitControls ref={ref} target={[0, 0, 0]} />);
        expect(ref.current.target.toArray()).toEqual([4, 0, 0]);
      });

      it("listens on the canvas container, reports the start of a gesture, and lets go on unmount", () => {
        const onStart = vi.fn();
        stage.render(<OrbitControls onStart={onStart} />);
        const container = stage.state.events.connected;
        const { style } = container;
        expect(style.touchAction).toBe("none");
        const wheel = () => container.dispatchEvent(new WheelEvent("wheel", { deltaY: 10, cancelable: true }));
        wheel();
        expect(onStart).toHaveBeenCalledTimes(1);

        stage.render(null);
        expect(style.touchAction).toBe("auto");
        wheel();
        expect(onStart).toHaveBeenCalledTimes(1);
      });
    });

    describe("Stars", () => {
      it("draws one point per star and advances its shader clock, then frees both resources", () => {
        stage.render(<Stars radius={420} depth={50} count={100} factor={3} saturation={1} speed={0.5} />);
        const { geometry, material, isPoints } = only();
        expect(isPoints).toBe(true);
        expect(geometry.attributes.position.count).toBe(100);
        expect(material).toBeInstanceOf(StarfieldMaterial);
        expect(material.uniforms.time.value).toBe(0);

        stage.frame(10);
        expect(material.uniforms.time.value).toBeCloseTo(5, 5);

        const freed = [vi.spyOn(geometry, "dispose"), vi.spyOn(material, "dispose")];
        stage.render(null);
        for (const dispose of freed) expect(dispose).toHaveBeenCalledTimes(1);
      });
    });

    describe("Html", () => {
      const overlay = () => stage.state.events.connected.lastElementChild;

      it("starts at its anchor's screen position, follows it, and leaves with it", () => {
        const parent = createRef();
        stage.render(
          <Group ref={parent} position={[2, 0, 0]}>
            <Html position={[0, 1, 0]} center>
              Tooltip
            </Html>
          </Group>
        );
        // Placed before the first frame, using the ancestor's transform.
        const [x, y] = calculateScreenPosition(parent.current.children[0], stage.state.camera, stage.state.size);
        expect(x).toBeGreaterThan(400);
        expect(y).toBeLessThan(300);
        expect(overlay().style.transform).toBe(`translate3d(${x}px,${y}px,0)`);
        expect(overlay().style.display).toBe("block");
        expect(overlay().textContent).toBe("Tooltip");

        parent.current.position.set(0, -1, 0);
        stage.frame();
        expect(overlay().style.transform).toBe("translate3d(400px,300px,0)");

        parent.current.position.z = 20;
        stage.frame();
        expect(overlay().style.display).toBe("none");

        stage.render(null);
        expect(overlay().tagName).toBe("CANVAS");
      });

      it("reuses measured width across frames and renders the nested root only for content changes", () => {
        const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
        const style = { pointerEvents: "none" };
        const render = (children, labelStyle = style) =>
          stage.render(<Html position={[-20, 0, 0]} style={labelStyle}>{children}</Html>);
        const remeasure = () => resize(800, 600);

        render("Star");
        const nested = mockRoots.at(-1);
        expect(nested.render).toHaveBeenCalledTimes(1);

        remeasure();
        width.mockClear();
        for (let i = 0; i < 3; i++) stage.frame();
        expect(overlay().style.transform).toMatch(/^translate3d\(68px,/);
        expect(width).not.toHaveBeenCalled();

        render("Star");
        expect(nested.render).toHaveBeenCalledTimes(1);
        render("Planet");
        expect(nested.render).toHaveBeenCalledTimes(2);
        render("Planet", { ...style, fontSize: "20px" });
        expect(nested.render).toHaveBeenCalledTimes(3);

        width.mockReturnValue(200);
        remeasure();
        stage.frame();
        expect(overlay().style.transform).toMatch(/^translate3d\(108px,/);
      });
    });

    describe("QuantumFieldShell", () => {
      const colors = { colorA: "#4df4ff", colorB: "#ff61d8", pulseAmp: 0.45, opacity: 0.16 };

      it("renders a sphere sized by radius and segments with the requested scale", () => {
        stage.render(<QuantumFieldShell {...colors} radius={9.4} scale={[0.78, 1.15, 0.78]} />);
        const { geometry, scale } = only();
        expect(geometry.parameters).toMatchObject({ radius: 9.4, widthSegments: 48, heightSegments: 48 });
        expect(scale.toArray()).toEqual([0.78, 1.15, 0.78]);
      });

      it("honors an explicit segment count", () => {
        stage.render(<QuantumFieldShell {...colors} radius={1.65} segments={40} />);
        expect(only().geometry.parameters).toMatchObject({ radius: 1.65, widthSegments: 40, heightSegments: 40 });
      });

      it("advances its time uniform, and freezes it under reduced motion", () => {
        stage.render(<QuantumFieldShell {...colors} radius={2} />);
        const { time } = only().material.uniforms;
        stage.frame(3.5);
        expect(time.value).toBe(3.5);

        vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true });
        stage.frame(4);
        expect(time.value).toBe(0);
      });
    });
  });
});
