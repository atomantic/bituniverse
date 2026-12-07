import "@fontsource/roboto/300.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import Scene from "./Scene";
import { Box } from "./components/ui/Primitives";
import React, { useState, useEffect } from "react";
import "./theme.css";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useParams,
} from "react-router-dom";

// Deep zoom path built incrementally
const P = "/galaxy/:galaxyId/star/:starId/planet/:planetId";
const D1 = `${P}/region/:regionId`;
const D2 = `${D1}/sector/:sectorId`;
const D3 = `${D2}/area/:areaId`;
const D4 = `${D3}/ground/:groundId`;
const D5 = `${D4}/grain/:grainId`;
const D6 = `${D5}/molecule/:moleculeId`;
const D7 = `${D6}/atom/:atomId`;
const D8 = `${D7}/quark/:quarkId`;

function AppContent() {
  const [baseKeyOffset, setBaseKeyOffset] = useState(0);
  const { galaxyId } = useParams();

  useEffect(() => {
    if (galaxyId !== undefined) {
      const index = parseInt(galaxyId, 10);
      if (!isNaN(index)) setBaseKeyOffset(index);
    }
  }, [galaxyId]);

  const sceneProps = {
    baseKeyOffset,
    onKeyOffsetChange: setBaseKeyOffset,
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", background: "#000" }}>
      <Box component="main" sx={{ flexGrow: 1, position: "relative", overflow: "hidden" }}>
        <Routes>
            <Route path="/" element={<Scene {...sceneProps} />} />
            <Route path="/galaxy/:galaxyId" element={<Scene {...sceneProps} />} />
            <Route path="/galaxy/:galaxyId/star/:starId" element={<Scene {...sceneProps} view="solarSystem" />} />
            <Route path={P} element={<Scene {...sceneProps} view="planet" />} />
            <Route path={D1} element={<Scene {...sceneProps} view="map" />} />
            <Route path={D2} element={<Scene {...sceneProps} view="sector" />} />
            <Route path={D3} element={<Scene {...sceneProps} view="region" />} />
            <Route path={D4} element={<Scene {...sceneProps} view="area" />} />
            <Route path={D5} element={<Scene {...sceneProps} view="ground" />} />
            <Route path={D6} element={<Scene {...sceneProps} view="grain" />} />
            <Route path={D7} element={<Scene {...sceneProps} view="molecule" />} />
            <Route path={D8} element={<Scene {...sceneProps} view="atom" />} />
            <Route path={`${D8}/string/:stringId`} element={<Scene {...sceneProps} view="quark" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
      </Box>
    </Box>
  );
}

function App() {
  return (
    <div className="App">
      <Router>
        <AppContent />
      </Router>
    </div>
  );
}

export default App;
