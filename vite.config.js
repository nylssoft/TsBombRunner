import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(__dirname, "src"),
  base: "./",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2021",
    assetsInlineLimit: 0
  },
  server: {
    port: 8080
  }
});
