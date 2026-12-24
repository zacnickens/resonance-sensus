// Typed client for the local Resonance Sensus AI sidecar (Kuzu + Ollama).
// Never calls external cloud endpoints.

export const API_BASE = "http://localhost:8765";

export type SidecarHealth = {
  ok: boolean;
  service?: string;
  db?: string;
  ollama_host?: string;
  ollama_reachable?: boolean;
  model_preferred?: string;
  model_resolved?: string | null;
};

export type AskCitation = {
  n: number;
  id: string;
  anchor: string | null;
  kind: "verse" | "fragment";
  label: string;
  text: string;
};

export type AskResult = {
  answer: string;
  citations: AskCitation[];
  invalid_citations: number[];
  model: string;
  context_entries: number;
};

export type SidecarSearchResponse = {
  tokens: string[];
  verses: { anchor: string; translation: string; text: string; score: number }[];
  fragments: { id: string; label: string; text: string; score: number }[];
};

export async function fetchSidecarHealth(): Promise<SidecarHealth> {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as SidecarHealth;
}

export async function askSidecar(question: string, focus: string | null): Promise<AskResult> {
  const res = await fetch(`${API_BASE}/api/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, focus }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as AskResult & { error?: string };
  if (data.error) throw new Error(data.error);
  return data;
}

export async function searchSidecar(query: string, limit = 12): Promise<SidecarSearchResponse> {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(`${API_BASE}/api/search?${params.toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as SidecarSearchResponse;
}
