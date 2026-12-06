import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  envDir: "..", // read VITE_* variables from the root .env (only VITE_-prefixed ones reach the browser)
  server: {
    port: 5173,
    proxy: { "/api": process.env.BACKEND_URL || "http://localhost:4000" },
  },
});
