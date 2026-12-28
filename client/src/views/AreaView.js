import React from "react";
import TerrainTileView from "./TerrainTileView";

export default function AreaView({ interactive = true, onChildHover }) {
  return (
    <TerrainTileView
      level="ground"
      gridCols={20}
      gridRows={10}
      interactive={interactive}
      onChildHover={onChildHover}
    />
  );
}
