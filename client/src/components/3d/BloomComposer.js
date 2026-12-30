import { useEffect, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "../../utils/threeHost";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const DEFAULT_MULTISAMPLING = 4;

/**
 * Post-processing bloom pipeline built directly on Three.js's built-in
 * EffectComposer, RenderPass, UnrealBloomPass, and OutputPass.
 *
 * Renders with useFrame priority `1`, taking over the host's default render.
 */
export default function BloomComposer({
  strength = 1.0,
  radius = 0.65,
  threshold = 0.42,
}) {
  const { gl, scene, camera, size, viewport } = useThree();
  const pipelineRef = useRef(null);

  // Allocate and dispose the WebGL pipeline in a single effect so React Strict
  // Mode cleanly tears down and recreates GPU targets without leaking or
  // rendering a disposed composer.
  useLayoutEffect(() => {
    const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: Math.min(DEFAULT_MULTISAMPLING, gl.capabilities.maxSamples),
    });

    const composer = new EffectComposer(gl, renderTarget);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 1, 0, 0);
    const outputPass = new OutputPass();
    outputPass.needsSwap = false;

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    const passes = [renderPass, bloomPass, outputPass];
    pipelineRef.current = { composer, bloomPass };

    return () => {
      pipelineRef.current = null;
      for (const pass of passes) {
        pass.dispose();
      }
      composer.dispose();
    };
  }, [gl, scene, camera]);

  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    pipeline.composer.setPixelRatio(viewport.dpr);
    if (size.width > 0 && size.height > 0) {
      pipeline.composer.setSize(size.width, size.height);
    }
  }, [gl, scene, camera, size.width, size.height, viewport.dpr]);

  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    pipeline.bloomPass.strength = strength;
    pipeline.bloomPass.radius = radius;
    pipeline.bloomPass.threshold = threshold;
  }, [gl, scene, camera, strength, radius, threshold]);

  useFrame(() => {
    if (gl.getContext?.()?.isContextLost?.()) return;
    pipelineRef.current?.composer.render();
  }, 1);

  return null;
}
