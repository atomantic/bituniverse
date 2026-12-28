import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { createAppServer } from "./index.js";

function sendRequest(port, { method = "GET", path: reqPath = "/", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method,
        path: reqPath,
        headers,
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

    server = createAppServer({
      buildDir,
      allowedOrigins: "https://allowed.example, https://other.example",
    });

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
    const headers = { "Accept-Encoding": "br, GZip;q=0.8", Origin: "https://allowed.example" };
    const compressed = await sendRequest(port, { path, headers });
    assert.equal(compressed.headers["content-encoding"], "gzip");
    assert.equal(compressed.headers["content-length"], undefined);
    assert.equal(compressed.headers.vary, "Origin, Accept-Encoding");
    assert.deepEqual(gunzipSync(compressed.bytes), original);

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
      headers: { Origin: "https://allowed.example" },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers["access-control-allow-origin"], "https://allowed.example");
    assert.equal(res.headers["vary"], "Origin");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.body, "");
  });

  it("applies CORS headers only for allowlisted origins", async () => {
    const allowed = await sendRequest(port, {
      path: "/",
      headers: { Origin: "https://other.example" },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers["access-control-allow-origin"], "https://other.example");
    assert.equal(allowed.headers["vary"], "Origin, Accept-Encoding");
    assert.equal(allowed.headers["access-control-allow-methods"], "GET, HEAD, OPTIONS");
    assert.equal(allowed.headers["access-control-allow-headers"], "Content-Type, Authorization");
    assert.equal(allowed.headers["access-control-expose-headers"], "Content-Type");

    const disallowed = await sendRequest(port, {
      path: "/",
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(disallowed.status, 200);
    assert.equal(disallowed.headers["access-control-allow-origin"], undefined);
    assert.equal(disallowed.headers["vary"], "Accept-Encoding");

    const sameOrigin = await sendRequest(port, { path: "/" });
    assert.equal(sameOrigin.status, 200);
    assert.equal(sameOrigin.headers["access-control-allow-origin"], undefined);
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
