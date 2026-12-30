import React, { useState, useEffect, useRef, useCallback } from "react";
import Modal from "./Modal";
import { Icon } from "./Icons";
import { HIERARCHY_LEVELS } from "../utils/keyspaceHierarchy";
import { splitLocationLabel } from "../utils/locationLabel";
import { useNavigate } from "../utils/router";

const STORAGE_KEY = "bituniverse_bookmarks";

// Returns a usable bookmark, or null for entries the panel cannot render or navigate safely.
function sanitizeBookmark(entry) {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return null;
  const { path, label, id } = entry;
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  if (typeof label !== "string") return null;
  if (!(Number.isFinite(id) || (typeof id === "string" && id !== ""))) return null;
  return {
    ...entry,
    name: typeof entry.name === "string" ? entry.name : null,
    timestamp: Number.isFinite(entry.timestamp) ? entry.timestamp : 0,
  };
}

function loadBookmarks() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable in a restricted browser. null means "could not read".
    return null;
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(sanitizeBookmark).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveBookmarks(bookmarks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
    return true;
  } catch {
    return false;
  }
}

function formatDate(ts) {
  const d = new Date(ts);
  const month = d.toLocaleString("default", { month: "short" });
  const day = d.getDate();
  const time = d.toLocaleTimeString("default", { hour: "2-digit", minute: "2-digit" });
  return `${month} ${day}, ${time}`;
}

function iconForPath(path) {
  const depth = typeof path === "string" ? path.split("/").filter(Boolean).length / 2 : 0;
  return HIERARCHY_LEVELS[depth - 1]?.id ?? "galaxy";
}

function BookmarkEntry({ bookmark, isCurrent, onNavigate, onDelete, onRename, removeButtonRef }) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(bookmark.name || bookmark.label);
  const inputRef = useRef(null);
  const renameRef = useRef(null);
  const restoreRenameFocus = useRef(false);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    } else if (restoreRenameFocus.current) {
      restoreRenameFocus.current = false;
      renameRef.current?.focus();
    }
  }, [editing]);

  const handleSubmitRename = () => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== (bookmark.name || bookmark.label)) {
      onRename(bookmark.id, trimmed);
    }
    setEditing(false);
  };

  const displayName = bookmark.name || bookmark.label;
  const { title, parentPath } = splitLocationLabel(bookmark.label);
  const secondaryLabel = bookmark.name
    ? [title, parentPath].filter(Boolean).join(" › ")
    : parentPath;

  return (
    <li className={isCurrent ? "list-row current" : "list-row"}>
      <span className="list-icon" aria-hidden="true">
        <Icon name={iconForPath(bookmark.path)} size={16} />
      </span>
      <div className="list-main">
        {editing ? (
          <input
            ref={inputRef}
            className="inline-input"
            aria-label={`Rename ${displayName}`}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleSubmitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                restoreRenameFocus.current = true;
                handleSubmitRename();
              } else if (e.key === "Escape") {
                e.preventDefault();
                restoreRenameFocus.current = true;
                setEditing(false);
              }
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <button
            type="button"
            className="list-jump"
            disabled={isCurrent}
            aria-current={isCurrent ? "location" : undefined}
            onClick={() => onNavigate(bookmark)}
          >
            <span className="list-title">{bookmark.name || title}</span>
            {secondaryLabel && <span className="list-sub">{secondaryLabel}</span>}
          </button>
        )}
      </div>
      {!editing && (
        <>
          <div className="list-actions">
            <button
              type="button"
              ref={renameRef}
              className="list-icon-btn"
              aria-label={`Rename ${displayName}`}
              title="Rename"
              onClick={(e) => {
                e.stopPropagation();
                setEditValue(displayName);
                setEditing(true);
              }}
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              ref={removeButtonRef}
              className="list-icon-btn danger"
              aria-label={`Remove ${displayName}`}
              title="Remove"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(bookmark.id);
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          <span className="list-meta">{formatDate(bookmark.timestamp)}</span>
        </>
      )}
    </li>
  );
}

