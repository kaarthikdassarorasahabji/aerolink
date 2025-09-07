import { useNavigate } from "react-router-dom";
import { useState } from "react";
import Navbar from "@/components/Navbar";
import { apiUrl } from "@/lib/env";

function isValidCode(code: string) {
  return /^[0-9]{6}$/.test(code);
}

export default function Home() {
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    try {
      setCreating(true);
      setError(null);
      const res = await fetch(apiUrl("/api/sessions"), { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to create session");
      navigate(`/room/${data.code}?initiator=1`);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidCode(joinCode)) {
      setError("Enter a valid 6-digit code");
      return;
    }
    const res = await fetch(apiUrl(`/api/sessions/${joinCode}/join`), {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setError(
        data?.reason === "expired" ? "Session expired" : "Cannot join session",
      );
      return;
    }
    navigate(`/room/${joinCode}?initiator=0`);
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(800px_400px_at_10%_-10%,hsl(260_80%_16%),transparent_60%),radial-gradient(700px_350px_at_90%_-10%,hsl(290_70%_18%),transparent_60%)] from-black to-black">
      <div className="max-w-5xl mx-auto px-6 py-16">
        <Navbar />

        <main className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-10 items-stretch">
          <section className="rounded-2xl p-8 bg-zinc-900/70 backdrop-blur supports-[backdrop-filter]:bg-zinc-900/60 border border-zinc-800 shadow-sm">
            <h2 className="text-xl font-semibold">Create Room</h2>
            <p className="text-muted-foreground mt-2">
              Generate a 6-digit code and share it. Room auto-expires in 5
              minutes.
            </p>
            <button
              onClick={handleCreate}
              disabled={creating}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white px-5 py-3 font-medium shadow hover:opacity-95 disabled:opacity-60"
            >
              {creating ? "Creating…" : "Create Room"}
            </button>
            {error && <p className="text-destructive mt-4">{error}</p>}
            <ul className="mt-8 text-sm text-muted-foreground space-y-2">
              <li>• Peer-to-peer via WebRTC</li>
              <li>• Chat and send files up to 200MB</li>
              <li>• AI smart replies and file summaries</li>
            </ul>
          </section>

          <section className="rounded-2xl p-8 bg-zinc-900/70 backdrop-blur supports-[backdrop-filter]:bg-zinc-900/60 border border-zinc-800 shadow-sm">
            <h2 className="text-xl font-semibold">Join Room</h2>
            <p className="text-muted-foreground mt-2">
              Enter the 6-digit code you received to join instantly.
            </p>
            <form onSubmit={handleJoin} className="mt-6">
              <div className="flex items-center gap-3">
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="123456"
                  className="flex-1 rounded-xl border bg-background px-4 py-3 text-lg tracking-widest text-center font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-foreground text-background px-5 py-3 font-medium hover:opacity-90"
                >
                  Join
                </button>
              </div>
              {error && <p className="text-destructive mt-4">{error}</p>}
            </form>

            <div className="mt-10 rounded-xl border p-4">
              <h3 className="font-medium">What you get</h3>
              <ul className="mt-2 text-sm text-muted-foreground space-y-1">
                <li>– End-to-end peer connection</li>
                <li>– Google STUN: stun.l.google.com:19302</li>
                <li>– AI Assistant tab (Gemini)</li>
              </ul>
            </div>
          </section>
        </main>
        <footer className="mt-16 text-center text-xs text-muted-foreground">
          Developed by Kaarthik Dass Arora
        </footer>
      </div>
    </div>
  );
}
