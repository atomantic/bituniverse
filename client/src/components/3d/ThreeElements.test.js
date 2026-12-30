// @vitest-environment happy-dom
import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStage, stubLayout } from "../../utils/threeTestUtils";
import { Group, InstancedMesh, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Primitive, SphereGeometry } from "./ThreeElements";

let stage;

beforeEach(() => {
  stubLayout();
  stage = createStage();
});

afterEach(() => {
  stage.unmount();
  vi.restoreAllMocks();
});

const only = () => stage.state.scene.children[0];

describe("props", () => {
  it("constructs from args and assigns transforms, colors and plain values", () => {
    const position = new THREE.Vector3(1, 2, 3);
    stage.render(
      <>
        <Mesh position={position} rotation={[0.1, 0.2, 0.3]} scale={[2, 3, 4]} castShadow visible={false} />
        <PointLight position={[4, 5, 6]} color="#4df4ff" intensity={2.2} distance={34} />
      </>
    );
    const [mesh, light] = stage.state.scene.children;
    expect(mesh.position.toArray()).toEqual([1, 2, 3]);
    expect(mesh.position).not.toBe(position);
    expect(mesh.rotation.toArray().slice(0, 3)).toEqual([0.1, 0.2, 0.3]);
    expect(mesh.scale.toArray()).toEqual([2, 3, 4]);
    expect([mesh.castShadow, mesh.visible]).toEqual([true, false]);
    expect(light.color.getHexString()).toBe("4df4ff");
    expect([light.intensity, light.distance]).toEqual([2.2, 34]);
  });

  it("applies a single number to every axis of a vector, and as a hex value to a color", () => {
    stage.render(
      <Mesh scale={2}>
        <MeshBasicMaterial color={0x336699} />
      </Mesh>
    );
    expect(only().scale.toArray()).toEqual([2, 2, 2]);
    expect(only().material.color.getHexString()).toBe("336699");
  });

  it("leaves constructor defaults in place for undefined props", () => {
    stage.render(<Mesh scale={undefined} />);
    expect(only().scale.toArray()).toEqual([1, 1, 1]);
  });

  it("writes only changed values, so a re-render does not undo an animation", () => {
    const tree = (x, visible) => <Group position={[x, 0, 0]} rotation={[0, 0, 0]} visible={visible} />;
    stage.render(tree(1, false));
    const group = only();
    group.position.x = 42;
    group.rotation.y = 1.5;
    group.visible = true;

    stage.render(tree(1, false));
    expect([group.position.x, group.rotation.y, group.visible]).toEqual([42, 1.5, true]);

    stage.render(tree(7, false));
    expect([group.position.x, group.rotation.y, group.visible]).toEqual([7, 1.5, true]);
    expect(only()).toBe(group);
  });

  it("moves ancestors before any layout effect reads world positions in the same update", () => {
    const world = new THREE.Vector3();
    function Anchor({ x }) {
      const ref = useRef(null);
      useLayoutEffect(() => {
        ref.current.getWorldPosition(world);
      }, [x]);
      return <Group ref={ref} position={[0, 0, 1]} />;
    }
    const tree = (x) => (
      <Group position={[x, 0, 0]}>
        <Anchor x={x} />
      </Group>
    );
    stage.render(tree(1));
    expect(world.toArray()).toEqual([1, 0, 1]);
    stage.render(tree(8));
    expect(world.toArray()).toEqual([8, 0, 1]);
  });

  it("exposes the object through object and callback refs, and clears them", () => {
    const objectRef = { current: null };
    const callbackRef = vi.fn();
    stage.render(
      <>
        <Mesh ref={objectRef} />
        <Mesh ref={callbackRef} />
      </>
    );
    const [first, second] = stage.state.scene.children;
    expect(objectRef.current).toBe(first);
    expect(callbackRef.mock.calls).toEqual([[second]]);
    stage.render(null);
    expect(objectRef.current).toBeNull();
    expect(callbackRef).toHaveBeenLastCalledWith(null);
  });
});

