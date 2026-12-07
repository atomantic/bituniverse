import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Post-processing bloom pipeline built directly on Three.js's built-in
 * EffectComposer, RenderPass, UnrealBloomPass, and OutputPass.
 *
 * Renders with R3F priority `1`, taking over the default render pass.
 */
export default function BloomComposer({
  strength = 1.0,
  radius = 0.65,
  threshold = 0.42,
}) {
  const { gl, scene, camera, size, viewport } = useThree();
  const dpr = viewport?.dpr;

  const pipeline = useMemo(() => {
    const composer = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      1,
      0,
      0
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    return {
      composer,
      bloomPass,
      passes: [renderPass, bloomPass, outputPass],
    };
  }, [gl, scene, camera]);

  const { composer, bloomPass, passes } = pipeline;

  useEffect(() => {
    const pixelRatio =
      typeof dpr === "number" && dpr > 0
        ? dpr
        : typeof gl.getPixelRatio === "function"
          ? gl.getPixelRatio()
          : 1;

    if (typeof composer.setPixelRatio === "function") {
      composer.setPixelRatio(pixelRatio);
    }

    if (size.width > 0 && size.height > 0) {
      composer.setSize(size.width, size.height);
    }
  }, [composer, gl, size.width, size.height, dpr]);

  useEffect(() => {
    bloomPass.strength = strength;
    bloomPass.radius = radius;
    bloomPass.threshold = threshold;
  }, [bloomPass, strength, radius, threshold]);

  useEffect(() => {
    return () => {
      for (const pass of passes) {
        if (typeof pass.dispose === "function") {
          pass.dispose();
        }
      }
      composer.dispose();
    };
  }, [composer, passes]);

  useFrame(() => {
    composer.render();
  }, 1);

  return null;
}
