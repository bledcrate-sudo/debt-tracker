import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

// The iPhone app's own copy of the UI (the dashboard, bundled into the IPA so
// it opens without internet). `npm run build:mobile` writes mobile/dist,
// which capacitor.config.ts packages. VITE_API_BASE is the server it talks to.
const repo = path.resolve(__dirname, "..");

export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^next-auth\/react$/, replacement: path.resolve(__dirname, "src/next-auth-react.ts") },
      { find: /^@\//, replacement: repo + "/" },
    ],
  },
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [path.join(repo, "app/dashboard/**/*.tsx"), path.join(__dirname, "src/**/*.tsx"), path.join(__dirname, "index.html")],
          theme: { extend: {} },
          plugins: [],
        }),
        autoprefixer(),
      ],
    },
  },
  build: { outDir: "dist", emptyOutDir: true, target: "safari14" },
  server: { port: 5173, host: "0.0.0.0" },
});
