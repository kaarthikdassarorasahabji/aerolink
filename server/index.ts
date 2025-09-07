import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import { createSession, getStatus, joinSession } from "./routes/sessions";
import { assistantChat, moderateMessage, suggestReplies, summarizeFile, summarizeText, translateText } from "./routes/ai";
import rateLimit from "express-rate-limit";

export async function createServer() {
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Health
  app.get("/health", (_req, res) => res.json({ ok: true }));

  // Security: basic rate limiting
  const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });
  const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
  app.use("/api/sessions", apiLimiter);
  app.use("/api/ai", aiLimiter);

  // Example API routes
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  app.get("/api/demo", handleDemo);

  // Sessions
  app.post("/api/sessions", createSession);
  app.post("/api/sessions/:code/join", joinSession);
  app.get("/api/sessions/:code/status", getStatus);

  // AI
  app.post("/api/ai/coach", require("./routes/ai").coachHint);
  app.post("/api/ai/suggest-replies", suggestReplies);
  app.post("/api/ai/moderate", moderateMessage);
  app.post("/api/ai/assistant", assistantChat);
  app.post("/api/ai/assistant-stream", (await import("./routes/ai")).assistantStream as any);
  app.post("/api/ai/translate", translateText);
  app.post("/api/ai/summarize-text", summarizeText);
  app.post("/api/ai/summarize-file", ...summarizeFile);

  return app;
}
