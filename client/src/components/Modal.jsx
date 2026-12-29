import React, { useLayoutEffect, useRef } from "react";
import { Icon } from "./Icons";

export default function Modal({
  as: Panel = "section",
  children,
  closeLabel = "Close",
  label,
  onClose,
  onSubmit,
  panelClassName,
  shadeClassName,
  titleId,
}) {
  const dialogRef = useRef(null);
  const shadeRef = useRef(null);
  const panelRef = useRef(null);
  const pressedShade = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    dialog.showModal();
    // Chromium can focus the scrollable panel before reaching its controls.
    if (document.activeElement === dialog || document.activeElement === panel) {
      panel.querySelector(
        ':is(button, a[href], input, select, textarea, summary, [tabindex]):not(:disabled, [tabindex="-1"])'
      )?.focus({ preventScroll: true });
    }
    return () => dialog.close();
  }, []);

  return (
    <dialog
      className="modal"
      ref={dialogRef}
      aria-label={label}
      aria-labelledby={label ? undefined : titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        ref={shadeRef}
        className={shadeClassName ? `shade ${shadeClassName}` : "shade"}
        onPointerDownCapture={(event) => {
          pressedShade.current = event.target === shadeRef.current;
        }}
        onPointerUpCapture={(event) => {
          pressedShade.current = pressedShade.current && event.target === shadeRef.current;
        }}
        onPointerCancel={() => {
          pressedShade.current = false;
        }}
        onClick={(event) => {
          // A drag across the panel edge can dispatch its click on the common ancestor.
          const dismiss = pressedShade.current && event.target === shadeRef.current;
          pressedShade.current = false;
          if (dismiss) onClose();
        }}
      >
        <Panel
          ref={panelRef}
          className={panelClassName ? `panel ${panelClassName}` : "panel"}
          aria-labelledby={titleId}
          onSubmit={onSubmit}
        >
          <button type="button" className="circle dismiss" aria-label={closeLabel} onClick={onClose}>
            <Icon name="close" />
          </button>
          {children}
        </Panel>
      </div>
    </dialog>
  );
}
