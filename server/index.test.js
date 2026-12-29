import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { createAppServer, createShutdownHandler } from "./index.js";

const SERVER_ENTRY = fileURLToPath(new URL("./index.js", import.meta.url));

function sendRequest(port, { method = "GET", path: reqPath = "/", headers = {}, agent } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method,
        path: reqPath,
        headers,
        agent,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const bytes = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            headers: res.headers,
            bytes,
            body: bytes.toString("utf8"),
          });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

describe("createAppServer", () => {
  let tmpRoot;
  let buildDir;
  let server;
  let port;

  before(async () => {
    tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "bituniverse-server-test-"));
    buildDir = path.join(tmpRoot, "build");
    await fs.promises.mkdir(path.join(buildDir, "assets"), { recursive: true });

    // Sibling file outside buildDir to verify path traversal cannot read it
    await fs.promises.writeFile(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({ secret: "must-not-be-served" })
    );

    // Static build fixtures
    await fs.promises.writeFile(
      path.join(buildDir, "index.html"),
      "<!doctype html><html><body>bituniverse-spa</body></html>"
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "app.js"),
      "console.log('app');"
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "module.mjs"),
      "export const x = 1;"
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "style.css"),
      "body { color: #fff; }"
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "manifest.json"),
      '{"name":"bituniverse"}'
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "logo.svg"),
      "<svg></svg>"
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "pixel.png"),
      Buffer.from([0x89, 0x50, 0x4e, 0x47])
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "font.woff2"),
      Buffer.from("wOF2")
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "app.js.map"),
      '{"version":3}'
    );
    await fs.promises.writeFile(
      path.join(buildDir, "assets", "data.bin"),
      "binary-payload"
    );

    // Dotfiles inside buildDir that must not be served
    await fs.promises.writeFile(path.join(buildDir, ".env"), "SECRET_KEY=topsecret");
    await fs.promises.mkdir(path.join(buildDir, ".git"), { recursive: true });
    await fs.promises.writeFile(path.join(buildDir, ".git", "config"), "[core]\n\trepositoryformatversion = 0");

    server = createAppServer({ buildDir });

    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(tmpRoot, { recursive: true, force: true });
  });

  it("serves index.html on root path with security headers and no X-Powered-By", async () => {
    const res = await sendRequest(port, { path: "/" });
    assert.equal(res.status, 200);
    assert.equal(res.headers["content-type"], "text/html; charset=utf-8");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.headers["x-powered-by"], undefined);
    assert.ok(Number(res.headers["content-length"]) > 0);
    assert.ok(res.headers["last-modified"]);
    assert.match(res.body, /bituniverse-spa/);
  });

  it("logs stream failures with the request path and without query strings", async () => {
    const originalCreateReadStream = fs.createReadStream;
    const originalConsoleError = console.error;
    const logged = [];
    fs.createReadStream = () => {
      const stream = new Readable({ read() {} });
      queueMicrotask(() => stream.destroy(new Error("synthetic read failure")));
      return stream;
    };
    console.error = (...args) => logged.push(args.join(" "));

    try {
      await assert.rejects(sendRequest(port, { path: "/index.html?token=private-value" }));
    } finally {
      fs.createReadStream = originalCreateReadStream;
      console.error = originalConsoleError;
    }

    assert.equal(logged.length, 1);
    assert.match(logged[0], /Request failed: GET \/index\.html: Error: synthetic read failure/);
    assert.doesNotMatch(logged[0], /private-value|\?/);
  });

  it("does not log a client disconnect as a failure", async () => {
    const originalCreateReadStream = fs.createReadStream;
    const originalConsoleError = console.error;
    const logged = [];
    let markClosed;
    // A file stream that sends one chunk and then stalls until it is destroyed.
    // The chunk is random so gzip emits output before the stream ends.
    fs.createReadStream = () => {
      const stream = new Readable({ read() {} });
      stream.push(randomBytes(1024 * 1024));
      stream.once("close", markClosed);
      return stream;
    };
    console.error = (...args) => logged.push(args.join(" "));

    try {
      for (const headers of [{}, { "Accept-Encoding": "gzip" }]) {
        const closed = new Promise((resolve) => { markClosed = resolve; });
        const req = http.get({ hostname: "127.0.0.1", port, path: "/assets/app.js", headers });
        req.on("error", () => {});
        req.on("response", () => req.destroy());
        await closed;
      }
    } finally {
      fs.createReadStream = originalCreateReadStream;
      console.error = originalConsoleError;
    }

    assert.deepEqual(logged, []);
  });

  it("logs request handler failures and keeps the existing 500 response", async () => {
    const originalStat = fs.promises.stat;
    const originalConsoleError = console.error;
    const logged = [];
    fs.promises.stat = async () => {
      throw new Error("synthetic stat failure");
    };
    console.error = (...args) => logged.push(args.join(" "));

    let res;
    try {
      res = await sendRequest(port, { path: "/index.html?token=private-value" });
    } finally {
      fs.promises.stat = originalStat;
      console.error = originalConsoleError;
    }

    assert.equal(res.status, 500);
    assert.equal(res.body, "Internal Server Error");
    assert.equal(logged.length, 1);
    assert.match(logged[0], /Request failed: GET \/index\.html: Error: synthetic stat failure/);
    assert.doesNotMatch(logged[0], /private-value|\?/);
  });

  it("serves static assets with expected MIME types and strips query strings", async () => {
    const cases = [
      ["/assets/app.js?v=123", "text/javascript; charset=utf-8", "console.log('app');"],
      ["/assets/module.mjs", "text/javascript; charset=utf-8", "export const x = 1;"],
      ["/assets/style.css", "text/css; charset=utf-8", "body { color: #fff; }"],
      ["/assets/manifest.json", "application/json; charset=utf-8", '{"name":"bituniverse"}'],
      ["/assets/logo.svg", "image/svg+xml", "<svg></svg>"],
      ["/assets/pixel.png", "image/png", null],
      ["/assets/font.woff2", "font/woff2", null],
      ["/assets/app.js.map", "application/json; charset=utf-8", '{"version":3}'],
      ["/assets/data.bin", "application/octet-stream", "binary-payload"],
    ];

    for (const [reqPath, expectedMime, expectedBody] of cases) {
      const res = await sendRequest(port, { path: reqPath });
      assert.equal(res.status, 200, `expected 200 for ${reqPath}`);
      assert.equal(res.headers["content-type"], expectedMime, `mime mismatch for ${reqPath}`);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
      assert.equal(res.headers["x-powered-by"], undefined);
      assert.ok(res.headers["content-length"]);
      assert.ok(res.headers["last-modified"]);
      if (expectedBody !== null) {
        assert.equal(res.body, expectedBody);
      }
    }
  });

  it("negotiates gzip for scripts and preserves the original bytes otherwise", async () => {
    const path = "/assets/app.js";
    const original = Buffer.from("console.log('app');");
    const headers = { "Accept-Encoding": "br, GZip;q=0.8" };
    const compressed = await sendRequest(port, { path, headers });
    assert.equal(compressed.headers["content-encoding"], "gzip");
    assert.equal(compressed.headers["content-length"], undefined);
    assert.equal(compressed.headers.vary, "Accept-Encoding");
    assert.deepEqual(gunzipSync(compressed.bytes), original);

    const spacedParameter = await sendRequest(port, {
      path,
      headers: { "Accept-Encoding": "gzip ; q=0.8" },
    });
    assert.equal(spacedParameter.headers["content-encoding"], "gzip");
    assert.deepEqual(gunzipSync(spacedParameter.bytes), original);

    const longValidHeader = `br, ${Array.from({ length: 128 }, (_, index) => `x-${index}`).join(", ")}, gzip ; q=0.8`;
    const longHeaderResponse = await sendRequest(port, {
      path,
      headers: { "Accept-Encoding": longValidHeader },
    });
    assert.equal(longHeaderResponse.headers["content-encoding"], "gzip");
    assert.deepEqual(gunzipSync(longHeaderResponse.bytes), original);

    const wildcard = await sendRequest(port, { path, headers: { "Accept-Encoding": "*" } });
    assert.equal(wildcard.headers["content-encoding"], "gzip");
    for (const headers of [{}, { "Accept-Encoding": "gzip;q=0, *" }, { "Accept-Encoding": "br" }]) {
      const plain = await sendRequest(port, { path, headers });
      assert.equal(plain.headers["content-encoding"], undefined);
      assert.equal(Number(plain.headers["content-length"]), original.length);
      assert.equal(plain.headers.vary, "Accept-Encoding");
      assert.deepEqual(plain.bytes, original);
    }
  });

  it("leaves fonts uncompressed and respects HEAD and conditional requests", async () => {
    const headers = { "Accept-Encoding": "gzip" };
    const font = await sendRequest(port, { path: "/assets/font.woff2", headers });
    assert.equal(font.headers["content-encoding"], undefined);
    assert.equal(Number(font.headers["content-length"]), font.bytes.length);

    const head = await sendRequest(port, { method: "HEAD", headers });
    assert.equal(head.headers["content-encoding"], "gzip");
    assert.equal(head.body, "");
    const cached = await sendRequest(port, {
      headers: { ...headers, "If-Modified-Since": head.headers["last-modified"] },
    });
    assert.equal(cached.status, 304);
    assert.equal(cached.headers.vary, "Accept-Encoding");
    assert.equal(cached.body, "");
  });

  it("supports HEAD requests without response body", async () => {
    const res = await sendRequest(port, { method: "HEAD", path: "/assets/app.js" });
    assert.equal(res.status, 200);
    assert.equal(res.headers["content-type"], "text/javascript; charset=utf-8");
    assert.equal(Number(res.headers["content-length"]), Buffer.byteLength("console.log('app');"));
    assert.ok(res.headers["last-modified"]);
    assert.equal(res.body, "");
  });

  it("handles OPTIONS preflight with 204", async () => {
    const res = await sendRequest(port, {
      method: "OPTIONS",
      path: "/assets/app.js",
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.body, "");
  });

  it("rejects path traversal attempts", async () => {
    for (const badPath of [
      "/../package.json",
      "/%2e%2e/package.json",
      "/assets/../../package.json",
    ]) {
      const res = await sendRequest(port, { path: badPath });
      assert.equal(res.status, 403, `expected 403 for ${badPath}`);
      assert.doesNotMatch(res.body, /must-not-be-served/);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });

  it("rejects dotfiles and dot-directories inside buildDir", async () => {
    for (const dotPath of ["/.env", "/%2eenv", "/.git/config"]) {
      const res = await sendRequest(port, { path: dotPath });
      assert.equal(res.status, 403, `expected 403 for ${dotPath}`);
      assert.doesNotMatch(res.body, /SECRET_KEY|repositoryformatversion/);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });

  it("returns 400 on malformed percent-encoding or null bytes", async () => {
    for (const badPath of ["/%E0%A4%A", "/index.html%00.js"]) {
      const res = await sendRequest(port, { path: badPath });
      assert.equal(res.status, 400, `expected 400 for ${badPath}`);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });

  it("returns 405 with Allow header for unsupported methods", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const res = await sendRequest(port, { method, path: "/" });
      assert.equal(res.status, 405, `expected 405 for ${method}`);
      assert.equal(res.headers["allow"], "GET, HEAD, OPTIONS");
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });

  it("falls back to index.html on SPA deep-link routes for GET and HEAD", async () => {
    const getRes = await sendRequest(port, { path: "/galaxy/42/star/7" });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers["content-type"], "text/html; charset=utf-8");
    assert.match(getRes.body, /bituniverse-spa/);

    const headRes = await sendRequest(port, {
      method: "HEAD",
      path: "/galaxy/42/star/7",
    });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers["content-type"], "text/html; charset=utf-8");
    assert.equal(headRes.body, "");

    const encodedPercent = await sendRequest(port, { path: "/galaxy/100%25" });
    assert.equal(encodedPercent.status, 200);
    assert.match(encodedPercent.body, /bituniverse-spa/);
  });

  it("sends Cache-Control, Accept-Ranges: none, and handles If-Modified-Since with 304", async () => {
    const htmlRes = await sendRequest(port, { path: "/" });
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers["cache-control"], "no-cache");
    assert.equal(htmlRes.headers["accept-ranges"], "none");

    const jsRes = await sendRequest(port, { path: "/assets/app.js" });
    assert.equal(jsRes.status, 200);
    assert.equal(jsRes.headers["cache-control"], "public, max-age=0");
    assert.equal(jsRes.headers["accept-ranges"], "none");

    const notModified = await sendRequest(port, {
      path: "/assets/app.js",
      headers: { "If-Modified-Since": jsRes.headers["last-modified"] },
    });
    assert.equal(notModified.status, 304);
    assert.equal(notModified.headers["cache-control"], "public, max-age=0");
    assert.equal(notModified.headers["last-modified"], jsRes.headers["last-modified"]);
    assert.equal(notModified.body, "");

    const stale = await sendRequest(port, {
      path: "/assets/app.js",
      headers: { "If-Modified-Since": "Thu, 01 Jan 1970 00:00:00 GMT" },
    });
    assert.equal(stale.status, 200);
    assert.equal(stale.body, "console.log('app');");
  });
});

