// Runs real scenes in happy-dom: a real host, scene graph and raycasts. Only drawing and layout are faked.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { Canvas, useThree } from "./threeHost";

const CANVAS_SIZE = { width: 1280, height: 800 };
const rectOf = ({ width, height }) => ({ left: 0, top: 0, x: 0, y: 0, width, height, right: width, bottom: height });

// Like WebGLRenderer, render() brings world matrices up to date, so raycasts see what a visitor would.
export const fakeRenderer = (canvas) => ({
  domElement: canvas,
  capabilities: { maxSamples: 4, getMaxAnisotropy: () => 1 },
  getPixelRatio: () => 1,
  setPixelRatio: vi.fn(),
  setSize: vi.fn(),
  render: vi.fn((scene, camera) => {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
  }),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
});

// happy-dom does no layout, so give every element a size and report later changes by hand.
export function stubLayout(size = CANVAS_SIZE) {
  let rect = rectOf(size);
  const observers = new Set();
  HTMLElement.prototype.getBoundingClientRect = () => rect;
  Object.defineProperties(HTMLElement.prototype, {
    clientWidth: { configurable: true, get: () => rect.width },
    clientHeight: { configurable: true, get: () => rect.height },
  });
  globalThis.ResizeObserver = class {
    constructor(notify) {
      this.notify = notify;
    }
    observe() {
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  };
  return (width, height) =>
    act(() => {
      rect = rectOf({ width, height });
      for (const observer of observers) observer.notify();
    });
}

// Dispatches a mouse event whose offset is a canvas position, as in a real browser.
export function firePointer(target, type, x, y) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { offsetX: { value: x }, offsetY: { value: y }, pointerId: { value: 1 } });
  target.dispatchEvent(event);
}

// A mounted Canvas. frameloop "never" lets a test step frames itself with frame().
export function createStage(canvasProps) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  let mounted = true;
  const stage = {
    state: null,
    render(children, wrap = (element) => element) {
      act(() =>
        root.render(
          wrap(
            <Canvas
              gl={fakeRenderer}
              camera={{ position: [0, 0, 10], fov: 50, near: 0.1, far: 1000 }}
              dpr={[1, 2]}
              frameloop="never"
              {...canvasProps}
            >
              <StateProbe stage={stage} />
              {children}
            </Canvas>
          )
        )
      );
    },
    frame(timestamp = stage.state.clock.elapsedTime + 0.016) {
      act(() => stage.state.advance(timestamp));
    },
    fire: (type, x, y) => act(() => firePointer(stage.state.gl.domElement, type, x, y)),
    unmount() {
      if (!mounted) return;
      mounted = false;
      act(() => root.unmount());
      host.remove();
    },
  };
  return stage;
}

function StateProbe({ stage }) {
  stage.state = useThree();
  return null;
}