export default function Bookmarks({ label, onClose, currentPath, currentLabel }) {
  const navigate = useNavigate();
  const [initialRead] = useState(loadBookmarks);
  const [bookmarks, setBookmarks] = useState(() => initialRead ?? []);
  const [saved, setSaved] = useState(initialRead !== null);
  const bookmarksRef = useRef(bookmarks);
  const lastSaveOkRef = useRef(true);
  const [removed, setRemoved] = useState(null);
  const addButtonRef = useRef(null);
  const undoRef = useRef(null);
  const removeButtons = useRef(new Map());
  const restoreFocusIdRef = useRef(null);

  useEffect(() => {
    if (removed) {
      undoRef.current?.focus();
    } else if (restoreFocusIdRef.current != null) {
      const targetId = restoreFocusIdRef.current;
      restoreFocusIdRef.current = null;
      const targetButton = removeButtons.current.get(targetId) ?? addButtonRef.current;
      targetButton?.focus();
    }
  }, [removed]);

  useEffect(() => {
    // Keep the open panel in sync with other tabs. Skip while a save has failed, so unsaved
    // in-memory work is not replaced by whatever is in storage.
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      if (!lastSaveOkRef.current) return;
      const fresh = loadBookmarks();
      if (fresh === null) return;
      bookmarksRef.current = fresh;
      setBookmarks(fresh);
      setSaved(true);
      setRemoved((r) => (r && fresh.some((b) => b.id === r.id || b.path === r.path) ? null : r));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((change) => {
    // Re-read storage so other tabs' changes merge in. After a failed save, or if
    // it cannot be read, only the in-memory list is current.
    const stored = lastSaveOkRef.current ? loadBookmarks() : null;
    const next = change(stored ?? bookmarksRef.current);
    const ok = saveBookmarks(next);
    lastSaveOkRef.current = ok;
    bookmarksRef.current = next;
    setSaved(ok);
    setBookmarks(next);
  }, []);

  const isCurrentBookmarked = bookmarks.some((b) => b.path === currentPath);

  const handleAdd = useCallback(() => {
    if (isCurrentBookmarked) return;
    if (removed?.path === currentPath) setRemoved(null);
    const entry = {
      id: Date.now(),
      path: currentPath,
      label: currentLabel,
      name: null,
      timestamp: Date.now(),
    };
    update((prev) => (prev.some((b) => b.path === currentPath) ? prev : [...prev, entry]));
  }, [currentPath, currentLabel, isCurrentBookmarked, removed, update]);

  const handleDelete = (id) => {
    // Resolve the entry from the freshly read list, not the rendered one, so Undo restores
    // what is currently saved. If another tab already removed it, offer no Undo.
    let target = null;
    update((prev) => {
      target = prev.find((b) => b.id === id) ?? null;
      return target ? prev.filter((b) => b.id !== id) : prev;
    });
    if (target) setRemoved(target);
  };

  const handleUndo = useCallback(() => {
    if (!removed) return;
    const entry = removed;
    restoreFocusIdRef.current = entry.id;
    setRemoved(null);
    update((prev) =>
      prev.some((b) => b.id === entry.id || b.path === entry.path)
        ? prev
        : [...prev, entry].sort((a, b) => a.id - b.id),
    );
  }, [removed, update]);

  const handleRename = useCallback(
    (id, newName) => {
      update((prev) => prev.map((b) => (b.id === id ? { ...b, name: newName } : b)));
    },
    [update],
  );

  const handleNavigate = useCallback(
    (bookmark) => {
      if (bookmark.path !== currentPath) {
        navigate(bookmark.path);
        onClose();
      }
    },
    [navigate, currentPath, onClose],
  );

  return (
    <Modal
      label={label}
      onClose={onClose}
      titleId="bookmarks-title"
      panelClassName="list-panel"
      closeLabel="Close Bookmarks"
    >
      <div className="kicker">
        Saved coordinates <span>/</span> {saved ? `${bookmarks.length} saved` : "Storage unavailable"}
      </div>
      <h2 id="bookmarks-title">Bookmarks</h2>
      <p className="panel-lead">
        {saved
          ? "Bookmarks are saved in this browser only. Safari can delete them after seven days of browser use without interacting with this site."
          : "Browser storage is unavailable right now. Bookmarks added here will not be saved after you close this panel."}{" "}
        To keep a location, bookmark its page in your browser or copy its link from Share location.
      </p>

      <button
        type="button"
        className={isCurrentBookmarked ? "glass bookmark-add" : "primary bookmark-add"}
        ref={addButtonRef}
        aria-disabled={isCurrentBookmarked}
        onClick={isCurrentBookmarked ? undefined : handleAdd}
      >
        <Icon name={isCurrentBookmarked ? "check" : "plus"} size={16} />
        {isCurrentBookmarked ? "Current location bookmarked" : "Bookmark this location"}
      </button>

      {removed && (
        <div className="bookmark-undo" role="status">
          <span className="bookmark-undo-label">
            Removed <span className="bookmark-undo-name">
              {removed.name || splitLocationLabel(removed.label).title}
            </span>
          </span>
          <button type="button" ref={undoRef} className="chip" onClick={handleUndo}>
            Undo
          </button>
        </div>
      )}

      {bookmarks.length === 0 ? (
        <div className="list-scroll">
          <p className="list-empty">No bookmarks yet. Save interesting locations to revisit later.</p>
        </div>
      ) : (
        <ul className="list-scroll">
          {[...bookmarks].reverse().map((bookmark) => (
            <BookmarkEntry
              key={bookmark.id}
              bookmark={bookmark}
              isCurrent={bookmark.path === currentPath}
              onNavigate={handleNavigate}
              onDelete={handleDelete}
              removeButtonRef={(button) => {
                if (button) removeButtons.current.set(bookmark.id, button);
                else removeButtons.current.delete(bookmark.id);
              }}
              onRename={handleRename}
            />
          ))}
        </ul>
      )}
    </Modal>
  );
}
