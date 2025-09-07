export const API_BASE_URL = (import.meta as any).env?.VITE_API_BASE_URL || "";

export function apiUrl(path: string) {
  if (!path.startsWith("/")) path = "/" + path;
  return `${API_BASE_URL}${path}`;
}

export function wsUrl(path: string) {
  if (!path.startsWith("/")) path = "/" + path;
  const base = (import.meta as any).env?.VITE_WS_BASE_URL as string | undefined;
  if (base && /^(wss?:)?\/\//.test(base)) {
    return `${base}${path}`;
  }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}${path}`;
}
