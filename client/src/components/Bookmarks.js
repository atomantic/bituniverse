import React, { useState, useEffect, useRef, useCallback } from "react";
import { Box, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";

const STORAGE_KEY = "bituniverse_bookmarks";

// View level labels and icons
const VIEW_META = {
  galaxy: { icon: "\u2726", label: "Galaxy" },
  solarSystem: { icon: "\u2600", label: "Star System" },
  planet: { icon: "\u25CF", label: "Planet" },
  map: { icon: "\u25CB", label: "Globe" },
  sector: { icon: "\u25A1", label: "Continent" },
  region: { icon: "\u25A0", label: "Region" },
  area: { icon: "\u25B3", label: "Area" },
  ground: { icon: "\u2593", label: "Ground" },
  grain: { icon: "\u00B7", label: "Grain" },
  molecule: { icon: "\u2B22", label: "Molecule" },
  atom: { icon: "\u2299", label: "Atom" },
  quark: { icon: "\u2742", label: "Quark" },
};

const VIEW_DEPTH = {
  galaxy: 0, solarSystem: 1, planet: 2, map: 3, sector: 4,
  region: 5, area: 6, ground: 7, grain: 8, molecule: 9, atom: 10, quark: 11,
};

function loadBookmarks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Corrupt storage should never brick the app — reset it
    localStorage.removeItem(STORAGE_KEY);
    return [];
  }
}

function saveBookmarks(bookmarks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
}

function formatDate(ts) {
  const d = new Date(ts);
  const month = d.toLocaleString("default", { month: "short" });
  const day = d.getDate();
  const time = d.toLocaleTimeString("default", { hour: "2-digit", minute: "2-digit" });
  return `${month} ${day}, ${time}`;
}

