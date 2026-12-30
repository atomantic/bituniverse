// @vitest-environment happy-dom
import { StrictMode, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CanvasErrorBoundary from "../components/CanvasErrorBoundary";
import { useFrame, useSceneEnvironment, useThree, useThreeObject } from "./threeHost";
import { Group, InstancedMesh, Mesh, Primitive } from "../components/3d/ThreeElements";
import { createStage, fakeRenderer, firePointer, stubLayout } from "./threeTestUtils";

const webgl = vi.hoisted(() => ({ created: [], create: null }));
vi.mock("three", async (original) => ({
  ...(await original()),
  WebGLRenderer: function (options) {
    const renderer = webgl.create(options);
    webgl.created.push({ options, renderer });
    return renderer;
  },
}));

const CENTER = [640, 400];
let resize;
let stage;

beforeEach(() => {
  webgl.created = [];
  webgl.create = ({ canvas }) => fakeRenderer(canvas);
  resize = stubLayout();
});

afterEach(() => {
  stage?.unmount();
  stage = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(children, canvasProps, wrap) {
  stage = createStage(canvasProps);
  stage.render(children, wrap);
  return stage;
}

describe("renderer and camera", () => {
  it("creates a WebGL renderer from options, with the color pipeline the scenes are tuned for", () => {
    const { state } = mount(null, { gl: { antialias: false, logarithmicDepthBuffer: true } });
    expect(webgl.created).toHaveLength(1);
    const [{ options, renderer }] = webgl.created;
    expect(options).toMatchObject({
      antialias: false,
      logarithmicDepthBuffer: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    expect(options.canvas).toBe(document.querySelector("canvas"));
    expect(state.gl).toBe(renderer);
    expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(renderer.outputColorSpace).toBe(THREE.SRGBColorSpace);
    expect(THREE.ColorManagement.enabled).toBe(true);
  });

  it("uses a renderer factory in place of WebGLRenderer", () => {
    const factory = vi.fn(fakeRenderer);
    const { state } = mount(null, { gl: factory });
    expect(factory).toHaveBeenCalledExactlyOnceWith(document.querySelector("canvas"));
    expect(state.gl).toBe(factory.mock.results[0].value);
    expect(webgl.created).toHaveLength(0);
  });

  it.each([
    [0.5, 1],
    [1.25, 1.25],
    [3, 1.6],
    [undefined, 1],
  ])("clamps a device pixel ratio of %s to %s", (devicePixelRatio, expected) => {
    vi.stubGlobal("devicePixelRatio", devicePixelRatio);
    const { state } = mount(null, { dpr: [1, 1.6] });
    expect(state.viewport.dpr).toBe(expected);
    expect(state.gl.setPixelRatio).toHaveBeenLastCalledWith(expected);
  });

  it("configures the camera and aims it at the origin", () => {
    const { camera, raycaster } = mount(null, {
      camera: { position: [0, 30, 40], up: [0, 1, 0], fov: 48, near: 0.05, far: 900 },
    }).state;
    expect(camera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect([camera.fov, camera.near, camera.far]).toEqual([48, 0.05, 900]);
    expect(camera.aspect).toBe(1280 / 800);
    const toOrigin = camera.position.clone().negate().normalize();
    expect(camera.getWorldDirection(new THREE.Vector3()).distanceTo(toOrigin)).toBeCloseTo(0, 6);
    expect(raycaster.camera).toBe(camera);
  });

  it("applies style to the container that also receives pointer events", () => {
    const { state } = mount(null, { style: { position: "absolute", pointerEvents: "none" } });
    const container = state.events.connected;
    expect(container.contains(state.gl.domElement)).toBe(true);
    expect(container.style.position).toBe("absolute");
    expect(container.style.pointerEvents).toBe("none");
    expect(container.style.overflow).toBe("hidden");
  });

  it("stops the loop and frees the renderer and canvas on unmount", () => {
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 77));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const { state } = mount(null, { frameloop: "always" });
    const container = state.events.connected;
    stage.unmount();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(77);
    expect(state.gl.dispose).toHaveBeenCalledTimes(1);
    expect(state.gl.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("keeps exactly one live renderer, canvas and scene child under StrictMode", () => {
    const renderers = [];
    const gl = (canvas) => {
      renderers.push(fakeRenderer(canvas));
      return renderers.at(-1);
    };
    const frame = vi.fn();
    function Spinner() {
      useFrame(frame);
      return <Mesh name="only" />;
    }
    mount(<Spinner />, { gl }, (canvas) => <StrictMode>{canvas}</StrictMode>);
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    expect(renderers.filter((r) => r.dispose.mock.calls.length === 0)).toEqual([stage.state.gl]);
    expect(stage.state.scene.children.map((child) => child.name)).toEqual(["only"]);
    stage.frame();
    expect(frame).toHaveBeenCalledTimes(1);

    stage.unmount();
    for (const renderer of renderers) expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  it("lets an error boundary handle a renderer that cannot start", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // React's dev build rethrows effect errors inside a DOM event. Have happy-dom report them like a
    // browser does, minus the copy it prints.
    vi.spyOn(process.stderr, "write").mockReturnValue(true);
    window.happyDOM.settings.disableErrorCapturing = false;
    webgl.create = () => {
      throw new Error("Error creating WebGL context.");
    };
    mount(null, { gl: {} }, (canvas) => <CanvasErrorBoundary>{canvas}</CanvasErrorBoundary>);
    window.happyDOM.settings.disableErrorCapturing = true;
    expect(document.querySelector('.webgl-error[role="alert"]')).not.toBeNull();
    expect(document.querySelector("canvas")).toBeNull();
  });
});

describe("resizing", () => {
  it("updates the camera, the renderer and useThree consumers", () => {
    const seen = [];
    function SizeReader() {
      seen.push(useThree((state) => state.size));
      return null;
    }
    const { gl, camera } = mount(<SizeReader />).state;
    expect(seen.at(-1)).toEqual({ width: 1280, height: 800 });

    resize(600, 900);
    expect(seen.at(-1)).toEqual({ width: 600, height: 900 });
    expect(camera.aspect).toBe(600 / 900);
    expect(camera.projectionMatrix.elements[0] / camera.projectionMatrix.elements[5]).toBeCloseTo(900 / 600, 6);
    expect(gl.setSize).toHaveBeenLastCalledWith(600, 900);
  });

  it("ignores repeated and collapsed sizes", () => {
    const renders = vi.fn();
    function SizeReader() {
      renders(useThree((state) => state.size));
      return null;
    }
    const { gl, camera } = mount(<SizeReader />).state;
    const calls = gl.setSize.mock.calls.length;
    const before = renders.mock.calls.length;
    resize(1280, 800);
    resize(0, 800);
    resize(1280, 0);
    expect(renders).toHaveBeenCalledTimes(before);
    expect(gl.setSize).toHaveBeenCalledTimes(calls);
    expect(camera.aspect).toBe(1280 / 800);
  });

  it("waits for a visible size before it starts the scene", () => {
    resize(0, 0);
    const gl = vi.fn(fakeRenderer);
    const child = vi.fn(() => null);
    const Child = () => child();
    mount(<Child />, { gl });
    expect(gl).not.toHaveBeenCalled();
    expect(child).not.toHaveBeenCalled();

    resize(320, 200);
    expect(gl).toHaveBeenCalledTimes(1);
    expect(child).toHaveBeenCalled();
    expect(stage.state.size).toEqual({ width: 320, height: 200 });
    expect(stage.state.camera.aspect).toBe(1.6);
  });

  it("follows a pixel ratio change without reporting a new size", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    mount(null);
    const { size } = stage.state;
    vi.stubGlobal("devicePixelRatio", 2);
    stage.render(null);
    expect(stage.state.viewport.dpr).toBe(2);
    expect(stage.state.gl.setPixelRatio).toHaveBeenLastCalledWith(2);
    expect(stage.state.size).toBe(size);
  });
});

describe("frame loop", () => {
  function Step({ name, priority, log }) {
    useFrame(() => log.push(name), priority);
    return null;
  }

  it("runs callbacks by priority, then in mount order, before the default render", () => {
    const log = [];
    mount(
      <>
        <Step name="animate" log={log} />
        <Step name="hover" log={log} />
        <Step name="controls" priority={-1} log={log} />
      </>
    );
    stage.state.gl.render.mockImplementation(() => log.push("render"));
    stage.frame();
    expect(log).toEqual(["controls", "animate", "hover", "render"]);
    expect(stage.state.gl.render).toHaveBeenCalledWith(stage.state.scene, stage.state.camera);
  });

  it("leaves rendering to a positive-priority callback for as long as it is mounted", () => {
    const log = [];
    mount(<Step name="bloom" priority={1} log={log} />);
    stage.frame();
    expect(log).toEqual(["bloom"]);
    expect(stage.state.gl.render).not.toHaveBeenCalled();

    stage.render(null);
    stage.frame();
    expect(log).toEqual(["bloom"]);
    expect(stage.state.gl.render).toHaveBeenCalledTimes(1);
  });

  it("derives delta and clock time from advance(timestamp) when frames are stepped by hand", () => {
    const steps = [];
    function Reader() {
      useFrame(({ clock }, delta) => steps.push([delta, clock.elapsedTime, clock.getElapsedTime()]));
      return null;
    }
    mount(<Reader />);
    stage.frame(2);
    stage.frame(2.5);
    stage.frame(4);
    expect(steps).toEqual([
      [2, 2, 2],
      [0.5, 2.5, 2.5],
      [1.5, 4, 4],
    ]);
  });

  it("calls the latest callback and keeps its place in the order", () => {
    const log = [];
    const tree = (name) => (
      <>
        <Step name={name} log={log} />
        <Step name="last" log={log} />
      </>
    );
    mount(tree("old"));
    stage.render(tree("new"));
    stage.frame();
    expect(log).toEqual(["new", "last"]);
  });

  it("animates continuously by default, measuring delta with its own clock", () => {
    const queue = [];
    vi.stubGlobal("requestAnimationFrame", (callback) => queue.push(callback));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const deltas = [];
    function Reader() {
      useFrame((_, delta) => deltas.push(delta));
      return null;
    }
    mount(<Reader />, { frameloop: undefined });
    queue.shift()(0);
    now.mockReturnValue(1250);
    queue.shift()(0);
    expect(deltas).toEqual([0, 0.25]);
    expect(queue).toHaveLength(1);
  });

  it("keeps animating after a callback throws", () => {
    const queue = [];
    vi.stubGlobal("requestAnimationFrame", (callback) => queue.push(callback));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    function Broken() {
      useFrame(() => {
        throw new Error("one bad frame");
      });
      return null;
    }
    mount(<Broken />, { frameloop: "always" });
    expect(() => queue.shift()(0)).toThrow("one bad frame");
    expect(queue).toHaveLength(1);
  });
});

describe("pointer events", () => {
  const box = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.MeshBasicMaterial();
  const stop = (log, name) => (event) => {
    event.stopPropagation();
    log.push(name);
  };
  const press = (x, y, releaseX = x, releaseY = y) => {
    stage.fire("pointerdown", x, y);
    stage.fire("click", releaseX, releaseY);
  };

  it("starts with the pointer off the canvas and tracks it from element offsets", () => {
    const { pointer } = mount(null).state;
    expect(pointer.toArray()).toEqual([9, 9]);
    stage.fire("pointermove", 960, 200);
    expect(pointer.toArray()).toEqual([0.5, 0.5]);
  });

  it.each(["pointerleave", "pointercancel"])("parks the pointer again on %s", (type) => {
    const { pointer, events } = mount(null).state;
    stage.fire("pointermove", ...CENTER);
    expect(pointer.toArray()).toEqual([0, 0]);
    events.connected.dispatchEvent(new Event(type));
    expect(pointer.toArray()).toEqual([9, 9]);
  });

  it("delivers a click with its hit, drag distance and native event", () => {
    const onClick = vi.fn();
    mount(<Mesh geometry={box} material={material} onClick={onClick} />);
    stage.frame();
    stage.fire("pointerdown", ...CENTER);
    stage.fire("click", CENTER[0] + 3, CENTER[1] + 4);
    expect(onClick).toHaveBeenCalledTimes(1);
    const [event] = onClick.mock.calls[0];
    expect(event.delta).toBe(5);
    expect(event.point.z).toBeCloseTo(1, 5);
    expect(event.object).toBe(stage.state.scene.children[0]);
    expect(event.nativeEvent.type).toBe("click");
  });

  it("reports which instance of an instanced mesh was clicked", () => {
    const onClick = vi.fn();
    const mesh = { current: null };
    mount(<InstancedMesh ref={mesh} args={[box, material, 2]} onClick={onClick} />);
    mesh.current.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-4, 0, 0));
    mesh.current.setMatrixAt(1, new THREE.Matrix4());
    stage.frame();
    press(...CENTER);
    expect(onClick.mock.calls[0][0].instanceId).toBe(1);
  });

  it("offers a click front to back until a handler stops it", () => {
    const log = [];
    const tree = (front) => (
      <>
        <Mesh geometry={box} material={material} position={[0, 0, -6]} onClick={stop(log, "back")} />
        <Mesh geometry={box} material={material} onClick={front} />
        <Mesh geometry={box} material={material} position={[0, 0, 3]} />
      </>
    );
    mount(tree(() => log.push("front")));
    stage.frame();
    press(...CENTER);
    expect(log).toEqual(["front", "back"]);

    log.length = 0;
    stage.render(tree(stop(log, "front")));
    press(...CENTER);
    expect(log).toEqual(["front"]);
  });

  it("ignores a click whose press began elsewhere", () => {
    const onClick = vi.fn();
    mount(<Mesh geometry={box} material={material} onClick={onClick} />);
    stage.frame();
    press(20, 20, ...CENTER);
    expect(onClick).not.toHaveBeenCalled();
    press(...CENTER);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stops offering clicks to an unmounted object", () => {
    const onClick = vi.fn();
    mount(<Mesh geometry={box} material={material} onClick={onClick} />);
    stage.frame();
    stage.render(null);
    press(...CENTER);
    expect(onClick).not.toHaveBeenCalled();
  });

  describe("hover", () => {
    const hoverable = (log, name, props) => (
      <Mesh
        geometry={box}
        material={material}
        onPointerOver={stop(log, `${name} over`)}
        onPointerOut={stop(log, `${name} out`)}
        {...props}
      />
    );

    it("reports entering and leaving once each", () => {
      const log = [];
      mount(hoverable(log, "a"));
      stage.frame();
      stage.fire("pointermove", ...CENTER);
      stage.fire("pointermove", CENTER[0] + 5, CENTER[1]);
      expect(log).toEqual(["a over"]);
      stage.fire("pointermove", 20, 20);
      expect(log).toEqual(["a over", "a out"]);
    });

    it("leaves the covered object before the covering one reacts, so the last cursor write wins", () => {
      const log = [];
      const front = { current: null };
      mount(
        <>
          {hoverable(log, "back", { position: [0, 0, -6] })}
          {hoverable(log, "front", { ref: front, position: [50, 0, 0] })}
        </>
      );
      stage.frame();
      stage.fire("pointermove", ...CENTER);
      expect(log).toEqual(["back over"]);

      front.current.position.x = 0;
      stage.frame();
      stage.fire("pointermove", ...CENTER);
      expect(log).toEqual(["back over", "back out", "front over"]);

      // The front object keeps hiding the one behind it on later moves.
      stage.fire("pointermove", CENTER[0] + 1, CENTER[1]);
      expect(log).toHaveLength(3);
    });

    it("re-tests the resting pointer on events.update(), for scenes that move beneath it", () => {
      const log = [];
      const mesh = { current: null };
      const { events } = mount(hoverable(log, "planet", { ref: mesh })).state;
      stage.frame();
      events.update();
      expect(log).toEqual([]);

      stage.fire("pointermove", ...CENTER);
      mesh.current.position.x = 50;
      stage.frame();
      expect(log).toEqual(["planet over"]);
      events.update();
      expect(log).toEqual(["planet over", "planet out"]);
    });

    it("hovers what a tap lands on, although a tap sends no pointermove", () => {
      const log = [];
      const { events } = mount(hoverable(log, "a")).state;
      stage.frame();
      stage.fire("pointerdown", ...CENTER);
      events.update();
      expect(log).toEqual(["a over"]);

      // Lifting the finger leaves the canvas before the browser reports the click.
      stage.fire("pointerleave", ...CENTER);
      stage.fire("click", ...CENTER);
      events.update();
      expect(log).toEqual(["a over", "a out", "a over"]);
    });

    it("finds a resting mouse again when it scrolls over a new scene", () => {
      const log = [];
      const { events, pointer } = mount(hoverable(log, "a")).state;
      stage.frame();
      stage.fire("wheel", ...CENTER);
      expect(pointer.toArray()).toEqual([0, 0]);
      events.update();
      expect(log).toEqual(["a over"]);
    });

    it("leaves everything on pointerleave and does not bring it back on update()", () => {
      const log = [];
      const { events } = mount(hoverable(log, "a")).state;
      stage.frame();
      stage.fire("pointermove", ...CENTER);
      events.connected.dispatchEvent(new Event("pointerleave"));
      events.update();
      expect(log).toEqual(["a over", "a out"]);
    });

    it("forgets an object that unmounts while hovered", () => {
      const log = [];
      mount(hoverable(log, "a"));
      stage.frame();
      stage.fire("pointermove", ...CENTER);
      stage.render(null);
      stage.fire("pointermove", 20, 20);
      expect(log).toEqual(["a over"]);
    });
  });

  it("stops listening after unmount", () => {
    const { events, pointer } = mount(null).state;
    stage.unmount();
    firePointer(events.connected, "pointermove", ...CENTER);
    expect(pointer.toArray()).toEqual([9, 9]);
  });
});

describe("scene attachment", () => {
  it("adds a created object to the nearest group and removes it when replaced or unmounted", () => {
    const [first, second] = [new THREE.Object3D(), new THREE.Object3D()];
    const group = { current: null };
    const tree = (object) => <Group ref={group}>{object && <Primitive object={object} />}</Group>;
    mount(tree(first));
    expect(group.current.parent).toBe(stage.state.scene);
    expect(group.current.children).toEqual([first]);

    stage.render(tree(second));
    expect(group.current.children).toEqual([second]);
    expect(first.parent).toBeNull();

    stage.render(tree(null));
    expect(group.current.children).toEqual([]);
    expect(second.parent).toBeNull();
  });

  it("keeps the created object until its deps change", () => {
    const create = vi.fn(() => new THREE.Object3D());
    const seen = [];
    function Seeded({ seed }) {
      seen.push(useThreeObject(create, [seed]));
      return null;
    }
    mount(<Seeded seed="a" />);
    stage.render(<Seeded seed="a" />);
    expect(create).toHaveBeenCalledTimes(1);
    stage.render(<Seeded seed="b" />);
    expect(create).toHaveBeenCalledTimes(2);
    expect(stage.state.scene.children).toEqual([seen.at(-1)]);
  });

  it("finishes the whole branch before any layout effect reads world positions", () => {
    const world = new THREE.Vector3();
    function Anchor() {
      const ref = useRef(null);
      useLayoutEffect(() => {
        ref.current.getWorldPosition(world);
      }, []);
      return <Group ref={ref} position={[0, 0, 1]} />;
    }
    mount(
      <Group position={[100, 0, 0]}>
        <Group position={[0, 10, 0]}>
          <Anchor />
        </Group>
      </Group>
    );
    expect(world.toArray()).toEqual([100, 10, 1]);
  });

  it("layers a view's background and fog over the base and restores them", () => {
    function Environment(props) {
      useSceneEnvironment(props);
      return null;
    }
    const tree = (view) => (
      <>
        <Environment background="#030619" fog={["#030619", 45000, 240000]} />
        {view}
      </>
    );
    mount(tree(null));
    const { scene } = stage.state;
    const look = () => [scene.background.getHexString(), scene.fog.color.getHexString(), scene.fog.near, scene.fog.far];
    const base = ["030619", "030619", 45000, 240000];
    expect(scene.fog).toBeInstanceOf(THREE.Fog);
    expect(look()).toEqual(base);

    stage.render(tree(<Environment key="planet" background="#02030b" fog={["#02030b", 120, 420]} />));
    expect(look()).toEqual(["02030b", "02030b", 120, 420]);
    stage.render(tree(<Environment key="planet" background="#102030" fog={["#405060", 14, 38]} />));
    expect(look()).toEqual(["102030", "405060", 14, 38]);
    stage.render(tree(<Environment key="atom" background="#040412" fog={["#040412", 28, 72]} />));
    expect(look()).toEqual(["040412", "040412", 28, 72]);
    stage.render(tree(null));
    expect(look()).toEqual(base);

    stage.render(null);
    expect([scene.background, scene.fog]).toEqual([null, null]);
  });
});
