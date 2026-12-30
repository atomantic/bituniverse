import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, transformWithOxc } from "vite";

// The source uses JSX inside .js files; compile those as JSX before OXC's own pass.
const srcDir = fileURLToPath(new URL("./src/", import.meta.url));

const fontNotices = {
  name: "font-license-notices",
  generateBundle() {
    for (const notice of ["OFL-inter.txt", "OFL-space-grotesk.txt"]) {
      this.emitFile({
        type: "asset",
        fileName: `assets/fonts/${notice}`,
        source: readFileSync(new URL(`./src/assets/fonts/${notice}`, import.meta.url)),
      });
    }
  },
};

const jsxInJs = {
  name: "jsx-in-js",
  enforce: "pre",
  transform: (code, id) =>
    id.startsWith(srcDir) && id.split("?")[0].endsWith(".js")
      ? transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" } })
      : null,
};

export default defineConfig(({ command, mode }) => {
  // Keep React's runtime independent of NODE_ENV inherited from the caller.
  if (command === "build") {
    process.env.NODE_ENV = "production";
  } else if (mode === "test") {
    process.env.NODE_ENV = "test";
  }

  return {
    base: process.env.VITE_BASE_PATH || "/",
    plugins: [jsxInJs, fontNotices],
    oxc: {
      jsx: { runtime: "automatic" },
    },
    optimizeDeps: {
      include: ["react", "react-dom", "react/jsx-dev-runtime", "react/jsx-runtime"],
      rolldownOptions: {
        // The dependency scanner skips jsxInJs, so it needs its own .js loader.
        moduleTypes: { ".js": "jsx" },
        transform: { jsx: { runtime: "automatic" } },
      },
    },
    server: {
      port: 3218,
      // Vite rejects requests whose Host header it does not recognise; allow the
      // Tailscale MagicDNS names the dev server is opened from.
      allowedHosts: [".ts.net"],
    },
    build: { outDir: "build", sourcemap: false },
    test: {
      environment: "node",
      include: ["src/**/*.{test,spec}.{js,jsx}"],
      globals: true,
      server: { deps: { inline: [/@react-three/] } },
    },
  };
});
