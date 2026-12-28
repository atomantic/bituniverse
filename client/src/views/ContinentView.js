import React from "react";
import TerrainTileView from "./TerrainTileView";

export default function ContinentView({ interactive = true, onChildHover }) {
  return (
    <TerrainTileView
      level="sector"
      gridCols={20}
      gridRows={10}
      interactive={interactive}
      onChildHover={onChildHover}
    />
  );
}
