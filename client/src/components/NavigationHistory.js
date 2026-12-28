import React, { useEffect, useRef } from "react";
import { Icon } from "./Icons";
import { HIERARCHY_BY_VIEW } from "../utils/keyspaceHierarchy";
import { splitLocationLabel } from "../utils/locationLabel";
import { useNavigate } from "../utils/router";

function formatTimeAgo(ts) {
  const seconds = Math.floor((Date.now() - ts) / 1000);
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function iconForView(view) {
  return HIERARCHY_BY_VIEW[view] ? view : "galaxy";
}

function depthForView(view) {
  return (HIERARCHY_BY_VIEW[view]?.depth ?? 1) - 1;
}

function HistoryEntry({ entry, isCurrent, onClick }) {
  const depth = Math.min(depthForView(entry.view), 6);
  const { title, parentPath } = splitLocationLabel(entry.label);

  return (
    <button
      type="button"
      disabled={isCurrent}
      aria-current={isCurrent ? "location" : undefined}
      onClick={onClick}
      className={isCurrent ? "list-row list-row-btn current" : "list-row list-row-btn"}
      style={{ paddingLeft: `${12 + depth * 6}px` }}
    >
      <span className="list-icon" aria-hidden="true">
        <Icon name={iconForView(entry.view)} size={16} />
      </span>
      <span className="list-main">
        <span className="list-title">{title}</span>
        {parentPath && <span className="list-sub">{parentPath}</span>}
      </span>
      <span className="list-meta">{formatTimeAgo(entry.timestamp)}</span>
    </button>
  );
}

export default function NavigationHistory({ active, onClose, history, currentPath }) {
  const navigate = useNavigate();
  const listRef = useRef(null);

  useEffect(() => {
    if (!active) return;
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [active, onClose]);

  useEffect(() => {
    if (active && listRef.current) {
      const currentEl = listRef.current.querySelector("[data-current='true']");
      if (currentEl) currentEl.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [active]);

  if (!active) return null;

  const handleNavigate = (entry) => {
    if (entry.path !== currentPath) {
      navigate(entry.path);
      onClose();
    }
  };

  return (
    <div className="shade" onClick={onClose}>
      <section
        className="panel list-panel"
        aria-labelledby="navigation-history-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="circle dismiss"
          aria-label="Close Navigation History"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
        <div className="kicker">
          This session <span>/</span> {history.length} {history.length === 1 ? "location" : "locations"}
        </div>
        <h2 id="navigation-history-title">Navigation history</h2>
        <p className="panel-lead">Click any location to jump back along your path through the keyspace.</p>

        {history.length === 0 ? (
          <div ref={listRef} className="list-scroll">
            <p className="list-empty">Start exploring to build your history.</p>
          </div>
        ) : (
          <ul ref={listRef} className="list-scroll">
            {[...history].reverse().map((entry) => {
              const isCurrent = entry.path === currentPath;
              return (
                <li key={entry.id} data-current={isCurrent ? "true" : undefined}>
                  <HistoryEntry
                    entry={entry}
                    isCurrent={isCurrent}
                    onClick={() => handleNavigate(entry)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
