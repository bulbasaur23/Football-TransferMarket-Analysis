import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true, // always the same address, so it can be written in the README
    proxy: { "/api": "http://127.0.0.1:8000" }, // the Python backend
  },
  test: {
    environment: "happy-dom",
    setupFiles: "src/tests/setup.js",
    unstubGlobals: true,
  },
});
