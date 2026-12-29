import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BUILD_DIR = path.resolve(__dirname, "../client/build");

const MIME_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webm": "video/webm",
  ".map": "application/json; charset=utf-8",
});

function isWithinDir(baseDir, targetPath) {
  return targetPath === baseDir || targetPath.startsWith(baseDir + path.sep);
}

function logRequestError(req, err) {
  const requestTarget = (req.url || "/").split(/[?#]/, 1)[0];
  console.error(`Request failed: ${req.method} ${requestTarget}: ${err?.stack || err}`);
}

async function resolveStaticFile(buildDir, requestPath) {
  try {
    const stats = await fs.promises.stat(requestPath);
    if (stats.isFile()) {
      return { filePath: requestPath, stats };
    }
    if (stats.isDirectory()) {
      const dirIndex = path.join(requestPath, "index.html");
      const indexStats = await fs.promises.stat(dirIndex);
      if (indexStats.isFile()) {
        return { filePath: dirIndex, stats: indexStats };
      }
    }
  } catch (err) {
    if (err.code !== "ENOENT" && err.code !== "ENOTDIR") {
      throw err;
    }
  }

  // SPA fallback so deep links like /galaxy/42/star/7 resolve the app shell
  const fallbackPath = path.join(buildDir, "index.html");
  try {
    const fallbackStats = await fs.promises.stat(fallbackPath);
    if (fallbackStats.isFile()) {
      return { filePath: fallbackPath, stats: fallbackStats };
    }
  } catch (err) {
    if (err.code !== "ENOENT") {
      throw err;
    }
  }

  return null;
}

function acceptsGzip(header = "") {
  let wildcard = false;
  for (const entry of header.toLowerCase().split(",")) {
    const [codingPart, weightPart] = entry.split(";", 2);
    const coding = codingPart.trim();
    const weight = weightPart?.trim();
    const quality = weight === undefined ? 1 : Number(weight.match(/^q=(\d(?:\.\d{0,3})?)$/)?.[1]);
    const accepted = quality > 0 && quality <= 1;
    if (coding === "gzip") return accepted;
    if (coding === "*") wildcard = accepted;
  }
  return wildcard;
}

function serveFile(req, res, filePath, stats) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const lastModified = stats.mtime.toUTCString();
  const cacheControl = ext === ".html" ? "no-cache" : "public, max-age=0";

  const compressible = contentType.startsWith("text/") ||
    ["application/json", "application/xml", "image/svg+xml"].includes(contentType);
  if (compressible) res.appendHeader("Vary", "Accept-Encoding");
  const gzip = compressible && acceptsGzip(req.headers["accept-encoding"]);

  const ifModifiedSince = req.headers["if-modified-since"];
  if (ifModifiedSince) {
    const imsTime = Date.parse(ifModifiedSince);
    if (!Number.isNaN(imsTime) && Math.floor(stats.mtimeMs / 1000) <= Math.floor(imsTime / 1000)) {
      res.writeHead(304, {
        "Cache-Control": cacheControl,
        "Last-Modified": lastModified,
      });
      res.end();
      return;
    }
  }

  res.writeHead(200, {
    "Content-Type": contentType,
    ...(gzip ? { "Content-Encoding": "gzip" } : { "Content-Length": stats.size }),
    "Last-Modified": lastModified,
    "Cache-Control": cacheControl,
    "Accept-Ranges": "none",
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  // pipeline also destroys the file stream when the client disconnects; by then
  // the response is already destroyed, so only genuine read failures are logged.
  stream.on("error", (err) => {
    if (!res.destroyed) logRequestError(req, err);
  });
  // pipeline destroys every stage on a read error or an early disconnect.
  pipeline(gzip ? [stream, createGzip(), res] : [stream, res], (err) => {
    if (err) res.destroy();
  });
}

export function createAppServer({ buildDir = DEFAULT_BUILD_DIR } = {}) {
  const resolvedBuildDir = path.resolve(buildDir);

  return http.createServer(async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD, OPTIONS" });
        res.end("Method Not Allowed");
        return;
      }

      const rawUrl = req.url || "/";
      let rawPathname;
      try {
        rawPathname = new URL(rawUrl, "http://localhost").pathname;
      } catch {
        res.writeHead(400);
        res.end("Bad Request");
        return;
      }

      const rawPathPart = rawUrl.split(/[?#]/, 1)[0];
      let decodedRawPath;
      let decodedPathname;
      try {
        decodedRawPath = decodeURIComponent(rawPathPart);
        decodedPathname = decodeURIComponent(rawPathname);
      } catch {
        res.writeHead(400);
        res.end("Bad Request");
        return;
      }

      if (decodedRawPath.includes("\0") || decodedPathname.includes("\0")) {
        res.writeHead(400);
        res.end("Bad Request");
        return;
      }

      const resolvedRawPath = path.resolve(resolvedBuildDir, "." + decodedRawPath);
      const resolvedPath = path.resolve(resolvedBuildDir, "." + decodedPathname);
      if (
        !isWithinDir(resolvedBuildDir, resolvedRawPath) ||
        !isWithinDir(resolvedBuildDir, resolvedPath)
      ) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const relPath = path.relative(resolvedBuildDir, resolvedPath);
      if (relPath && relPath.split(path.sep).some((segment) => segment.startsWith("."))) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const target = await resolveStaticFile(resolvedBuildDir, resolvedPath);
      if (!target) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }

      serveFile(req, res, target.filePath, target.stats);
    } catch (err) {
      logRequestError(req, err);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end("Internal Server Error");
      } else {
        res.destroy();
      }
    }
  });
}

export const SHUTDOWN_TIMEOUT_MS = 5000;

// Returns an idempotent shutdown function. Stops accepting connections, closes
// keep-alive sockets once their last response finishes, and force-closes
// whatever is still open after timeoutMs so a stalled client cannot hold the process.
export function createShutdownHandler(server, { timeoutMs = SHUTDOWN_TIMEOUT_MS, exit = process.exit } = {}) {
  let shuttingDown = false;

  // Runs before the app's own listener, which may send headers synchronously.
  server.prependListener("request", (req, res) => {
    if (shuttingDown) res.setHeader("Connection", "close");
    // A socket busy when shutdown began is idle after this response and would
    // otherwise keep server.close() waiting for the keep-alive timeout.
    res.once("finish", () => {
      if (shuttingDown) req.socket.end();
    });
  });

  return function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    let exited = false;
    const finish = () => {
      if (exited) return;
      exited = true;
      clearTimeout(timer);
      exit(0);
    };
    const timer = setTimeout(() => {
      server.closeAllConnections?.();
      finish();
    }, timeoutMs);
    timer.unref();
    server.close(finish);
    server.closeIdleConnections?.();
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const PORT = process.env.PORT || 3233;
  const HOST = process.env.HOST;
  if (!fs.existsSync(path.join(DEFAULT_BUILD_DIR, "index.html"))) {
    console.error("Client build not found. Run: npm run build --prefix client");
  }
  const server = createAppServer();
  server.on("error", (err) => {
    const where = HOST ? `${HOST}:${PORT}` : `port ${PORT}`;
    console.error(`Failed to listen on ${where}: ${err.message}`);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    console.log(`🚀 bituniverse server listening on port ${PORT}`);
  });
  const shutdown = createShutdownHandler(server);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, shutdown);
  }
}
