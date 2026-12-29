// Usage: node client/scripts/benchmark-galaxy.mjs <baseline-ref>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const baselineRef = process.argv[2];
if (!baselineRef) throw new Error("Provide the Git ref of the pre-optimization implementation.");
const root = fileURLToPath(new URL("../../", import.meta.url));
const galaxyPath = "client/src/components/3d/Galaxy.js";
const configPath = "client/src/utils/galaxyConfigGenerator.js";
const galaxyUrl = new URL("../../" + galaxyPath, import.meta.url);
const baselineUrl = new URL(galaxyUrl);
baselineUrl.searchParams.set("baseline", "");
const configUrl = new URL("../../" + configPath, import.meta.url);
const sources = new Map([
  [galaxyUrl.href, galaxyPath],
  [configUrl.href, configPath],
].map(([url, path]) => [url, execFileSync("git", ["show", `${baselineRef}:${path}`], {
  cwd: root,
  encoding: "utf8",
})]));

registerHooks({
  resolve(specifier, context, next) {
    let resolved;
    try {
      resolved = next(specifier, context);
    } catch (error) {
      if (error.code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".")) throw error;
      resolved = next(specifier + ".js", context);
    }
    if (context.parentURL === baselineUrl.href && resolved.url === configUrl.href) {
      return { ...resolved, url: resolved.url + "?baseline=" };
    }
    return resolved;
  },
  load(url, context, next) {
    if (url.endsWith("?baseline=")) {
      return { format: "module", shortCircuit: true, source: sources.get(url.split("?")[0]) };
    }
    return next(url, context);
  },
});

const { Galaxy: Before } = await import(baselineUrl);
const { Galaxy: After } = await import(galaxyUrl);
const indices = [0, 1, 2, 3, 4];

function measure(Galaxy) {
  const samples = [];
  // Warm the module and JIT across all five morphologies. Measure each implementation
  // in its own Node process so they do not share optimization feedback or GC pressure.
  for (let trial = -25; trial < 50; trial++) {
    const index = indices[(trial + 25) % indices.length];
    const cpuStart = process.threadCpuUsage();
    const start = performance.now();
    const galaxy = new Galaxy(index);
    const elapsed = performance.now() - start;
    const cpu = process.threadCpuUsage(cpuStart);
    galaxy.cleanup();
    if (trial >= 0) samples.push({ elapsed, cpu: (cpu.user + cpu.system) / 1000 });
  }
  return samples;
}

const variant = process.argv[3];
if (variant) {
  console.log(JSON.stringify(measure(variant === "baseline" ? Before : After)));
  process.exit(0);
}

const baselineSamples = [];
const currentSamples = [];
// Reverse the order on the second pass to balance host load and thermal drift.
for (const [name, destination] of [
  ["baseline", baselineSamples], ["current", currentSamples],
  ["current", currentSamples], ["baseline", baselineSamples],
]) {
  destination.push(...JSON.parse(execFileSync(
    process.execPath,
    [fileURLToPath(import.meta.url), baselineRef, name],
    { encoding: "utf8" },
  )));
}
const samples = [baselineSamples, currentSamples];

for (const [metric, label] of [["elapsed", "Wall time"], ["cpu", "Main-thread CPU"]]) {
  const [before, after] = samples.map((runs) => runs.reduce((sum, run) => sum + run[metric], 0) / runs.length);
  console.log(`${label}: ${before.toFixed(2)} ms → ${after.toFixed(2)} ms (${((1 - after / before) * 100).toFixed(1)}% reduction)`);
}

function bytes(array) {
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
}

for (const index of [...indices, 5, 999, 987654321]) {
  const before = new Before(index);
  const after = new After(index);
  for (const layer of ["stars", "nebulaClouds", "dustLanes"]) {
    const original = before[layer].geometry.attributes;
    const current = after[layer].geometry.attributes;
    assert.deepEqual(Object.keys(current), Object.keys(original));
    for (const [name, attribute] of Object.entries(current)) {
      assert.equal(bytes(attribute.array).compare(bytes(original[name].array)), 0, `Galaxy ${index} ${layer} ${name}`);
    }
  }
  const { attributes, boundingSphere } = after.stars.geometry;
  const positions = attributes.position.array;
  const radiusSquared = boundingSphere.radius ** 2;
  for (let i = 0; i < positions.length; i += 3) {
    assert.ok(positions[i] ** 2 + positions[i + 1] ** 2 + positions[i + 2] ** 2 <= radiusSquared);
  }
  before.cleanup();
  after.cleanup();
}
console.log("Byte parity and star bounds verified across eight galaxies.");
