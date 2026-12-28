import { useEffect, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const DEFAULT_MULTISAMPLING = 4;

function resolvePixelRatio(dpr, gl) {
  if (typeof dpr === "number" && dpr > 0) return dpr;
  if (typeof gl?.getPixelRatio === "function") return gl.getPixelRatio();
  return 1;
}

function resolveSamples(gl) {
  if (!gl?.capabilities?.isWebGL2) return 0;
  const maxSamples = gl.capabilities.maxSamples;
  if (typeof maxSamples === "number") {
    return Math.min(DEFAULT_MULTISAMPLING, Math.max(0, maxSamples));
  }
  return DEFAULT_MULTISAMPLING;
}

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

  const pipelineRef = useRef(null);
  const configRef = useRef({
    strength,
    radius,
    threshold,
    width: size.width,
    height: size.height,
    dpr,
  });
  configRef.current = {
    strength,
    radius,
    threshold,
    width: size.width,
    height: size.height,
    dpr,
  };

  // Allocate and dispose the WebGL pipeline in a single effect so React Strict
  // Mode cleanly tears down and recreates GPU targets without leaking or
  // rendering a disposed composer.
  useLayoutEffect(() => {
    const {
      strength: initStrength,
      radius: initRadius,
      threshold: initThreshold,
      width,
      height,
      dpr: initDpr,
    } = configRef.current;

    const pixelRatio = resolvePixelRatio(initDpr, gl);
    const initialWidth = Math.max(1, width);
    const initialHeight = Math.max(1, height);

    const renderTarget = new THREE.WebGLRenderTarget(
      initialWidth * pixelRatio,
      initialHeight * pixelRatio,
      {
        type: THREE.HalfFloatType,
        samples: resolveSamples(gl),
      }
    );

    const composer = new EffectComposer(gl, renderTarget);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initialWidth, initialHeight),
      initStrength,
      initRadius,
      initThreshold
    );
    const outputPass = new OutputPass();
    outputPass.needsSwap = false;

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    if (typeof composer.setPixelRatio === "function") {
      composer.setPixelRatio(pixelRatio);
    }
    if (width > 0 && height > 0) {
      composer.setSize(width, height);
    }

    const passes = [renderPass, bloomPass, outputPass];
    pipelineRef.current = { composer, bloomPass, passes };

    return () => {
      pipelineRef.current = null;
      for (const pass of passes) {
        if (typeof pass.dispose === "function") {
          pass.dispose();
        }
      }
      composer.dispose();
    };
  }, [gl, scene, camera]);

  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    const pixelRatio = resolvePixelRatio(dpr, gl);
    if (typeof pipeline.composer.setPixelRatio === "function") {
      pipeline.composer.setPixelRatio(pixelRatio);
    }
    if (size.width > 0 && size.height > 0) {
      pipeline.composer.setSize(size.width, size.height);
    }
  }, [gl, size.width, size.height, dpr]);

  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    pipeline.bloomPass.strength = strength;
    pipeline.bloomPass.radius = radius;
    pipeline.bloomPass.threshold = threshold;
  }, [strength, radius, threshold]);

  useFrame(() => {
    pipelineRef.current?.composer.render();
  }, 1);

  return null;
}
