import Scene from "./Scene";
import React from "react";
import "./theme.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "./utils/router";

import { HIERARCHY_LEVELS } from "./utils/keyspaceHierarchy";

const routes = HIERARCHY_LEVELS.map(({ id }, i) => ({
  id,
  path: HIERARCHY_LEVELS.slice(0, i + 1)
    .map((l) => `/${l.id}/:${l.paramName}`)
    .join(""),
}));

// Keeps the hash, so a shared #tour= link survives the redirect.
function Redirect({ to }) {
  const { hash } = useLocation();
  return <Navigate to={to + hash} replace />;
}

function AppContent() {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", background: "#000" }}>
      <main style={{ flexGrow: 1, position: "relative", overflow: "hidden" }}>
        <Routes>
          <Route path="/" element={<Redirect to="/galaxy/0" />} />
          {routes.map(({ id, path }) => (
            <Route key={id} path={path} element={<Scene view={id} />} />
          ))}
          <Route path="*" element={<Redirect to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AppContent />
      </BrowserRouter>
    </div>
  );
}

export default App;