function BookmarkEntry({ bookmark, isCurrent, onNavigate, onDelete, onRename }) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(bookmark.name || bookmark.label);
  const inputRef = useRef(null);
  const meta = VIEW_META[bookmark.view] || { icon: "?", label: bookmark.view };
  const depth = VIEW_DEPTH[bookmark.view] ?? 0;

  useEffect(() => {
    if (editing && inputRef.current) inputRef.current.focus();
  }, [editing]);

  const handleSubmitRename = () => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== (bookmark.name || bookmark.label)) {
      onRename(bookmark.id, trimmed);
    }
    setEditing(false);
  };

  const displayName = bookmark.name || bookmark.label;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        pl: 0.5 + depth * 0.3,
        py: 0.4,
        borderLeft: isCurrent
          ? "2px solid var(--theme-secondary)"
          : "2px solid transparent",
        background: isCurrent ? "rgba(77, 244, 255, 0.06)" : "transparent",
        transition: "all 0.15s ease",
        minHeight: 40,
        "&:hover": isCurrent ? {} : {
          background: "rgba(77, 244, 255, 0.04)",
          borderLeftColor: "rgba(77, 244, 255, 0.3)",
        },
        "&:hover .bookmark-actions, &:focus-within .bookmark-actions": { opacity: 1 },
      }}
    >
      <Typography aria-hidden="true" sx={{ color: "var(--theme-secondary)", fontSize: "0.65rem", opacity: isCurrent ? 1 : 0.5, width: 14, textAlign: "center" }}>
        {meta.icon}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {editing ? (
          <input
            ref={inputRef}
            aria-label={`Rename ${displayName}`}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleSubmitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmitRename();
              if (e.key === "Escape") setEditing(false);
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "rgba(77, 244, 255, 0.08)",
              border: "1px solid rgba(77, 244, 255, 0.3)",
              borderRadius: 3,
              color: "var(--theme-text)",
              fontSize: "0.55rem",
              fontFamily: "inherit",
              padding: "2px 6px",
              width: "100%",
            }}
          />
        ) : (
          <Box
            component="button"
            type="button"
            disabled={isCurrent}
            aria-current={isCurrent ? "location" : undefined}
            onClick={() => onNavigate(bookmark)}
            sx={{
              display: "block",
              width: "100%",
              textAlign: "left",
              background: "none",
              border: "none",
              padding: 0,
              fontFamily: "inherit",
              cursor: isCurrent ? "default" : "pointer",
            }}
          >
            <Typography component="span" sx={{
              display: "block",
              color: "var(--theme-text)",
              fontSize: "0.55rem",
              opacity: isCurrent ? 0.9 : 0.7,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              fontWeight: bookmark.name ? 500 : 400,
            }}>
              {displayName}
            </Typography>
            {bookmark.name && (
              <Typography component="span" sx={{
                display: "block",
                color: "var(--theme-accent)",
                fontSize: "0.45rem",
                opacity: 0.35,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}>
                {bookmark.label}
              </Typography>
            )}
          </Box>
        )}
      </Box>
      <Box
        className="bookmark-actions"
        sx={{ display: "flex", gap: 0.5, opacity: 0, transition: "opacity 0.15s", pr: 0.5 }}
      >
        <Box
          component="button"
          type="button"
          aria-label={`Rename ${displayName}`}
          onClick={(e) => { e.stopPropagation(); setEditValue(displayName); setEditing(true); }}
          sx={{
            color: "var(--theme-accent)",
            fontSize: "0.5rem",
            opacity: 0.65,
            cursor: "pointer",
            background: "none",
            border: "none",
            padding: "2px 4px",
            fontFamily: "inherit",
            "&:hover": { opacity: 1 },
          }}
          title="Rename"
        >
          &#x270E;
        </Box>
        <Box
          component="button"
          type="button"
          aria-label={`Remove ${displayName}`}
          onClick={(e) => { e.stopPropagation(); onDelete(bookmark.id); }}
          sx={{
            color: "var(--theme-accent)",
            fontSize: "0.5rem",
            opacity: 0.65,
            cursor: "pointer",
            background: "none",
            border: "none",
            padding: "2px 4px",
            fontFamily: "inherit",
            "&:hover": { opacity: 1, color: "#ff5757" },
          }}
          title="Remove"
        >
          &#x2715;
        </Box>
      </Box>
      <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.42rem", opacity: 0.3, whiteSpace: "nowrap", pr: 0.5 }}>
        {formatDate(bookmark.timestamp)}
      </Typography>
    </Box>
  );
}

