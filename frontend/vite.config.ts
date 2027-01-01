import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const certDir = resolve(__dirname, "certs");
const https = {
  cert: readFileSync(resolve(certDir, "localhost.pem")),
  key: readFileSync(resolve(certDir, "localhost-key.pem"))
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    https,
    proxy: { "/api": "http://127.0.0.1:3001" }
  },
  preview: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    https,
    proxy: { "/api": "http://127.0.0.1:3001" }
  }
});
