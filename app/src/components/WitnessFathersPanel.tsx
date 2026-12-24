import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Search } from "lucide-react";
import {
  cleanTitle,
  formatAnchorRef,
  sortTranslations,
  TRANSLATIONS,
  translationLabel,
} from "../data/canon";
import type { Fragment, Snapshot } from "../data/snapshot";

type Props = {
  snap: Snapshot;
  selected: string;
  onNavigate: (id: string) => void;
};

export function WitnessFathersPanel({ snap, selected, onNavigate }: Props) {
  const [workFilter, setWorkFilter] = useState<string>("all");
  const [textFilter, setTextFilter] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState(false);

  const anchor = snap.anchorsById.get(selected);
  const fragment = snap.fragmentsById.get(selected);

  const verses = useMemo(() => {
    if (!anchor) return [];
    const list = snap.versesByAnchor.get(anchor.id) ?? [];
    const order = sortTranslations(list.map((v) => v.translation));
    return order.map((tr) => list.find((v) => v.translation === tr)!).filter(Boolean);
  }, [snap, anchor]);

  const allFragments = useMemo<Fragment[]>(() => {
    if (!anchor) return [];
    return snap.fragmentsByAnchor.get(anchor.id) ?? [];
  }, [snap, anchor]);

  // Build work filter chips dynamically from the fragments mapped to this verse
  const workCounts = useMemo(() => {
    const counts = new Map<string, { id: string; label: string; count: number }>();
    for (const f of allFragments) {
      const w = snap.worksById.get(f.work);
      const label = w?.short ?? f.work;
      const cur = counts.get(f.work);
      if (cur) cur.count += 1;
      else counts.set(f.work, { id: f.work, label, count: 1 });
    }
    return [...counts.values()].sort((a, b) => {
      if (a.id === "work:catena-aurea") return -1;
      if (b.id === "work:catena-aurea") return 1;
      if (a.id === "work:summa") return -1;
      if (b.id === "work:summa") return 1;
      return b.count - a.count;
    });
  }, [allFragments, snap.worksById]);

  const filteredFragments = useMemo(() => {
    const q = textFilter.trim().toLowerCase();
    return allFragments.filter((f) => {
      if (workFilter !== "all" && f.work !== workFilter) return false;
      if (q && !f.label.toLowerCase().includes(q) && !f.text.toLowerCase().includes(q) && !(f.father ?? "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allFragments, workFilter, textFilter]);

  const copyVerse = (id: string, refLabel: string, text: string) => {
    navigator.clipboard?.writeText(`${refLabel} — ${text}`).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
    }).catch(() => {});
  };

  // If currently focused on a Library fragment, show its linked Scripture verses!
  if (fragment) {
    const linkedIds = snap.anchorsByFragment.get(fragment.id) ?? [];
    const w = snap.worksById.get(fragment.work);
    return (
      <div className="dock-scroll">
        <div className="dock-section">
          <div className="dock-section-head">
            <h3>Selected Fragment</h3>
            <span className="dock-count">{w?.short ?? fragment.work}</span>
          </div>
          <div className="witness-card">
            <div className="witness-card-head">
              <span className="translation-badge t-amber">{fragment.label}</span>
            </div>
            <p className="witness-text">{fragment.text.slice(0, 420)}{fragment.text.length > 420 ? "…" : ""}</p>
            {w && <p className="witness-meta">{cleanTitle(w.title)} · {w.author}</p>}
          </div>
        </div>

        <div className="dock-section">
          <div className="dock-section-head">
            <h3>Cited Scripture Passages</h3>
            <span className="dock-count">{linkedIds.length}</span>
          </div>
          {linkedIds.length === 0 ? (
            <p className="empty-state">No Scripture anchors linked directly from this fragment.</p>
          ) : (
            linkedIds.map((aid) => {
              const a = snap.anchorsById.get(aid);
              const drb = (snap.versesByAnchor.get(aid) ?? []).find((v) => v.translation === "drb");
              return (
                <div key={aid} className="witness-card interactive" onClick={() => onNavigate(aid)}>
                  <div className="witness-card-head">
                    <span className="translation-badge t-drb">{a ? formatAnchorRef(a) : aid}</span>
                    <ArrowUpRight size={13} className="muted-icon" />
                  </div>
                  {drb && <p className="witness-text">{drb.text}</p>}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (!anchor) {
    return <div className="dock-scroll"><p className="empty-state">Select a verse to inspect parallel witnesses and commentary.</p></div>;
  }

  const refLabel = formatAnchorRef(anchor);

  return (
    <div className="dock-scroll">
      {/* Parallel witnesses */}
      <div className="dock-section">
        <div className="dock-section-head">
          <h3>Parallel Witnesses · {refLabel}</h3>
          <span className="dock-count">{verses.length}</span>
        </div>

        <div className="witness-list">
          {verses.map((v) => {
            const lang = TRANSLATIONS[v.translation]?.lang ?? "en";
            const label = translationLabel(v.translation);
            const isCopied = copiedId === v.id;
            return (
              <div key={v.id} className="witness-card">
                <div className="witness-card-head">
                  <span className={`translation-badge t-${v.translation}`}>{label}</span>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => copyVerse(v.id, `${refLabel} (${translationLabel(v.translation, true)})`, v.text)}
                    title="Copy verse"
                    aria-label={`Copy ${label} verse`}
                  >
                    {isCopied ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                </div>
                <p className={`witness-text lang-${lang}`} lang={lang}>
                  {v.text}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Patristic & Scholastic Commentary (full, filterable) */}
      <div className="dock-section">
        <div className="dock-section-head">
          <h3>Fathers &amp; Scholastic Citations</h3>
          <span className="dock-count">
            {filteredFragments.length === allFragments.length
              ? allFragments.length
              : `${filteredFragments.length} / ${allFragments.length}`}
          </span>
        </div>

        {allFragments.length > 0 && (
          <div className="comm-controls">
            <div className="comm-search-row">
              <div className="inline-search">
                <Search size={12} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Filter by Father or keyword…"
                  value={textFilter}
                  onChange={(e) => setTextFilter(e.target.value)}
                  aria-label="Filter patristic commentary"
                />
              </div>
              <button
                type="button"
                className="ctrl-btn compact"
                onClick={() => setExpandAll((e) => !e)}
              >
                {expandAll ? "Collapse" : "Expand all"}
              </button>
            </div>

            {workCounts.length > 1 && (
              <div className="chip-strip">
                <button
                  type="button"
                  className={`filter-pill${workFilter === "all" ? " active" : ""}`}
                  onClick={() => setWorkFilter("all")}
                >
                  All ({allFragments.length})
                </button>
                {workCounts.slice(0, 12).map((wc) => (
                  <button
                    key={wc.id}
                    type="button"
                    className={`filter-pill${workFilter === wc.id ? " active" : ""}`}
                    onClick={() => setWorkFilter((cur) => (cur === wc.id ? "all" : wc.id))}
                  >
                    {wc.label} ({wc.count})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {filteredFragments.length === 0 ? (
          <p className="empty-state">
            {allFragments.length === 0
              ? "No patristic commentary or citations mapped to this verse yet."
              : "No commentary matches the active filter."}
          </p>
        ) : (
          <div className="commentary-list">
            {filteredFragments.map((f) => {
              const w = snap.worksById.get(f.work);
              return (
                <details key={`${f.id}-${expandAll ? "o" : "c"}`} className="commentary-card" open={expandAll || filteredFragments.length <= 2}>
                  <summary>
                    <span className="comm-summary-title">{f.label}</span>
                    <span className="comm-summary-work">{w?.short ?? f.work}</span>
                  </summary>
                  <div className="comm-body">
                    <p>{f.text}</p>
                    <div className="comm-actions">
                      <button
                        type="button"
                        className="link-action"
                        onClick={() => onNavigate(f.id)}
                      >
                        <span>Open in Work Reader</span>
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