export default function Bookmarks({ active, onClose, currentPath, currentView, currentLabel }) {
  const navigate = useNavigate();
  const [bookmarks, setBookmarks] = useState(() => loadBookmarks());

  // Sync to localStorage on change
  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  // Close on Escape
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

  const isCurrentBookmarked = bookmarks.some((b) => b.path === currentPath);

  const handleAdd = useCallback(() => {
    if (isCurrentBookmarked) return;
    const entry = {
      id: Date.now(),
      path: currentPath,
      view: currentView,
      label: currentLabel,
      name: null,
      timestamp: Date.now(),
    };
    setBookmarks((prev) => [...prev, entry]);
  }, [currentPath, currentView, currentLabel, isCurrentBookmarked]);

  const handleDelete = useCallback((id) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleRename = useCallback((id, newName) => {
    setBookmarks((prev) => prev.map((b) => b.id === id ? { ...b, name: newName } : b));
  }, []);

  const handleNavigate = useCallback((bookmark) => {
    if (bookmark.path !== currentPath) {
      navigate(bookmark.path);
    }
  }, [navigate, currentPath]);

  if (!active) return null;

  return (
    <Box
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookmarks-title"
      onClick={onClose}
      sx={{
        position: "absolute",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(4px)",
      }}
    >
      <Box
        onClick={(e) => e.stopPropagation()}
        sx={{
          width: 400,
          maxWidth: "90vw",
          maxHeight: "70vh",
          display: "flex",
          flexDirection: "column",
          background: "rgba(10, 6, 30, 0.95)",
          border: "1px solid rgba(77, 244, 255, 0.2)",
          borderRadius: "6px",
          boxShadow: "0 0 40px rgba(77, 244, 255, 0.08)",
        }}
      >
        {/* Header */}
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", px: 2.5, pt: 2, pb: 1 }}>
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
            <Typography
              component="h2"
              id="bookmarks-title"
              sx={{ color: "var(--theme-secondary)", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.15em", m: 0 }}
            >
              Bookmarks
            </Typography>
            <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.5rem", opacity: 0.4 }}>
              {bookmarks.length} saved
            </Typography>
          </Box>
          <Box
            component="button"
            type="button"
            aria-label="Close Bookmarks"
            onClick={onClose}
            sx={{
              color: "var(--theme-accent)",
              fontSize: "0.6rem",
              opacity: 0.6,
              cursor: "pointer",
              background: "none",
              border: "none",
              padding: "2px 4px",
              fontFamily: "inherit",
              "&:hover": { opacity: 0.95 },
            }}
          >
            ESC
          </Box>
        </Box>

        {/* Description */}
        <Typography sx={{ color: "var(--theme-text)", fontSize: "0.55rem", opacity: 0.5, px: 2.5, pb: 1, lineHeight: 1.5 }}>
          Save locations to revisit across sessions. Hover or focus entries to rename or remove.
        </Typography>

        {/* Add current location button */}
        <Box sx={{ px: 2.5, pb: 1.5 }}>
          <Box
            component="button"
            type="button"
            disabled={isCurrentBookmarked}
            onClick={isCurrentBookmarked ? undefined : handleAdd}
            sx={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.5,
              py: 0.6,
              borderRadius: "4px",
              background: "transparent",
              fontFamily: "inherit",
              border: isCurrentBookmarked
                ? "1px solid rgba(77, 244, 255, 0.1)"
                : "1px dashed rgba(77, 244, 255, 0.25)",
              cursor: isCurrentBookmarked ? "default" : "pointer",
              opacity: isCurrentBookmarked ? 0.4 : 0.7,
              transition: "all 0.15s ease",
              minHeight: 40,
              ...(!isCurrentBookmarked && {
                "&:hover": {
                  opacity: 1,
                  borderColor: "rgba(77, 244, 255, 0.5)",
                  background: "rgba(77, 244, 255, 0.04)",
                },
              }),
            }}
          >
            <Typography component="span" aria-hidden="true" sx={{ color: "var(--theme-secondary)", fontSize: "0.6rem" }}>
              {isCurrentBookmarked ? "\u2713" : "+"}
            </Typography>
            <Typography component="span" sx={{ color: "var(--theme-text)", fontSize: "0.55rem" }}>
              {isCurrentBookmarked ? "Current location bookmarked" : "Bookmark this location"}
            </Typography>
          </Box>
        </Box>

        {/* Bookmarks list */}
        <Box
          sx={{
            flex: 1,
            overflowY: "auto",
            px: 1,
            pb: 1.5,
            "&::-webkit-scrollbar": { width: 4 },
            "&::-webkit-scrollbar-thumb": { background: "rgba(77, 244, 255, 0.15)", borderRadius: 2 },
          }}
        >
          {bookmarks.length === 0 ? (
            <Typography sx={{ color: "var(--theme-text)", fontSize: "0.55rem", opacity: 0.4, textAlign: "center", py: 3 }}>
              No bookmarks yet. Save interesting locations to revisit later.
            </Typography>
          ) : (
            [...bookmarks].reverse().map((bookmark) => {
              const isCurrent = bookmark.path === currentPath;
              return (
                <BookmarkEntry
                  key={bookmark.id}
                  bookmark={bookmark}
                  isCurrent={isCurrent}
                  onNavigate={handleNavigate}
                  onDelete={handleDelete}
                  onRename={handleRename}
                />
              );
            })
          )}
        </Box>
      </Box>
    </Box>
  );
}
