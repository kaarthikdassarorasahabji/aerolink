import url from "url";
import type { Server as HttpServer } from "http";
import type { Http2Server, Http2SecureServer } from "http2";
import { WebSocketServer } from "ws";
import { sessionManager, type Role } from "./sessions";

interface SignalMessage {
  type: "signal" | "status";
  from?: Role;
  data?: any;
  status?: string;
}

export function setupWebSocket(httpServer: HttpServer | Http2Server | Http2SecureServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  (httpServer as any).on("upgrade", (request: any, socket: any, head: any) => {
    const { pathname, query } = url.parse(request.url || "", true);
    if (pathname !== "/ws") return;
    const code = String((query as any).code || "");
    const role = String((query as any).role || "") as Role;
    if (!/^[0-9]{6}$/.test(code) || (role !== "host" && role !== "guest")) {
      socket.destroy();
      return;
    }
    const joined = sessionManager.join(code);
    if (!joined.ok) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      sessionManager.attachSocket(code, role, ws as any);

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as SignalMessage;
          if (msg.type === "signal" && msg.data) {
            const session = sessionManager.get(code);
            if (!session) return;
            const target = role === "host" ? session.sockets.guest : session.sockets.host;
            if (target && (target as any).readyState === (ws as any).OPEN) {
              (target as any).send(
                JSON.stringify({ type: "signal", from: role, data: msg.data } satisfies SignalMessage)
              );
            }
          }
        } catch {}
      });

      ws.on("close", () => {
        sessionManager.detachSocket(code, role);
      });

      // Notify both sides when ready
      const session = sessionManager.get(code);
      const both = session && session.sockets.host && session.sockets.guest;
      if (both) {
        try {
          (session!.sockets.host as any)!.send(JSON.stringify({ type: "status", status: "ready" } as SignalMessage));
        } catch {}
        try {
          (session!.sockets.guest as any)!.send(JSON.stringify({ type: "status", status: "ready" } as SignalMessage));
        } catch {}
      }
    });
  });
}
