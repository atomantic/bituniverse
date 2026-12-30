import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  planetSurfaceVertexShader,
  planetSurfaceFragmentShader,
  planetCloudFragmentShader,
  planetAtmosphereFragmentShader,
  planetRingFragmentShader,
} from "./CosmicShaders";

describe("CosmicShaders planetary pipeline", () => {
  it("evaluates evalSurface once per planet fragment using analytic world-space gradients", () => {
    const mainBody = planetSurfaceFragmentShader.split("void main()")[1];
    expect(mainBody).toBeTruthy();

    // Prevent regression back to 3x per-pixel evalSurface finite-difference sampling
    const evalCalls = mainBody.match(/\bevalSurface\s*\(/g) ?? [];
    expect(evalCalls).toHaveLength(1);

    // Ensure analytic 3D simplex gradients are projected to tangent space and transformed to world space
    expect(planetSurfaceFragmentShader).toContain("snoiseGrad");
    expect(planetSurfaceFragmentShader).toContain("fbm3Grad");
    expect(planetSurfaceFragmentShader).toContain("ridgedFbm3Grad");
    expect(mainBody).toContain("gTanWorld");
    expect(mainBody).not.toContain("dFdx(");
  });

  it("exports balanced vertex/fragment planetary shaders with required uniforms", () => {
    expect(planetSurfaceVertexShader).toContain("vWorldNormal");
    expect(planetSurfaceVertexShader).toContain("vLocalDir");
    expect(planetSurfaceFragmentShader).toContain("uniform float planetType;");
    expect(planetCloudFragmentShader).toContain("uniform float coverage;");
    expect(planetAtmosphereFragmentShader).toContain("uniform vec3 atmosphereColor;");
    expect(planetRingFragmentShader).toContain("uniform vec3 planetCenter;");
  });

  it("RegionView memoizes and disposes the surveyor rim EdgesGeometry instead of allocating BoxGeometry in JSX", () => {
    const regionPath = path.resolve(import.meta.dirname, "../views/RegionView.js");
    const source = fs.readFileSync(regionPath, "utf8");
    expect(source).not.toMatch(/<EdgesGeometry\s+args=\{\[new THREE\.BoxGeometry/);
    expect(source).toContain("rimEdgesGeo.dispose()");
  });
});
