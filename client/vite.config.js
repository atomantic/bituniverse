import { fileURLToPath } from "node:url";
import { defineConfig, transformWithOxc } from "vite";
import react from "@vitejs/plugin-react";

// The source uses JSX inside .js files; compile those as JSX before the React plugin runs.
const srcDir = fileURLToPath(new URL("./src/", import.meta.url));

const jsxInJs = {
  name: "jsx-in-js",
  enforce: "pre",
  transform: (code, id) =>
    id.startsWith(srcDir) && id.split("?")[0].endsWith(".js")
      ? transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" } })
      : null,
};

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [jsxInJs, react({ include: /\.(js|jsx)$/ })],
  server: {
    port: 3218,
    // Vite rejects requests whose Host header it does not recognise; allow the
    // Tailscale MagicDNS names the dev server is opened from.
    allowedHosts: [".ts.net"],
    // Forward API calls to the Express server during development.
    proxy: { "/api": "http://localhost:3233" },
  },
  build: { outDir: "build", sourcemap: false },
  test: { environment: "node", include: ["src/**/*.{test,spec}.{js,jsx}"], globals: true },
});