function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server.address().port));
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

// Resolves once the server side of a socket has received something.
async function waitForBytes(socket) {
  while (socket.bytesRead === 0) await new Promise((resolve) => setImmediate(resolve));
}

async function freePort() {
  const probe = net.createServer();
  const port = await listen(probe);
  await closeServer(probe);
  return port;
}

// Spawns server/index.js on a real port. Output is collected and waitFor()
// resolves as soon as a matching line arrives, so tests never sleep.
function spawnServer(port) {
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = { stdout: "", stderr: "" };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn());
  child.stdout.on("data", (chunk) => { output.stdout += chunk; notify(); });
  child.stderr.on("data", (chunk) => { output.stderr += chunk; notify(); });
  const exited = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  const waitFor = (pattern) => new Promise((resolve, reject) => {
    const check = () => {
      if (pattern.test(output.stdout) || pattern.test(output.stderr)) {
        listeners.delete(check);
        resolve();
      }
    };
    const onExit = () => reject(new Error(`server exited before printing ${pattern}`));
    listeners.add(check);
    exited.then(onExit);
    check();
  });
  return { child, exited, output, waitFor };
}

function killChild(child) {
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

describe("server/index.js as a process", () => {
  it("exits 1 with a clear message when the port is already in use", { timeout: 8000 }, async () => {
    const blocker = net.createServer();
    const port = await listen(blocker);
    const proc = spawnServer(port);
    try {
      const { code } = await withTimeout(proc.exited, 5000, "exit");
      assert.equal(code, 1);
      assert.match(proc.output.stderr, new RegExp(`Failed to listen on 127\\.0\\.0\\.1:${port}: listen EADDRINUSE`));
      assert.doesNotMatch(proc.output.stderr, /Unhandled 'error' event/);
    } finally {
      killChild(proc.child);
      await closeServer(blocker);
    }
  });

  for (const signal of ["SIGTERM", "SIGINT"]) {
    it(`exits 0 on ${signal} and refuses new connections afterwards`, { timeout: 8000 }, async () => {
      const port = await freePort();
      const proc = spawnServer(port);
      try {
        await withTimeout(proc.waitFor(new RegExp(`listening on port ${port}`)), 5000, "listening line");
        // The status depends on whether client/build exists; only reachability matters here.
        await sendRequest(port, { path: "/" });

        proc.child.kill(signal);
        const { code, signal: exitSignal } = await withTimeout(proc.exited, 5000, "exit");
        assert.equal(code, 0);
        assert.equal(exitSignal, null);

        await assert.rejects(sendRequest(port, { path: "/" }), { code: "ECONNREFUSED" });
      } finally {
        killChild(proc.child);
      }
    });
  }
});

describe("createShutdownHandler", () => {
  it("lets an in-flight response finish, closes its keep-alive socket, and exits 0 once", { timeout: 3000 }, async () => {
    // The keep-alive timeout is 5 s, so finishing well inside 3 s shows the socket was closed by shutdown.
    let markArrived;
    const arrived = new Promise((resolve) => { markArrived = resolve; });
    let release;
    const released = new Promise((resolve) => { release = resolve; });
    const server = http.createServer((req, res) => {
      markArrived();
      released.then(() => res.end("done"));
    });
    const port = await listen(server);
    const agent = new http.Agent({ keepAlive: true });
    const exitCalls = [];
    let markExited;
    const exited = new Promise((resolve) => { markExited = resolve; });
    const shutdown = createShutdownHandler(server, {
      timeoutMs: 10_000,
      exit: (code) => { exitCalls.push(code); markExited(); },
    });
    try {
      const pending = sendRequest(port, { path: "/slow", agent });
      await arrived;
      shutdown();
      shutdown();
      release();

      const res = await pending;
      assert.equal(res.status, 200);
      assert.equal(res.body, "done");
      await exited;
      assert.deepEqual(exitCalls, [0]);
    } finally {
      agent.destroy();
      server.closeAllConnections();
      await closeServer(server);
    }
  });

  it("answers a request that completes during the drain and then closes its socket", { timeout: 3000 }, async () => {
    // createAppServer answers OPTIONS synchronously, before other request listeners run.
    const server = createAppServer();
    const port = await listen(server);
    let markExited;
    const exited = new Promise((resolve) => { markExited = resolve; });
    const shutdown = createShutdownHandler(server, { timeoutMs: 10_000, exit: markExited });
    const socket = net.connect(port, "127.0.0.1");
    try {
      const [serverSocket] = await once(server, "connection");
      socket.write("OPTIONS / HTTP/1.1\r\nHost: localhost\r\n");
      await waitForBytes(serverSocket);
      shutdown();

      let response = "";
      socket.on("data", (chunk) => { response += chunk; });
      const ended = once(socket, "end");
      socket.write("\r\n");
      await ended;
      assert.match(response, /^HTTP\/1\.1 204 /);
      assert.match(response, /\r\nConnection: close\r\n/i);
      assert.equal(await exited, 0);
    } finally {
      socket.destroy();
      server.closeAllConnections();
      await closeServer(server);
    }
  });

  it("forces exit after the timeout when a client stalls", { timeout: 5000 }, async () => {
    const server = http.createServer(() => {});
    const port = await listen(server);
    const exitCalls = [];
    let markExited;
    const exited = new Promise((resolve) => { markExited = resolve; });
    const shutdown = createShutdownHandler(server, {
      timeoutMs: 200,
      exit: (code) => { exitCalls.push(code); markExited(); },
    });
    const stalled = sendRequest(port, { path: "/stall" }).catch(() => {});
    try {
      await new Promise((resolve) => server.once("request", resolve));
      shutdown();
      await withTimeout(exited, 3000, "forced exit");
      assert.deepEqual(exitCalls, [0]);
    } finally {
      server.closeAllConnections();
      await stalled;
      await closeServer(server);
    }
  });
});
