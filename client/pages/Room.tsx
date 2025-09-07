import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { apiUrl, wsUrl } from "@/lib/env";

type ChatItem =
  | {
      id: string;
      kind: "text";
      from: "me" | "peer" | "ai";
      text: string;
      t: number;
    }
  | {
      id: string;
      kind: "file";
      from: "me" | "peer";
      name: string;
      size: number;
      mime: string;
      url: string;
      t: number;
    };

type Suggestion = string;

type AssistantItem = {
  id: string;
  role: "user" | "ai";
  text: string;
  t: number;
};

const CHUNK_SIZE = 1024 * 1024; // 1MB for faster transfers

// Use configurable WS URL (falls back to same-origin)
function wsURL(path: string) {
  return wsUrl(path);
}

function useQuery() {
  return new URLSearchParams(useLocation().search);
}

export default function Room() {
  const { code } = useParams<{ code: string }>();
  const query = useQuery();
  const navigate = useNavigate();
  const initiator = query.get("initiator") === "1";

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const enc = useMemo(() => new TextEncoder(), []);

  const [connected, setConnected] = useState(false);
  const [input, setInput] = useState("");
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [coachOn, setCoachOn] = useState(true);
  const [coachHint, setCoachHint] = useState("");
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<number>(0);
  const [recvProgress, setRecvProgress] = useState<Record<string, number>>({});
  const receiverBuffers = useRef<
    Record<
      string,
      {
        chunks: string[];
        total: number;
        name: string;
        size: number;
        mime: string;
      }
    >
  >({});
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantLoading, setAssistantLoading] = useState(false);
  const assistantAbortRef = useRef<AbortController | null>(null);
  const [assistantThread, setAssistantThread] = useState<AssistantItem[]>([]);
  const [useDocContext, setUseDocContext] = useState(true);
  const lastDocRef = useRef<string | null>(null);
  const [showAssistant, setShowAssistant] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [autoTranslate, setAutoTranslate] = useState<boolean>(true);
  const [targetLang, setTargetLang] = useState<string>("en");
  const [moderationOn, setModerationOn] = useState<boolean>(true);

  async function deriveKey(pin: string) {
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(pin),
      { name: "PBKDF2" },
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: enc.encode("aerolink-v1"),
        iterations: 120000,
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async function encryptObj(obj: any): Promise<string> {
    const key = keyRef.current!;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = enc.encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(ct)));
    const ivb64 = btoa(String.fromCharCode(...iv));
    return `${ivb64}.${b64}`;
  }

  async function decryptObj(str: string): Promise<any> {
    const [ivb64, b64] = str.split(".");
    const iv = Uint8Array.from(atob(ivb64), (c) => c.charCodeAt(0));
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      keyRef.current!,
      data,
    );
    return JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
  }

  useEffect(() => {
    if (!code || !/^[0-9]{6}$/.test(code)) {
      navigate("/");
      return;
    }

    // Derive E2E key from room code
    deriveKey(code!)
      .then((k) => (keyRef.current = k))
      .catch(() => {});

    const ws = new WebSocket(
      wsURL(`/ws?code=${code}&role=${initiator ? "host" : "guest"}`),
    );
    wsRef.current = ws;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pcRef.current = pc;

    function setupDataChannel(dc: RTCDataChannel) {
      dcRef.current = dc;
      // Tune backpressure to reduce stalls
      try {
        dc.bufferedAmountLowThreshold = 2 * 1024 * 1024;
      } catch {}
      dc.onopen = () => setConnected(true);
      dc.onclose = () => setConnected(false);
      dc.onmessage = async (ev) => {
        try {
          let data: any = null;
          if (typeof ev.data === "string") {
            try {
              data = await decryptObj(ev.data);
            } catch {
              try {
                data = JSON.parse(ev.data as string);
              } catch {
                data = null;
              }
            }
          }
          if (!data) return;
          if (data.kind === "text") {
            const item: ChatItem = {
              id: crypto.randomUUID(),
              kind: "text",
              from: "peer",
              text: data.text,
              t: Date.now(),
            };
            setChat((c) => [...c, item]);
            try {
              const r = await fetch(apiUrl("/api/ai/suggest-replies"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: data.text }),
              });
              const js = await r.json();
              if (js?.suggestions) setSuggestions(js.suggestions);
            } catch {}
            try {
              const payload = {
                messages: [
                  ...chat
                    .slice(-8)
                    .map((m) => ({ from: m.from, text: (m as any).text })),
                  { from: "peer", text: data.text },
                ],
              };
              const r2 = await fetch(apiUrl("/api/ai/coach"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              });
              const j2 = await r2.json();
              if (j2?.hint) setCoachHint(j2.hint);
              if (j2?.replies) setSuggestions(j2.replies);
            } catch {}
          }
          if (data.kind === "file-meta") {
            receiverBuffers.current[data.id] = {
              chunks: [],
              total: data.total,
              name: data.name,
              size: data.size,
              mime: data.mime,
            };
            setRecvProgress((p) => ({ ...p, [data.id]: 0 }));
          }
          if (data.kind === "file-chunk") {
            const buf = receiverBuffers.current[data.id];
            if (!buf) return;
            buf.chunks[data.index] = data.chunk;
            const received = buf.chunks.filter(Boolean).length;
            setRecvProgress((p) => ({
              ...p,
              [data.id]: Math.floor((received / buf.total) * 100),
            }));
            if (received === buf.total) {
              const binary = Uint8Array.from(atob(buf.chunks.join("")), (c) =>
                c.charCodeAt(0),
              );
              const blob = new Blob([binary], { type: buf.mime });
              const url = URL.createObjectURL(blob);
              const item: ChatItem = {
                id: crypto.randomUUID(),
                kind: "file",
                from: "peer",
                name: buf.name,
                size: buf.size,
                mime: buf.mime,
                url,
                t: Date.now(),
              };
              setChat((c) => [...c, item]);
              if (/pdf|text|word/.test(buf.mime)) {
                try {
                  const fd = new FormData();
                  fd.append("file", blob, buf.name);
                  const r = await fetch(apiUrl("/api/ai/summarize-file"), {
                    method: "POST",
                    body: fd,
                  });
                  let js: any = null;
                  try { js = await r.json(); } catch {}
                  if (!r.ok) {
                    const msg = js?.error || `HTTP ${r.status}`;
                    setAssistantThread((th) => [
                      ...th,
                      { id: crypto.randomUUID(), role: "ai", text: `Document summary failed: ${msg}`, t: Date.now() },
                    ]);
                  } else {
                    if (js?.extracted) lastDocRef.current = js.extracted as string;
                    if (js?.summary) {
                      setAssistantThread((th) => [
                        ...th,
                        { id: crypto.randomUUID(), role: "ai", text: `Document summary:\n\n${js.summary}`, t: Date.now() },
                      ]);
                    }
                  }
                } catch (err: any) {
                  setAssistantThread((th) => [
                    ...th,
                    { id: crypto.randomUUID(), role: "ai", text: `Document summary failed: ${err?.message || err}`, t: Date.now() },
                  ]);
                }
              }
              delete receiverBuffers.current[data.id];
            }
          }
        } catch {}
      };
    }

    if (initiator) {
      const dc = pc.createDataChannel("data", { ordered: false });
      setupDataChannel(dc);
    } else {
      pc.ondatachannel = (e) => {
        // Ensure same perf tuning for callee
        try {
          e.channel.bufferedAmountLowThreshold = 2 * 1024 * 1024;
        } catch {}
        setupDataChannel(e.channel);
      };
    }

    const candidateQueue = { current: [] as string[] };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const payload = JSON.stringify({
          type: "signal",
          data: { type: "candidate", candidate: e.candidate },
        });
        const wsNow = wsRef.current;
        if (wsNow && wsNow.readyState === WebSocket.OPEN) {
          try {
            wsNow.send(payload);
          } catch {}
        } else {
          candidateQueue.current.push(payload);
        }
      }
    };

    ws.onopen = () => {
      // flush any queued ICE candidates or other messages
      try {
        for (const msg of candidateQueue.current) {
          ws.send(msg);
        }
      } catch {}
      candidateQueue.current = [];
    };

    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "status" && msg.status === "ready" && initiator) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          const payload = JSON.stringify({
            type: "signal",
            data: { type: "offer", sdp: pc.localDescription },
          });
          const wsNow = wsRef.current;
          if (wsNow && wsNow.readyState === WebSocket.OPEN) {
            try {
              wsNow.send(payload);
            } catch {}
          } else {
            candidateQueue.current.push(payload);
          }
          return;
        }
        if (msg.type !== "signal" || !msg.data) return;
        const data = msg.data;
        if (data.type === "offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          const payload = JSON.stringify({
            type: "signal",
            data: { type: "answer", sdp: pc.localDescription },
          });
          const wsNow = wsRef.current;
          if (wsNow && wsNow.readyState === WebSocket.OPEN) {
            try {
              wsNow.send(payload);
            } catch {}
          } else {
            candidateQueue.current.push(payload);
          }
        } else if (data.type === "answer") {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        } else if (data.type === "candidate") {
          try {
            await pc.addIceCandidate(data.candidate);
          } catch {}
        }
      } catch {}
    };

    // Create offer only after both peers are ready (server sends status: ready)

    return () => {
      try {
        ws.close();
      } catch {}
      try {
        pc.close();
      } catch {}
    };
  }, [code, initiator, navigate]);

  const sendText = async (text: string) => {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== "open" || !text.trim()) return;
    const item: ChatItem = {
      id: crypto.randomUUID(),
      kind: "text",
      from: "me",
      text,
      t: Date.now(),
    };
    setChat((c) => [...c, item]);
    setSuggestions([]);
    const payload = await encryptObj({ kind: "text", text });
    dc.send(payload);
    setInput("");
  };

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const dc = dcRef.current;
    if (!file || !dc || dc.readyState !== "open") return;
    if (file.size > 200 * 1024 * 1024) {
      alert("Max file size is 200MB");
      return;
    }
    const array = new Uint8Array(await file.arrayBuffer());
    const total = Math.ceil(array.length / CHUNK_SIZE);
    const id = crypto.randomUUID();
    setSending(true);
    setSendProgress(0);
    dc.send(
      await encryptObj({
        kind: "file-meta",
        id,
        name: file.name,
        size: file.size,
        mime: file.type,
        total,
      }),
    );
    const HIGH_WATER = 8 * 1024 * 1024; // 8MB
    for (let i = 0; i < total; i++) {
      // Backpressure: wait if bufferedAmount too high
      while (dc.bufferedAmount > HIGH_WATER) {
        await new Promise<void>((resolve) => {
          const handler = () => {
            dc.removeEventListener("bufferedamountlow", handler as any);
            resolve();
          };
          dc.addEventListener("bufferedamountlow", handler as any, {
            once: true,
          });
        });
      }
      const chunk = array.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const b64 = btoa(String.fromCharCode(...chunk));
      dc.send(
        await encryptObj({
          kind: "file-chunk",
          id,
          index: i,
          total,
          chunk: b64,
        }),
      );
      setSendProgress(Math.floor(((i + 1) / total) * 100));
    }
    setSending(false);
    setChat((c) => [
      ...c,
      {
        id: crypto.randomUUID(),
        kind: "file",
        from: "me",
        name: file.name,
        size: file.size,
        mime: file.type,
        url: URL.createObjectURL(new Blob([array], { type: file.type })),
        t: Date.now(),
      },
    ]);
  };

  const timeFmt = (t: number) =>
    new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const chatView = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <div className="text-sm text-muted-foreground">Room</div>
          <div className="font-semibold tracking-widest font-mono">{code}</div>
        </div>
        <div
          className={`text-sm ${connected ? "text-green-600" : "text-red-600"}`}
        >
          {connected ? "Connected" : "Connecting…"}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {chat
          .filter((m) => m.from !== "ai")
          .map((m) => (
            <div
              key={m.id}
              className={`max-w-xl ${m.from === "me" ? "ml-auto text-right" : ""}`}
            >
              {m.kind === "text" ? (
                <div
                  className={`inline-block rounded-2xl px-4 py-2 shadow ${m.from === "me" ? "bg-indigo-600 text-white" : "bg-muted"}`}
                >
                  <div className="whitespace-pre-wrap text-sm">{m.text}</div>
                </div>
              ) : (
                <div className="inline-block rounded-2xl px-4 py-2 shadow bg-muted">
                  <a
                    href={m.url}
                    download={m.name}
                    className="font-medium hover:underline"
                  >
                    {m.name}
                  </a>
                  <div className="text-xs text-muted-foreground">
                    {(m.size / 1024).toFixed(1)} KB • {timeFmt(m.t)}
                  </div>
                </div>
              )}
            </div>
          ))}
        {Object.entries(recvProgress).map(([id, p]) => (
          <div key={id} className="max-w-xl">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500"
                style={{ width: `${p}%` }}
              />
            </div>
          </div>
        ))}
        {sending && (
          <div className="max-w-xl ml-auto">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500"
                style={{ width: `${sendProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>
      <div className="border-t p-3">
        {sendError && (
          <div className="mb-2 text-sm text-red-500">{sendError}</div>
        )}
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => sendText(s)}
                className="text-xs rounded-full border px-3 py-1 hover:bg-muted"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") sendText(input);
            }}
            placeholder="Type a message"
            className="flex-1 rounded-xl border bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <label className="cursor-pointer rounded-xl border px-3 py-2 hover:bg-muted">
            <input type="file" onChange={onFileChange} className="hidden" />
            Send file
          </label>
          <button
            onClick={() => sendText(input)}
            className="rounded-xl bg-foreground text-background px-5 py-3 font-medium hover:opacity-90"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );

  const assistantView = (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {assistantThread.length === 0 && (
          <div className="text-sm text-muted-foreground">
            Ask Gemini anything. Your assistant messages are private.
          </div>
        )}
        {assistantThread.map((m) => (
          <div
            key={m.id}
            className={`max-w-xl ${m.role === "user" ? "ml-auto text-right" : ""}`}
          >
            <div
              className={`inline-block rounded-2xl px-4 py-2 shadow ${m.role === "user" ? "bg-indigo-600 text-white" : "bg-amber-100 text-amber-900"}`}
            >
              <div className="whitespace-pre-wrap text-sm">{m.text}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t p-3">
        <div className="flex items-center gap-2 mb-2 text-xs text-zinc-500">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={useDocContext}
              onChange={(e) => setUseDocContext(e.target.checked)}
            />{" "}
            Use document context
          </label>
          {lastDocRef.current && (
            <button
              className="underline"
              onClick={() => setAssistantInput("Explain the last document")}
            >
              Ask about document
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={assistantInput}
            onChange={(e) => setAssistantInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") askAssistant();
            }}
            placeholder="Ask the AI assistant (private)"
            className="flex-1 rounded-xl border bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            disabled={assistantLoading}
            onClick={askAssistant}
            className="rounded-xl bg-indigo-600 text-white px-5 py-3 font-medium hover:opacity-95 disabled:opacity-60"
          >
            Ask
          </button>
        </div>
      </div>
    </div>
  );

  async function askAssistant() {
    if (assistantLoading) return;
    if (!assistantInput.trim()) return;
    const question: AssistantItem = {
      id: crypto.randomUUID(),
      role: "user",
      text: assistantInput,
      t: Date.now(),
    };
    setAssistantThread((th) => [...th, question]);
    setAssistantInput("");
    setAssistantLoading(true);
    try {
      const context =
        useDocContext && lastDocRef.current
          ? `\n\nDocument context:\n${lastDocRef.current}`
          : "";
      const messages = [
        ...assistantThread.map((m) => ({
          role: m.role === "user" ? "user" : "model",
          content: m.text,
        })),
        { role: "user" as const, content: question.text + context },
      ];
      try { assistantAbortRef.current?.abort(); } catch {}
      const controller = new AbortController();
      assistantAbortRef.current = controller;
      const res = await fetch(apiUrl("/api/ai/assistant-stream"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
        signal: controller.signal,
      });
      if (!res.body) throw new Error("No stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      const id = crypto.randomUUID();
      setAssistantThread((th) => [
        ...th,
        { id, role: "ai", text: "", t: Date.now() },
      ]);
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setAssistantThread((th) =>
            th.map((m) => (m.id === id ? { ...m, text: acc } : m)),
          );
        }
      } finally {
        try { reader.releaseLock(); } catch {}
      }
    } catch (e: any) {
      setAssistantThread((th) => [
        ...th,
        {
          id: crypto.randomUUID(),
          role: "ai",
          text: `Assistant failed: ${e?.message || e}`,
          t: Date.now(),
        },
      ]);
    }
    setAssistantLoading(false);
  }

  return (
    <div className="min-h-screen">
      {/** Global navbar */}
      <Navbar />
      <main className="max-w-6xl mx-auto w-full grid gap-4 px-4 py-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/")}
              className="rounded-md border border-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-900"
            >
              ← Back
            </button>
            <div className="text-sm text-zinc-400">
              Room{" "}
              <span className="font-mono tracking-widest text-zinc-200">
                {code}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="hidden md:flex items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={autoTranslate}
                onChange={(e) => setAutoTranslate(e.target.checked)}
              />{" "}
              Auto-translate
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
              </select>
            </label>
            <label className="hidden md:flex items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={moderationOn}
                onChange={(e) => setModerationOn(e.target.checked)}
              />{" "}
              Moderation
            </label>
            <button
              onClick={async () => {
                setShowShare((v) => !v);
                if (!qr) {
                  const joinUrl = `${location.origin}/room/${code}?initiator=0`;
                  const QR = await import("qrcode");
                  const dataUrl = await QR.toDataURL(joinUrl, {
                    width: 200,
                    margin: 1,
                  });
                  setQr(dataUrl);
                }
              }}
              className="rounded-md border border-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-900"
            >
              Share
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(code || "");
              }}
              className="rounded-md border border-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-900"
            >
              Copy Code
            </button>
            <label className="hidden md:flex items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={coachOn}
                onChange={(e) => setCoachOn(e.target.checked)}
              />{" "}
              Live coach
            </label>
            <button
              onClick={() => setShowAssistant((v) => !v)}
              className="rounded-md bg-indigo-600 text-white px-3 py-1.5 text-sm"
            >
              {showAssistant ? "Hide AI" : "AI Assistant"}
            </button>
            <div
              className={`text-xs ${connected ? "text-green-500" : "text-red-500"}`}
            >
              {connected ? "Connected" : "Connecting…"}
            </div>
          </div>
        </div>
        {showShare && qr && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 flex items-center gap-4">
            <img src={qr} alt="QR" className="h-24 w-24" />
            <div>
              <div className="text-sm text-zinc-300">
                Scan to join this room
              </div>
              <div className="font-mono text-lg tracking-widest">{code}</div>
            </div>
          </div>
        )}
        {coachHint && (
          <div className="rounded-xl border border-indigo-800/60 bg-indigo-950/40 text-indigo-200 p-3 text-sm">
            💡 {coachHint}
          </div>
        )}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 backdrop-blur supports-[backdrop-filter]:bg-zinc-900/60 shadow-sm min-h-[60vh]">
          {chatView}
        </div>
        {showAssistant && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 backdrop-blur supports-[backdrop-filter]:bg-zinc-900/60 shadow-sm min-h-[40vh]">
            {assistantView}
          </div>
        )}
      </main>
      <footer className="py-6 text-center text-xs text-zinc-400">
        Developed by Kaarthik Dass Arora
      </footer>
    </div>
  );
}
