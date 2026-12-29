// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { Modal } from "./Scene";
import KeyLookup from "./components/KeyLookup";
import NavigationHistory from "./components/NavigationHistory";
import BruteForceCalculator from "./components/BruteForceCalculator";
import ScaleComparison from "./components/ScaleComparison";
import { StaticRouter } from "./utils/router";

let host;
let root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("moves initial focus from an overflowing panel to the shared dismiss button", () => {
  const showModal = HTMLDialogElement.prototype.showModal;
  vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function () {
    showModal.call(this);
    // Happy DOM does not run Chromium's scroll-container focus algorithm.
    const panel = this.querySelector(".panel");
    Object.assign(panel.style, { maxHeight: "2rem", overflow: "auto" });
    panel.tabIndex = 0;
    panel.focus();
  });

  const close = vi.fn();
  const submit = vi.fn();
  act(() => {
    root.render(
      <Modal
        as="form"
        onSubmit={submit}
        onClose={close}
        closeLabel="Close Controls"
        label="Controls"
        titleId="controls-title"
      >
        <h2 id="controls-title">Controls</h2>
        <input aria-label="Setting" />
      </Modal>
    );
  });

  const panel = host.querySelector("form.panel");
  const [dismiss] = panel.querySelectorAll(".circle.dismiss");
  expect(panel.querySelectorAll(".circle.dismiss")).toHaveLength(1);
  expect(panel.getAttribute("aria-labelledby")).toBe(panel.querySelector("h2").id);
  expect(dismiss.getAttribute("aria-label")).toBe("Close Controls");
  expect(document.activeElement).toBe(dismiss);
  dismiss.click();
  expect(close).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
});

it("ignores drags across the panel edge and dismisses on a direct backdrop click", () => {
  const close = vi.fn();
  const panelClick = vi.fn();
  act(() => {
    root.render(
      <Modal onClose={close} label="Find a location" titleId="lookup-title">
        <h2 id="lookup-title">Find a location</h2>
        <input defaultValue="location text" onClick={panelClick} />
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
});

it.each([
  ["KeyLookup", <KeyLookup />],
  ["NavigationHistory", <NavigationHistory history={[]} />],
  ["BruteForceCalculator", <BruteForceCalculator />],
  ["ScaleComparison", <ScaleComparison view="galaxy" />],
])("%s calls onClose once when Escape triggers native dialog cancellation", (_, overlay) => {
  const onClose = vi.fn();
  act(() => {
    root.render(
      <StaticRouter location="/galaxy/0">
        {React.cloneElement(overlay, { onClose })}
      </StaticRouter>
    );
  });
  const dialog = host.querySelector("dialog");
  const keydown = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  act(() => dialog.querySelector(".dismiss").dispatchEvent(keydown));
  expect(onClose).not.toHaveBeenCalled();

  // Happy DOM leaves the browser's default Escape action to the test.
  const cancel = new Event("cancel", { cancelable: true });
  act(() => dialog.dispatchEvent(cancel));
  expect(onClose).toHaveBeenCalledOnce();
  expect(cancel.defaultPrevented).toBe(true);
});