describe("geometry and material children", () => {
  it("fill the parent's slots and update in place", () => {
    const tree = (color) => (
      <Mesh>
        <SphereGeometry args={[2, 12, 8]} />
        <MeshBasicMaterial color={color} transparent opacity={0.4} />
      </Mesh>
    );
    stage.render(tree("#ff0000"));
    const { geometry, material } = only();
    expect(only().children).toEqual([]);
    expect(geometry.parameters).toMatchObject({ radius: 2, widthSegments: 12, heightSegments: 8 });
    expect(material.color.getHexString()).toBe("ff0000");
    expect([material.transparent, material.opacity]).toEqual([true, 0.4]);

    stage.render(tree("#00ff00"));
    expect(only().material).toBe(material);
    expect(material.color.getHexString()).toBe("00ff00");
    expect(only().geometry).toBe(geometry);
  });

  it("are in place before the parent component's layout effect", () => {
    let seen;
    function Field() {
      const ref = useRef(null);
      useLayoutEffect(() => {
        seen = [ref.current.isInstancedMesh, ref.current.count, ref.current.geometry.type, ref.current.material.type];
      }, []);
      return (
        <InstancedMesh ref={ref} args={[undefined, undefined, 3]}>
          <PlaneGeometry args={[1, 1]} />
          <MeshBasicMaterial />
        </InstancedMesh>
      );
    }
    stage.render(<Field />);
    expect(seen).toEqual([true, 3, "PlaneGeometry", "MeshBasicMaterial"]);
  });

  it("give the slot back when they unmount, so the parent does not keep a freed resource", () => {
    const tree = (filled) => <Mesh>{filled && <SphereGeometry args={[2, 8, 8]} />}</Mesh>;
    stage.render(tree(true));
    const { geometry } = only();
    expect(geometry.type).toBe("SphereGeometry");
    stage.render(tree(false));
    expect(only().geometry).not.toBe(geometry);
  });

  it("move to the new parent when changed args rebuild it", () => {
    const ref = { current: null };
    const tree = (count) => (
      <InstancedMesh ref={ref} args={[undefined, undefined, count]} position={[count, 0, 0]}>
        <PlaneGeometry args={[1, 1]} />
      </InstancedMesh>
    );
    stage.render(tree(3));
    const before = ref.current;
    const { geometry } = before;
    const dispose = vi.spyOn(geometry, "dispose");
    stage.render(tree(5));
    stage.frame();
    expect(ref.current).not.toBe(before);
    expect(stage.state.scene.children).toEqual([ref.current]);
    expect(ref.current.count).toBe(5);
    expect(ref.current.position.x).toBe(5);
    expect(ref.current.geometry).toBe(geometry);
    expect(dispose).not.toHaveBeenCalled();
  });
});

describe("ownership", () => {
  let disposed;
  const track = (prototype) =>
    vi.spyOn(prototype, "dispose").mockImplementation(function () {
      disposed.push(this.type);
    });

  beforeEach(() => {
    disposed = [];
    track(THREE.BufferGeometry.prototype);
    track(THREE.Material.prototype);
    track(THREE.InstancedMesh.prototype);
  });

  // The next frame may still draw with a shader the departing material shares.
  it("frees what it created once the next frame has been drawn", () => {
    stage.render(
      <InstancedMesh args={[undefined, undefined, 1]}>
        <SphereGeometry args={[1, 8, 8]} />
        <MeshBasicMaterial />
      </InstancedMesh>
    );
    stage.render(null);
    expect(disposed).toEqual([]);
    stage.state.gl.render.mockImplementationOnce(() => expect(disposed).toEqual([]));
    stage.frame();
    expect(disposed.sort()).toEqual(["Mesh", "MeshBasicMaterial", "SphereGeometry"]);
    stage.frame();
    expect(disposed).toHaveLength(3);
  });

  it("frees a geometry whose args changed", () => {
    const tree = (radius) => (
      <Mesh>
        <SphereGeometry args={[radius, 8, 8]} />
      </Mesh>
    );
    stage.render(tree(1));
    stage.render(tree(2));
    stage.frame();
    expect(disposed).toEqual(["SphereGeometry"]);
    expect(only().geometry.parameters.radius).toBe(2);
  });

  it("frees everything it created when the canvas unmounts", () => {
    stage.render(
      <Mesh>
        <SphereGeometry args={[1, 8, 8]} />
        <MeshBasicMaterial />
      </Mesh>
    );
    stage.unmount();
    expect(disposed.sort()).toEqual(["MeshBasicMaterial", "SphereGeometry"]);
  });

  it("never frees resources and primitives passed in by the caller", () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial();
    const primitive = new THREE.InstancedMesh(geometry, material, 1);
    stage.render(
      <>
        <Mesh geometry={geometry} material={material} />
        <Primitive object={primitive} />
      </>
    );
    expect(primitive.parent).toBe(stage.state.scene);
    stage.render(null);
    stage.frame();
    expect(primitive.parent).toBeNull();
    stage.unmount();
    expect(disposed).toEqual([]);
  });
});
