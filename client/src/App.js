import Scene from "./Scene";
import React from "react";
import "./theme.css";
import { BrowserRouter as Router, Routes, Route, Navigate } from "./utils/router";

import { HIERARCHY_LEVELS } from "./utils/keyspaceHierarchy";

const routes = HIERARCHY_LEVELS.map(({ id }, i) => ({
  id,
  path: HIERARCHY_LEVELS.slice(0, i + 1)
    .map((l) => `/${l.urlSegment}/:${l.paramName}`)
    .join(""),
}));

function AppContent() {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", background: "#000" }}>
      <main style={{ flexGrow: 1, position: "relative", overflow: "hidden" }}>
        <Routes>
          <Route path="/" element={<Navigate to="/galaxy/0" replace />} />
          {routes.map(({ id, path }) => (
            <Route key={id} path={path} element={<Scene view={id} />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <div className="App">
      <Router basename={import.meta.env.BASE_URL}>
        <AppContent />
      </Router>
    </div>
  );
}

export default App;
