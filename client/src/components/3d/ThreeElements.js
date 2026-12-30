import { forwardRef, useImperativeHandle, useInsertionEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { ParentContext, useHost, useThreeObject } from "../../utils/threeHost";

const NO_ARGS = [];

function sameValue(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => Object.is(item, b[i]));
  }
  return Object.is(a, b);
}

/**
 * Writes the props that differ from `previous`. Comparing with the previous props, not with the
 * object, leaves a value that a frame callback animates alone when a re-render repeats the same prop.
 * A prop that is undefined, or no longer passed, keeps the object's current value.
 */
function applyProps(object, props, previous) {
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || sameValue(value, previous[name])) continue;
    const current = object[name];
    if (typeof current?.set !== "function") object[name] = value;
    else if (Array.isArray(value)) current.set(...value);
    else if (typeof value === "object") current.copy(value);
    else if (typeof value === "number" && current.isVector3) current.setScalar(value);
    else current.set(value);
  }
}

/**
 * Keeps an object's properties in step with `props`. Like attachment in useThreeObject, this happens
 * before any layout effect, so those see an object and its ancestors where the new props put them.
 */
export function useObjectProps(object, props) {
  const applied = useRef({ object: null, props: null });
  useInsertionEffect(() => {
    const { current: last } = applied;
    applyProps(object, props, last.object === object ? last.props : {});
    applied.current = { object, props };
  });
}

/**
 * Declares a component that owns one instance of a Three.js class. `args` are constructor arguments;
 * changing one builds a new instance. Other props are assigned to the instance. With `slot`, the
 * instance fills that property of its parent (`<Mesh><SphereGeometry/></Mesh>`). onClick,
 * onPointerOver and onPointerOut report hits on the instance itself, not on its children.
 *
 * The instance is disposed when it is replaced or unmounted. Objects passed in through props or args,
 * such as a shared geometry, belong to the caller.
 */
function threeElement(Type, slot) {
  const Element = forwardRef(function ThreeElement(
    { args = NO_ARGS, children, onClick, onPointerOver, onPointerOut, ...props },
    ref
  ) {
    const host = useHost();
    const object = useThreeObject(() => new Type(...args), args, slot);
    useObjectProps(object, props);
    useImperativeHandle(ref, () => object, [object]);

    useInsertionEffect(() => {
      if (typeof object.dispose !== "function") return undefined;
      return () => host.release(object);
    }, [host, object]);

    const handlers = useRef({}).current;
    useLayoutEffect(() => {
      Object.assign(handlers, { onClick, onPointerOver, onPointerOut });
    });
    const isInteractive = Boolean(onClick || onPointerOver || onPointerOut);
    useLayoutEffect(
      () => (isInteractive ? host.registerInteractive(object, handlers) : undefined),
      [host, object, handlers, isInteractive]
    );

    return children ? <ParentContext.Provider value={object}>{children}</ParentContext.Provider> : null;
  });
  Element.displayName = Type.name;
  return Element;
}

/** Places an object the caller created, and disposes, in the scene graph. */
export function Primitive({ object }) {
  useThreeObject(() => object, [object]);
  return null;
}

export const Group = threeElement(THREE.Group);
export const Mesh = threeElement(THREE.Mesh);
export const InstancedMesh = threeElement(THREE.InstancedMesh);
export const Points = threeElement(THREE.Points);
export const Line = threeElement(THREE.Line);
export const LineSegments = threeElement(THREE.LineSegments);

export const AmbientLight = threeElement(THREE.AmbientLight);
export const DirectionalLight = threeElement(THREE.DirectionalLight);
export const PointLight = threeElement(THREE.PointLight);

export const ConeGeometry = threeElement(THREE.ConeGeometry, "geometry");
export const CylinderGeometry = threeElement(THREE.CylinderGeometry, "geometry");
export const EdgesGeometry = threeElement(THREE.EdgesGeometry, "geometry");
export const OctahedronGeometry = threeElement(THREE.OctahedronGeometry, "geometry");
export const PlaneGeometry = threeElement(THREE.PlaneGeometry, "geometry");
export const RingGeometry = threeElement(THREE.RingGeometry, "geometry");
export const SphereGeometry = threeElement(THREE.SphereGeometry, "geometry");
export const TorusGeometry = threeElement(THREE.TorusGeometry, "geometry");

export const LineBasicMaterial = threeElement(THREE.LineBasicMaterial, "material");
export const MeshBasicMaterial = threeElement(THREE.MeshBasicMaterial, "material");
export const MeshPhysicalMaterial = threeElement(THREE.MeshPhysicalMaterial, "material");
export const MeshStandardMaterial = threeElement(THREE.MeshStandardMaterial, "material");
export const PointsMaterial = threeElement(THREE.PointsMaterial, "material");
