// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { Modal } from "./Scene";

it("moves initial focus from an overflowing panel to its first enabled control", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const showModal = HTMLDialogElement.prototype.showModal;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const showModalSpy = vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function () {
    showModal.call(this);
    // Happy DOM does not run Chromium's scroll-container focus algorithm.
    this.querySelector(".panel").focus();
  });

  try {
    act(() => {
      root.render(
        <Modal close={() => {}} label="Controls">
          <section className="panel" style={{ maxHeight: "2rem", overflow: "auto" }} tabIndex={0}>
            <button disabled>Unavailable</button>
            <button>Close</button>
            <input aria-label="Setting" />
          </section>
        </Modal>
      );
    });

    expect(document.activeElement).toBe(host.querySelector("button:not(:disabled)"));
  } finally {
    act(() => root.unmount());
    host.remove();
    showModalSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("ignores drags across the panel edge and dismisses on a direct backdrop click", () => {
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
    const pointer = (type, target) => target.dispatchEvent(new PointerEvent(type, { bubbles: true }));

    input.setSelectionRange(0, input.value.length);
    pointer("pointerdown", input);
    pointer("pointerup", shade);
    shade.click(); // The click is retargeted to the common ancestor after release.
    expect(close).not.toHaveBeenCalled();
    expect(input.value).toBe("location text");
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);

    pointer("pointerdown", shade);
    pointer("pointerup", input);
    shade.click();
    expect(close).not.toHaveBeenCalled();

    pointer("pointerdown", input);
    pointer("pointerup", input);
    input.click();
    expect(panelClick).toHaveBeenCalledOnce();

    pointer("pointerdown", shade);
    pointer("pointerup", shade);
    shade.click();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
