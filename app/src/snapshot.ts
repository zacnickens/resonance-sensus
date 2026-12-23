// Snapshot loader + in-memory index (P1: static files, no server).
// P2 replaces this with the sidecar API; the types below become the OpenAPI contract.

export type Anchor = { id: string; book: string; chapter: number; verse: number };

export type Verse = {
  id: string;
  translation: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
  anchor_id: string;
};

export type Provenance = {
  source: string;
  method: "curated" | "computed" | "inferred";
  confidence: number;
  evidence: string;
};

export type Edge = { src: string; dst: string; type: string; provenance: Provenance };

export type Fragment = {
  id: string;
  work: string;
  label: string;
  group?: string;
  order?: number;
  father?: string;
  text: string;
};

export type Work = {
  id: string;
  short?: string;
  title: string;
  author: string;
  era: string;
  lang: string;
  license: string;
};

export type Meta = {
  generated_at: string;
  counts: Record<string, number>;
  translations: string[];
  edge_types: Record<string, number>;
};

export type Snapshot = {
  anchors: Anchor[];
  anchorsById: Map<string, Anchor>;
  versesByAnchor: Map<string, Verse[]>;
  edges: Edge[];
  edgesByNode: Map<string, Edge[]>;
  fragments: Fragment[];
  fragmentsById: Map<string, Fragment>;
  fragmentsByAnchor: Map<string, Fragment[]>;
  fragmentsByWork: Map<string, Fragment[]>;
  works: Work[];
  books: string[];
  meta: Meta;
};

async function loadJsonl<T>(name: string): Promise<T[]> {
  const res = await fetch(`/snapshot/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  return text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as T);
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Chapter/section group of a fragment; derived for catena if not stored. */
export function fragmentGroup(f: Fragment): string {
  if (f.group) return f.group;
  const parts = f.id.split(".");
  if (f.id.startsWith("catena.") && parts.length >= 4) {
    const gospel = parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
    return `${gospel} ${parts[2]}`;
  }
  return "Other";
}

export async function loadSnapshot(): Promise<Snapshot> {
  const [anchors, verses, edges, fragments, works, meta] = await Promise.all([
    loadJsonl<Anchor>("anchors.jsonl"),
    loadJsonl<Verse>("verses.jsonl"),
    loadJsonl<Edge>("edges.jsonl"),
    loadJsonl<Fragment>("fragments.jsonl"),
    loadJsonl<Work>("works.jsonl"),
    fetch("/snapshot/meta.json").then((r) => r.json() as Promise<Meta>),
  ]);

  const anchorsById = new Map(anchors.map((a) => [a.id, a]));

  const versesByAnchor = new Map<string, Verse[]>();
  for (const v of verses) push(versesByAnchor, v.anchor_id, v);

  // Every edge is indexed under BOTH endpoints (anchor or fragment).
  const edgesByNode = new Map<string, Edge[]>();
  for (const e of edges) {
    push(edgesByNode, e.src, e);
    if (e.dst !== e.src) push(edgesByNode, e.dst, e);
  }

  const fragmentsById = new Map(fragments.map((f) => [f.id, f]));
  const fragmentsByAnchor = new Map<string, Fragment[]>();
  for (const e of edges) {
    if (e.type !== "COMMENTS_ON" && e.type !== "WORK_QUOTES") continue;
    const frag = fragmentsById.get(e.src);
    if (frag && e.dst.startsWith("cf:")) push(fragmentsByAnchor, e.dst, frag);
  }

  const fragmentsByWork = new Map<string, Fragment[]>();
  for (const f of fragments) push(fragmentsByWork, f.work, f);
  for (const list of fragmentsByWork.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  }

  const books = [...new Set(anchors.map((a) => a.book))];

  return {
    anchors,
    anchorsById,
    versesByAnchor,
    edges,
    edgesByNode,
    fragments,
    fragmentsById,
    fragmentsByAnchor,
    fragmentsByWork,
    works,
    books,
    meta,
  };
}
