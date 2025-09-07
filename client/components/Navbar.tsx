import { NavLink, useNavigate } from "react-router-dom";

export default function Navbar() {
  const navigate = useNavigate();
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `relative px-3 py-2 text-sm transition-colors ${
      isActive ? "text-white" : "text-zinc-300 hover:text-white"
    }`;

  return (
    <nav className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/70 backdrop-blur supports-[backdrop-filter]:bg-zinc-950/60">
      <div className="max-w-6xl mx-auto h-14 px-4 flex items-center justify-between">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 group">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-[0_0_20px_#6d28d9]" />
          <div className="font-semibold tracking-tight text-zinc-100 group-hover:text-white">AeroLink</div>
        </button>
        <div className="flex items-center gap-1">
          <NavLink to="/" className={linkClass}>
            Home
            <span className="absolute left-3 right-3 bottom-1 h-px bg-gradient-to-r from-transparent via-zinc-500 to-transparent" />
          </NavLink>
          <NavLink to="/usage" className={linkClass}>
            Usage
            <span className="absolute left-3 right-3 bottom-1 h-px bg-gradient-to-r from-transparent via-zinc-500 to-transparent" />
          </NavLink>
        </div>
        <div className="hidden sm:flex items-center gap-3">
          <span className="text-xs text-zinc-400">Developed by Kaarthik Dass Arora</span>
        </div>
      </div>
    </nav>
  );
}
