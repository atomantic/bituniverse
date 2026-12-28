// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { Modal } from "./Scene";

it("ignores a drag onto the backdrop and dismisses on a direct backdrop click", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const close = vi.fn();
  const panelClick = vi.fn();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  try {
    act(() => {
      root.render(
        <Modal close={close} label="Find a location">
          <div className="shade" onClick={close}>
            <input
              defaultValue="location text"
              onClick={(event) => {
                event.stopPropagation();
                panelClick();
              }}
            />
          </div>
        </Modal>
      );
    });
    const shade = host.querySelector(".shade");
    const input = host.querySelector("input");
    const pointerDown = (target) => target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

    input.setSelectionRange(0, input.value.length);
    pointerDown(input);
    shade.click(); // The click is retargeted to the common ancestor after release.
    expect(close).not.toHaveBeenCalled();
    expect(input.value).toBe("location text");
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);

    pointerDown(input);
    input.click();
    expect(panelClick).toHaveBeenCalledOnce();

    pointerDown(shade);
    shade.click();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
