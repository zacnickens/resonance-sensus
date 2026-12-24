import { useMemo, useState } from "react";
import { BookMarked, ChevronDown, ChevronRight, Library, Search, X } from "lucide-react";
import { CANON_BOOKS, cleanTitle, groupWorks, type BookMeta } from "../data/canon";
import { fragmentGroup, type Snapshot } from "../data/snapshot";

type Props = {
  snap: Snapshot;
  sourceKind: "bible" | "work";
  activeBook: string;
  activeChapter: number;
  activeWorkId: string | null;
  activeGroup: string | null;
  onSelectChapter: (bookOsis: string, chapter: number) => void;
  onSelectWork: (workId: string, group?: string) => void;
};

const OT_CATEGORIES = ["Pentateuch", "Historical", "Wisdom", "Prophets"] as const;
const NT_CATEGORIES = ["Gospels", "Pauline", "Catholic Epistles", "Apocalypse"] as const;

export function NavigationRail({
  snap,
  sourceKind,
  activeBook,
  activeChapter,
  activeWorkId,
  activeGroup,
  onSelectChapter,
  onSelectWork,
}: Props) {
  const [railTab, setRailTab] = useState<"scripture" | "library">(sourceKind === "work" ? "library" : "scripture");
  const [filter, setFilter] = useState("");
  const [expandedBook, setExpandedBook] = useState<string>(activeBook);
  const [expandedWork, setExpandedWork] = useState<string | null>(activeWorkId);

  const presentBooks = useMemo(() => new Set(snap.books), [snap.books]);

  const chaptersByBook = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const [osis, list] of snap.anchorsByBook.entries()) {
      const chs = [...new Set(list.map((a) => a.chapter))].sort((a, b) => a - b);
      map.set(osis, chs);
    }
    return map;
  }, [snap.anchorsByBook]);

  const filteredBooks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return CANON_BOOKS.filter((b) => {
      if (!presentBooks.has(b.osis)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.osis.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (b.aliases ?? []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [presentBooks, filter]);

  const workBuckets = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const matching = q
      ? snap.works.filter((w) => `${w.short ?? ""} ${cleanTitle(w.title)} ${w.author}`.toLowerCase().includes(q))
      : snap.works;
    return groupWorks(matching);
  }, [snap.works, filter]);

  const activeWorkGroupsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const w of snap.works) {
      const frags = snap.fragmentsByWork.get(w.id) ?? [];
      map.set(w.id, [...new Set(frags.map(fragmentGroup))]);
    }
    return map;
  }, [snap.works, snap.fragmentsByWork]);

  const renderBookGroup = (title: string, books: BookMeta[]) => {
    if (!books.length) return null;
    return (
      <div className="rail-group" key={title}>
        <div className="rail-group-title">{title}</div>
        {books.map((b) => {
          const isCurrent = sourceKind === "bible" && activeBook === b.osis;
          const isOpen = expandedBook === b.osis || (filter.trim().length > 0 && books.length <= 3);
          const chs = chaptersByBook.get(b.osis) ?? [];
          return (
            <div key={b.osis} className="rail-book-item">
              <button
                type="button"
                className={`rail-item${isCurrent ? " current" : ""}`}
                onClick={() => {
                  if (expandedBook === b.osis) {
                    setExpandedBook("");
                  } else {
                    setExpandedBook(b.osis);
                    if (!isCurrent && chs.length > 0) {
                      onSelectChapter(b.osis, chs[0]);
                    }
                  }
                }}
              >
                <span className="rail-chevron" aria-hidden="true">
                  {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </span>
                <span className="rail-item-label">{b.name}</span>
                {b.deuterocanon && (
                  <span className="dc-badge" title="Deuterocanonical book">
                    DC
                  </span>
                )}
                <span className="rail-item-meta">{chs.length}</span>
              </button>
              {isOpen && chs.length > 0 && (
                <div className="chapter-grid" role="group" aria-label={`${b.name} chapters`}>
                  {chs.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`ch-cell${isCurrent && activeChapter === c ? " active" : ""}`}
                      onClick={() => onSelectChapter(b.osis, c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="nav-rail" aria-label="Canon and Library navigation">
      <div className="rail-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={railTab === "scripture"}
          className={`rail-tab${railTab === "scripture" ? " active" : ""}`}
          onClick={() => {
            setRailTab("scripture");
            setFilter("");
          }}
        >
          <BookMarked size={14} />
          <span>Scripture</span>
          <span className="rail-tab-count">73</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={railTab === "library"}
          className={`rail-tab${railTab === "library" ? " active" : ""}`}
          onClick={() => {
            setRailTab("library");
            setFilter("");
          }}
        >
          <Library size={14} />
          <span>Library</span>
          <span className="rail-tab-count">{snap.works.length}</span>
        </button>
      </div>

      <div className="rail-search">
        <Search size={13} className="rail-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="rail-search-input"
          placeholder={railTab === "scripture" ? "Filter 73 books…" : "Filter Fathers & works…"}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label={railTab === "scripture" ? "Filter Bible books" : "Filter library works"}
        />
        {filter && (
          <button
            type="button"
            className="rail-search-clear"
            onClick={() => setFilter("")}
            aria-label="Clear filter"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="rail-scroll">
        {railTab === "scripture" ? (
          <>
            <div className="testament-heading">Old Testament</div>
            {OT_CATEGORIES.map((cat) =>
              renderBookGroup(
                cat,
                filteredBooks.filter((b) => b.testament === "OT" && b.category === cat)
              )
            )}
            <div className="testament-heading">New Testament</div>
            {NT_CATEGORIES.map((cat) =>
              renderBookGroup(
                cat,
                filteredBooks.filter((b) => b.testament === "NT" && b.category === cat)
              )
            )}
            {filteredBooks.length === 0 && <p className="rail-empty">No matching books.</p>}
          </>
        ) : (
          <>
            {workBuckets.map((bucket) => (
              <div className="rail-group" key={bucket.id}>
                <div className="rail-group-title">{bucket.label}</div>
                {bucket.works.map((w) => {
                  const isCurrent = sourceKind === "work" && activeWorkId === w.id;
                  const groups = activeWorkGroupsMap.get(w.id) ?? [];
                  const isOpen = (expandedWork === w.id || isCurrent) && groups.length > 1;
                  const titleClean = cleanTitle(w.title);
                  return (
                    <div key={w.id} className="rail-work-item">
                      <button
                        type="button"
                        className={`rail-item rail-work-btn${isCurrent ? " current" : ""}`}
                        title={`${titleClean}\n${w.author}${w.era ? ` (${w.era})` : ""}`}
                        onClick={() => {
                          setExpandedWork((prev) => (prev === w.id && isCurrent ? null : w.id));
                          onSelectWork(w.id);
                        }}
                      >
                        <span className="rail-chevron" aria-hidden="true">
                          {groups.length > 1 ? (
                            isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />
                          ) : (
                            <span style={{ width: 13, display: "inline-block" }} />
                          )}
                        </span>
                        <span className="rail-work-text">
                          <span className="rail-item-label">{w.short ?? titleClean}</span>
                          {w.short && titleClean !== w.short && (
                            <span className="rail-work-sub">{titleClean.replace(/^[A-Z0-9-]+\.\s*/, "")}</span>
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="rail-subgroups">
                          {groups.map((g) => (
                            <button
                              key={g}
                              type="button"
                              className={`rail-subgroup-btn${isCurrent && activeGroup === g ? " active" : ""}`}
                              onClick={() => onSelectWork(w.id, g)}
                              title={g}
                            >
                              {g}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
            {workBuckets.length === 0 && <p className="rail-empty">No matching works.</p>}
          </>
        )}
      </div>
    </aside>
  );
}
