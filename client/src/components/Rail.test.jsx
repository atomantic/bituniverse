// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rail } from "./Explorer";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setLayoutMetrics(bar, clientWidth, buttonWidth = 74) {
  Object.defineProperty(bar, "clientWidth", { configurable: true, value: clientWidth });
  Array.from(bar.children).forEach((child, i) => {
    Object.defineProperty(child, "offsetLeft", { configurable: true, value: i * buttonWidth });
    Object.defineProperty(child, "offsetWidth", { configurable: true, value: buttonWidth });
  });
}

describe("Rail", () => {
  let container;
  let root;
  let reducedMotion;
  const origMatchMedia = window.matchMedia;

  beforeEach(() => {
    reducedMotion = false;
    window.matchMedia = vi.fn(() => ({ matches: reducedMotion }));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    window.matchMedia = origMatchMedia;
  });

  it("re-centers the active level immediately on window resize", () => {
    const atomIndex = 9;
    act(() => {
      root.render(<Rail index={atomIndex} move={() => {}} />);
    });

    const bar = container.querySelector(".track");
    const scrollToSpy = vi.spyOn(bar, "scrollTo").mockImplementation(({ left }) => {
      bar.scrollLeft = left;
    });

    // Simulate landscape phone (844px) -> portrait phone (390px)
    setLayoutMetrics(bar, 844);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(bar.scrollLeft).toBe(atomIndex * 74 + (74 - 844) / 2);

    setLayoutMetrics(bar, 390);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(bar.scrollLeft).toBe(atomIndex * 74 + (74 - 390) / 2);
    // Resize should update scrollLeft directly without animated scrollTo
    expect(scrollToSpy).not.toHaveBeenCalled();

    // Simulate narrowing a desktop window from 1280px to 700px
    setLayoutMetrics(bar, 1280);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    setLayoutMetrics(bar, 700);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(bar.scrollLeft).toBe(atomIndex * 74 + (74 - 700) / 2);
  });

  it("scrolls smoothly when level changes, or instantly with reduced motion", () => {
    act(() => {
      root.render(<Rail index={0} move={() => {}} />);
    });

    const bar = container.querySelector(".track");
    setLayoutMetrics(bar, 390);
    const scrollToSpy = vi.spyOn(bar, "scrollTo").mockImplementation(() => {});

    act(() => {
      root.render(<Rail index={9} move={() => {}} />);
    });
    expect(scrollToSpy).toHaveBeenCalledWith({
      left: 9 * 74 + (74 - 390) / 2,
      behavior: "smooth",
    });

    reducedMotion = true;
    scrollToSpy.mockClear();
    act(() => {
      root.render(<Rail index={10} move={() => {}} />);
    });
    expect(scrollToSpy).toHaveBeenCalledWith({
      left: 10 * 74 + (74 - 390) / 2,
      behavior: "instant",
    });
  });

  it("moves focus with the arrow keys, Home and End, consuming boundary presses", () => {
    const move = vi.fn();
    act(() => {
      root.render(<Rail index={0} move={move} />);
    });
    const buttons = container.querySelectorAll(".track button");
    const last = buttons.length - 1;
    act(() => buttons[0].focus());

    for (const [key, target] of [
      ["ArrowLeft", 0],
      ["ArrowRight", 1],
      ["ArrowRight", 2],
      ["ArrowLeft", 1],
      ["End", last],
      ["ArrowRight", last],
      ["Home", 0],
    ]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      act(() => {
        document.activeElement.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(buttons[target]);
      expect(buttons[target].tabIndex).toBe(0);
    }
    expect(move).not.toHaveBeenCalled();

    act(() => buttons[3].click());
    expect(move).toHaveBeenCalledWith(3);
  });

  it("removes the resize listener on unmount", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    act(() => {
      root.render(<Rail index={4} move={() => {}} />);
    });
    const resizeCalls = addSpy.mock.calls.filter(([type]) => type === "resize");
    expect(resizeCalls).toHaveLength(1);
    const handler = resizeCalls[0][1];

    act(() => {
      root.unmount();
    });
    expect(removeSpy).toHaveBeenCalledWith("resize", handler);
  });
});
