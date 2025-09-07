import { defineConfig, Plugin } from "vite";
import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { setupWebSocket } from "./server/websocket";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    fs: {
      allow: ["./client", "./shared"],
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "server/**"],
    },
  },
  build: {
    outDir: "dist/spa",
  },
  plugins: [react(), expressPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client"),
      "@shared": path.resolve(__dirname, "./shared"),
      // Node core polyfills for browser
      stream: "stream-browserify",
      buffer: "buffer",
      crypto: "crypto-browserify",
      util: "util/",
      assert: "assert/",
      process: "process/browser",
    },
  },
  optimizeDeps: {
    include: ["simple-peer", "randombytes", "stream", "buffer", "crypto-browserify"],
  },
  define: {
    global: "globalThis",
    'process.env': {},
  },
}));

function expressPlugin(): Plugin {
  return {
    name: "express-plugin",
    apply: "serve", // Only apply during development (serve mode)
    async configureServer(server) {
      const { createServer } = await import("./server/index.ts");
      const app = await createServer();

      // Add Express app as middleware to Vite dev server
      server.middlewares.use(app);

      // Attach WebSocket upgrade handler
      if (server.httpServer) {
        setupWebSocket(server.httpServer);
      }
    },
  };
}
