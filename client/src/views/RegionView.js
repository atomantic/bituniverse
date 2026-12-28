import React from "react";
import TerrainTileView from "./TerrainTileView";

export default function RegionView({ interactive = true, onChildHover }) {
  return (
    <TerrainTileView
      level="area"
      gridCols={20}
      gridRows={10}
      interactive={interactive}
      onChildHover={onChildHover}
    />
  );
}
