// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AutoExplore from "./AutoExplore";

vi.mock("../utils/router", () => ({ useNavigate: () => vi.fn() }));

describe("AutoExplore keyboard shortcuts", () => {
  let root;
  let host;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(async () => {
    if (root) await act(async () => root.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lets modified A shortcuts pass through while plain A and Escape stop exploration", async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () => root.render(<AutoExplore active onClose={onClose} />));

    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const event = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true, ...modifiers });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
    }

    const plainA = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    window.dispatchEvent(plainA);
    expect(plainA.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
