import { WebSocket } from "ws";

export type Role = "host" | "guest";

export interface Session {
  code: string;
  createdAt: number;
  expiresAt: number;
  sockets: Partial<Record<Role, WebSocket>>;
}

export class SessionManager {
  private sessions = new Map<string, Session>();
  private ttlMs: number;
  private cleanupTimer: NodeJS.Timeout;

  constructor(ttlMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs;
    this.cleanupTimer = setInterval(() => this.cleanupExpired(), 30 * 1000);
  }

  stop() {
    clearInterval(this.cleanupTimer);
  }

  generateCode(): string {
    let code = "";
    for (let i = 0; i < 6; i++) code += Math.floor(Math.random() * 10);
    return code;
  }

  create(): Session {
    let code = this.generateCode();
    while (this.sessions.has(code)) code = this.generateCode();
    const now = Date.now();
    const session: Session = {
      code,
      createdAt: now,
      expiresAt: now + this.ttlMs,
      sockets: {},
    };
    this.sessions.set(code, session);
    return session;
  }

  get(code: string): Session | undefined {
    const s = this.sessions.get(code);
    if (!s) return undefined;
    if (Date.now() > s.expiresAt) {
      this.delete(code);
      return undefined;
    }
    return s;
  }

  join(code: string): { ok: boolean; reason?: string; session?: Session } {
    const s = this.get(code);
    if (!s) return { ok: false, reason: "not_found" };
    if (Date.now() > s.expiresAt) return { ok: false, reason: "expired" };
    const connected = Number(!!s.sockets.host) + Number(!!s.sockets.guest);
    if (connected >= 2) return { ok: false, reason: "full" };
    return { ok: true, session: s };
  }

  attachSocket(code: string, role: Role, ws: WebSocket): boolean {
    const s = this.get(code);
    if (!s) return false;
    s.sockets[role] = ws;
    return true;
  }

  detachSocket(code: string, role: Role): void {
    const s = this.sessions.get(code);
    if (!s) return;
    delete s.sockets[role];
    const connected = Number(!!s.sockets.host) + Number(!!s.sockets.guest);
    if (connected === 0) this.delete(code);
  }

  delete(code: string): void {
    const s = this.sessions.get(code);
    if (s) {
      try { s.sockets.host?.close(); } catch {}
      try { s.sockets.guest?.close(); } catch {}
    }
    this.sessions.delete(code);
  }

  cleanupExpired(): void {
    const now = Date.now();
    for (const [code, s] of this.sessions.entries()) {
      if (now > s.expiresAt) this.delete(code);
    }
  }

  status(code: string): { exists: boolean; expiresAt?: number; participants?: number } {
    const s = this.get(code);
    if (!s) return { exists: false };
    const participants = Number(!!s.sockets.host) + Number(!!s.sockets.guest);
    return { exists: true, expiresAt: s.expiresAt, participants };
  }
}

export const sessionManager = new SessionManager();
