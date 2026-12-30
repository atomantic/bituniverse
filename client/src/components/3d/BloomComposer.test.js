import { vi, describe, it, expect, beforeEach } from "vitest";
import * as THREE from "three";

// Lightweight React hook harness for Node test environment (no jsdom needed)
const hookState = {
  refs: [],
  effects: [],
  refIdx: 0,
  effectIdx: 0,
};

function depsChanged(prev, next) {
  if (!prev || !next || prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

function resetHooks() {
  hookState.refs = [];
  hookState.effects = [];
  hookState.refIdx = 0;
  hookState.effectIdx = 0;
}

function flushEffects() {
  for (const entry of hookState.effects) {
    if (entry.pending) {
      if (typeof entry.cleanup === "function") {
        entry.cleanup();
      }
      entry.cleanup = entry.fn();
      entry.pending = false;
    }
  }
}

function renderComponent(Component, props) {
  hookState.refIdx = 0;
  hookState.effectIdx = 0;
  const result = Component(props);
  flushEffects();
  return result;
}

function unmountComponent() {
  for (const entry of hookState.effects) {
    if (typeof entry.cleanup === "function") {
      entry.cleanup();
      entry.cleanup = undefined;
    }
  }
}

// Simulate React 18 StrictMode's cleanup + replay of effects without re-running render
function replayStrictModeEffects() {
  unmountComponent();
  for (const entry of hookState.effects) {
    entry.cleanup = entry.fn();
  }
}

function registerEffect(fn, deps) {
  const idx = hookState.effectIdx++;
  const prev = hookState.effects[idx];
  if (!prev) {
    hookState.effects[idx] = { fn, deps, cleanup: undefined, pending: true };
  } else if (depsChanged(prev.deps, deps)) {
    prev.fn = fn;
    prev.deps = deps;
    prev.pending = true;
  }
}

vi.mock("react", () => ({
  useRef(initialValue) {
    const idx = hookState.refIdx++;
    if (!(idx in hookState.refs)) {
      hookState.refs[idx] = { current: initialValue };
    }
    return hookState.refs[idx];
  },
  useEffect: registerEffect,
  useLayoutEffect: registerEffect,
}));

const threeState = {
  gl: null,
  scene: null,
  camera: null,
  size: { width: 1280, height: 720 },
  viewport: { dpr: 2 },
};

const useFrameMock = vi.fn();

vi.mock("../../utils/threeHost", () => ({
  useThree: () => threeState,
  useFrame: (...args) => useFrameMock(...args),
}));

const composerInstances = [];
const renderPassInstances = [];
const bloomPassInstances = [];
const outputPassInstances = [];

vi.mock("three/examples/jsm/postprocessing/EffectComposer.js", () => ({
  EffectComposer: class MockEffectComposer {
    constructor(renderer, renderTarget) {
      this.renderer = renderer;
      this.renderTarget = renderTarget;
      this.passes = [];
      this.addPass = vi.fn((pass) => {
        this.passes.push(pass);
      });
      this.setPixelRatio = vi.fn();
      this.setSize = vi.fn();
      this.render = vi.fn();
      this.dispose = vi.fn(() => {
        this.renderTarget?.dispose?.();
      });
      composerInstances.push(this);
    }
  },
}));

vi.mock("three/examples/jsm/postprocessing/RenderPass.js", () => ({
  RenderPass: class MockRenderPass {
    constructor(scene, camera) {
      this.scene = scene;
      this.camera = camera;
      this.dispose = vi.fn();
      renderPassInstances.push(this);
    }
  },
}));

vi.mock("three/examples/jsm/postprocessing/UnrealBloomPass.js", () => ({
  UnrealBloomPass: class MockUnrealBloomPass {
    constructor(resolution, strength, radius, threshold) {
      this.resolution = resolution;
      this.strength = strength;
      this.radius = radius;
      this.threshold = threshold;
      this.dispose = vi.fn();
      bloomPassInstances.push(this);
    }
  },
}));

vi.mock("three/examples/jsm/postprocessing/OutputPass.js", () => ({
  OutputPass: class MockOutputPass {
    constructor() {
      this.dispose = vi.fn();
      outputPassInstances.push(this);
    }
  },
}));

import BloomComposer from "./BloomComposer";

describe("BloomComposer", () => {
  beforeEach(() => {
    resetHooks();
    useFrameMock.mockReset();
    composerInstances.length = 0;
    renderPassInstances.length = 0;
    bloomPassInstances.length = 0;
    outputPassInstances.length = 0;

    threeState.gl = {
      capabilities: { maxSamples: 8 },
    };
    threeState.scene = { id: "scene-1" };
    threeState.camera = { id: "camera-1" };
    threeState.size = { width: 1280, height: 720 };
    threeState.viewport = { dpr: 2 };
  });

  it("sets up RenderPass, UnrealBloomPass, OutputPass, and multisampled HalfFloat render target", () => {
    const out = renderComponent(BloomComposer, {
      strength: 1.0,
      radius: 0.8,
      threshold: 0.3,
    });

    expect(out).toBeNull();
    expect(composerInstances).toHaveLength(1);
    expect(renderPassInstances).toHaveLength(1);
    expect(bloomPassInstances).toHaveLength(1);
    expect(outputPassInstances).toHaveLength(1);

    const composer = composerInstances[0];
    const renderPass = renderPassInstances[0];
    const bloomPass = bloomPassInstances[0];
    const outputPass = outputPassInstances[0];

    expect(composer.renderer).toBe(threeState.gl);
    expect(composer.renderTarget).toBeInstanceOf(THREE.WebGLRenderTarget);
    expect(composer.renderTarget.texture.type).toBe(THREE.HalfFloatType);
    expect(composer.renderTarget.samples).toBe(4);
    expect(outputPass.needsSwap).toBe(false);
    expect(renderPass.scene).toBe(threeState.scene);
    expect(renderPass.camera).toBe(threeState.camera);
    expect(composer.passes).toEqual([renderPass, bloomPass, outputPass]);
  });

  it("clamps multisampling to maxSamples", () => {
    threeState.gl.capabilities = { maxSamples: 2 };
    renderComponent(BloomComposer, {});
    expect(composerInstances[0].renderTarget.samples).toBe(2);
    unmountComponent();
  });

  it("syncs pixel ratio, size, and bloom uniforms on mount and updates without recreating composer", () => {
    renderComponent(BloomComposer, {
      strength: 1.0,
      radius: 0.8,
      threshold: 0.3,
    });

    const composer = composerInstances[0];
    const bloomPass = bloomPassInstances[0];

    expect(composer.setPixelRatio).toHaveBeenCalledWith(2);
    expect(composer.setSize).toHaveBeenCalledWith(1280, 720);
    expect(bloomPass.strength).toBe(1.0);
    expect(bloomPass.radius).toBe(0.8);
    expect(bloomPass.threshold).toBe(0.3);

    // Resize viewport and change bloom props (e.g. switching views)
    threeState.size = { width: 1920, height: 1080 };
    threeState.viewport = { dpr: 1 };
    renderComponent(BloomComposer, {
      strength: 0.45,
      radius: 0.65,
      threshold: 0.72,
    });

    expect(composerInstances).toHaveLength(1);
    expect(composer.setPixelRatio).toHaveBeenLastCalledWith(1);
    expect(composer.setSize).toHaveBeenLastCalledWith(1920, 1080);
    expect(bloomPass.strength).toBe(0.45);
    expect(bloomPass.radius).toBe(0.65);
    expect(bloomPass.threshold).toBe(0.72);
  });

  it("skips zero-size resizes", () => {
    threeState.size = { width: 0, height: 720 };

    renderComponent(BloomComposer, {});

    const composer = composerInstances[0];
    expect(composer.setPixelRatio).toHaveBeenCalledWith(2);
    expect(composer.setSize).not.toHaveBeenCalled();
  });

  it("registers useFrame at priority 1 and invokes the live composer across StrictMode replay", () => {
    renderComponent(BloomComposer, { strength: 1.2, radius: 0.7, threshold: 0.4 });

    expect(useFrameMock).toHaveBeenCalledTimes(1);
    const [callback, priority] = useFrameMock.mock.calls[0];
    expect(priority).toBe(1);

    const firstComposer = composerInstances[0];
    replayStrictModeEffects();

    expect(firstComposer.dispose).toHaveBeenCalledTimes(1);
    expect(composerInstances).toHaveLength(2);

    const liveComposer = composerInstances[1];
    callback();
    expect(firstComposer.render).not.toHaveBeenCalled();
    expect(liveComposer.render).toHaveBeenCalledTimes(1);
  });

  it("skips rendering while the WebGL context is lost and resumes after restoration", () => {
    const context = { isContextLost: vi.fn().mockReturnValue(false) };
    threeState.gl.getContext = () => context;
    renderComponent(BloomComposer, {});

    const [frame] = useFrameMock.mock.calls[0];
    const { render } = composerInstances[0];
    frame();
    expect(render).toHaveBeenCalledTimes(1);

    context.isContextLost.mockReturnValue(true);
    frame();
    expect(render).toHaveBeenCalledTimes(1);

    context.isContextLost.mockReturnValue(false);
    frame();
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("disposes all passes and the composer on unmount and stops rendering", () => {
    renderComponent(BloomComposer, {});

    const [callback] = useFrameMock.mock.calls[0];
    const composer = composerInstances[0];
    const renderPass = renderPassInstances[0];
    const bloomPass = bloomPassInstances[0];
    const outputPass = outputPassInstances[0];

    unmountComponent();

    expect(renderPass.dispose).toHaveBeenCalledTimes(1);
    expect(bloomPass.dispose).toHaveBeenCalledTimes(1);
    expect(outputPass.dispose).toHaveBeenCalledTimes(1);
    expect(composer.dispose).toHaveBeenCalledTimes(1);

    callback();
    expect(composer.render).not.toHaveBeenCalled();
  });
});
