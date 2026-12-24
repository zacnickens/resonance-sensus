// Snapshot loader + in-memory index (P1: static files, no server).
// Structured cleanly so P3 can swap or augment with Kuzu sidecar lazy endpoints.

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

export type LoadProgress = {
  step: number;
  total: number;
  label: string;
  percent: number;
};

export type Snapshot = {
  anchors: Anchor[];
  anchorsById: Map<string, Anchor>;
  anchorsByBook: Map<string, Anchor[]>;
  versesByAnchor: Map<string, Verse[]>;
  edges: Edge[];
  edgesByNode: Map<string, Edge[]>;
  xrefCountByAnchor: Map<string, number>;
  fragments: Fragment[];
  fragmentsById: Map<string, Fragment>;
  fragmentsByAnchor: Map<string, Fragment[]>;
  anchorsByFragment: Map<string, string[]>;
  fragmentsByWork: Map<string, Fragment[]>;
  works: Work[];
  worksById: Map<string, Work>;
  books: string[];
  availableEdgeTypes: string[];
  meta: Meta;
};

async function loadJsonl<T>(name: string): Promise<T[]> {
  const res = await fetch(`/snapshot/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (!text.trim()) return [];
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

export async function loadSnapshot(onProgress?: (p: LoadProgress) => void): Promise<Snapshot> {
  const total = 7;
  let completed = 0;
  const report = (label: string) => {
    onProgress?.({
      step: completed,
      total,
      label,
      percent: Math.min(99, Math.round((completed / total) * 100)),
    });
  };

  report("Loading corpus metadata, canon, and patristic library…");

  const track = <T,>(label: string, promise: Promise<T>): Promise<T> =>
    promise.then((val) => {
      completed += 1;
      report(label);
      return val;
    });

  const [meta, works, anchors, verses, fragments, edges] = await Promise.all([
    track("Loaded corpus manifest", fetch("/snapshot/meta.json").then((r) => {
      if (!r.ok) throw new Error(`meta.json: HTTP ${r.status}`);
      return r.json() as Promise<Meta>;
    })),
    track("Loaded patristic & scholastic catalog", loadJsonl<Work>("works.jsonl")),
    track("Loaded 73-book canon anchors", loadJsonl<Anchor>("anchors.jsonl")),
    track("Loaded parallel Bible translations", loadJsonl<Verse>("verses.jsonl")),
    track("Loaded commentary & patristic fragments", loadJsonl<Fragment>("fragments.jsonl")),
    track("Loaded provenance-typed graph edges", loadJsonl<Edge>("edges.jsonl")),
  ]);

  report("Indexing anchors, citations, and graph adjacency…");
  // Yield one frame so the progress bar visibly updates before CPU indexing.
  await new Promise((r) => window.setTimeout(r, 0));

  const anchorsById = new Map<string, Anchor>();
  const anchorsByBook = new Map<string, Anchor[]>();
  const books: string[] = [];
  const seenBooks = new Set<string>();
  for (const a of anchors) {
    anchorsById.set(a.id, a);
    push(anchorsByBook, a.book, a);
    if (!seenBooks.has(a.book)) {
      seenBooks.add(a.book);
      books.push(a.book);
    }
  }

  const versesByAnchor = new Map<string, Verse[]>();
  for (const v of verses) push(versesByAnchor, v.anchor_id, v);

  const fragmentsById = new Map<string, Fragment>();
  const fragmentsByWork = new Map<string, Fragment[]>();
  for (const f of fragments) {
    fragmentsById.set(f.id, f);
    push(fragmentsByWork, f.work, f);
  }
  for (const list of fragmentsByWork.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  }

  const edgesByNode = new Map<string, Edge[]>();
  const fragmentsByAnchor = new Map<string, Fragment[]>();
  const seenFragForAnchor = new Map<string, Set<string>>();
  const anchorsByFragment = new Map<string, string[]>();
  const seenAnchorForFrag = new Map<string, Set<string>>();
  const xrefCountByAnchor = new Map<string, number>();
  const edgeTypesPresent = new Set<string>();

  for (const e of edges) {
    edgeTypesPresent.add(e.type);
    push(edgesByNode, e.src, e);
    if (e.dst !== e.src) push(edgesByNode, e.dst, e);

    if (e.type === "COMMENTS_ON" || e.type === "WORK_QUOTES") {
      const frag = fragmentsById.get(e.src);
      if (frag && e.dst.startsWith("cf:")) {
        let fset = seenFragForAnchor.get(e.dst);
        if (!fset) {
          fset = new Set();
          seenFragForAnchor.set(e.dst, fset);
        }
        if (!fset.has(frag.id)) {
          fset.add(frag.id);
          push(fragmentsByAnchor, e.dst, frag);
        }

        let aset = seenAnchorForFrag.get(frag.id);
        if (!aset) {
          aset = new Set();
          seenAnchorForFrag.set(frag.id, aset);
        }
        if (!aset.has(e.dst)) {
          aset.add(e.dst);
          push(anchorsByFragment, frag.id, e.dst);
        }
      }
    } else if (e.src.startsWith("cf:") && e.dst.startsWith("cf:")) {
      xrefCountByAnchor.set(e.src, (xrefCountByAnchor.get(e.src) ?? 0) + 1);
      if (e.dst !== e.src) {
        xrefCountByAnchor.set(e.dst, (xrefCountByAnchor.get(e.dst) ?? 0) + 1);
      }
    }
  }

  const worksById = new Map(works.map((w) => [w.id, w]));

  completed = total;
  onProgress?.({ step: total, total, label: "Ready", percent: 100 });

  return {
    anchors,
    anchorsById,
    anchorsByBook,
    versesByAnchor,
    edges,
    edgesByNode,
    xrefCountByAnchor,
    fragments,
    fragmentsById,
    fragmentsByAnchor,
    anchorsByFragment,
    fragmentsByWork,
    works,
    worksById,
    books,
    availableEdgeTypes: [...edgeTypesPresent],
    meta,
  };
}
