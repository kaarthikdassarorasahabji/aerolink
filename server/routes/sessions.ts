import { RequestHandler } from "express";
import { sessionManager } from "../sessions";

export const createSession: RequestHandler = (_req, res) => {
  const s = sessionManager.create();
  res.json({ code: s.code, expiresAt: s.expiresAt });
};

export const joinSession: RequestHandler = (req, res) => {
  const code = String(req.params.code || "");
  const j = sessionManager.join(code);
  if (!j.ok) return res.status(400).json({ ok: false, reason: j.reason });
  res.json({ ok: true, expiresAt: j.session!.expiresAt });
};

export const getStatus: RequestHandler = (req, res) => {
  const code = String(req.params.code || "");
  const st = sessionManager.status(code);
  res.json(st);
};
