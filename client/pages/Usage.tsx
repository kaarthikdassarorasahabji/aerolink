import Navbar from "@/components/Navbar";

export default function Usage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-950 to-black text-zinc-100">
      <div className="max-w-4xl mx-auto px-6 py-12">
        <Navbar />
        <div className="mt-8">
          <h1 className="text-2xl font-bold">AeroLink — How it works</h1>
          <p className="text-sm text-zinc-400 mt-1">Quick guide to get you started</p>
        </div>

        <section className="mt-10 space-y-6">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h2 className="text-lg font-semibold">1) Create or Join a Room</h2>
            <ul className="mt-2 list-disc pl-6 text-zinc-300 text-sm space-y-1">
              <li>On Home, click "Create Room" — you’ll get a 6‑digit code.</li>
              <li>Share the code or QR with your peer. They enter it to join.</li>
              <li>Rooms auto-expire in 5 minutes for safety.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h2 className="text-lg font-semibold">2) Chat and Share Files</h2>
            <ul className="mt-2 list-disc pl-6 text-zinc-300 text-sm space-y-1">
              <li>Once connected, type messages and press Enter to send.</li>
              <li>Send files up to 200MB. Progress bars show transfer status.</li>
              <li>PDF/DOC/TXT files are summarized by AI automatically.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h2 className="text-lg font-semibold">3) AI Assistant</h2>
            <ul className="mt-2 list-disc pl-6 text-zinc-300 text-sm space-y-1">
              <li>Toggle "AI Assistant" in the room header.</li>
              <li>Ask questions or get quick reply suggestions for messages.</li>
              <li>Requires a valid GEMINI_API_KEY on the server.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h2 className="text-lg font-semibold">Security & Privacy</h2>
            <ul className="mt-2 list-disc pl-6 text-zinc-300 text-sm space-y-1">
              <li>Peer‑to‑peer via WebRTC; signaling uses a secure WebSocket.</li>
              <li>Optional end‑to‑end encryption (AES‑GCM) derived from the 6‑digit code.</li>
              <li>Sessions and sockets are stored in-memory and expire automatically.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
            <h2 className="text-lg font-semibold">Tips</h2>
            <ul className="mt-2 list-disc pl-6 text-zinc-300 text-sm space-y-1">
              <li>Use a stable connection; keep the tab focused during large transfers.</li>
              <li>Use modern browsers (Chrome, Edge, Firefox). HTTPS is required.</li>
              <li>If a connection stalls, leave and rejoin with a new code.</li>
            </ul>
          </div>
        </section>

        <footer className="mt-12 text-center text-xs text-zinc-400">Developed by Kaarthik Dass Arora</footer>
      </div>
    </div>
  );
}
