import { useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, BookOpen, CornerDownLeft, FileText, Library, Search, Sparkles, X } from "lucide-react";
import { cleanTitle, formatAnchorRef, translationLabel } from "../data/canon";
import { searchSnapshotLocal } from "../data/search";
import { searchSidecar, type SidecarSearchResponse } from "../data/sidecar";
import type { Snapshot } from "../data/snapshot";

type PaletteItem = {
  id: string;
  section: string;
  title: string;
  subtitle?: string;
  badge?: string;
  onSelect: () => void;
};

type Props = {
  open: boolean;
  onClose: () => void;
  snap: Snapshot;
  sidecarOnline: boolean | null;
  onNavigateNode: (id: string) => void;
  onSelectBook: (osis: string) => void;
  onSelectWork: (workId: string) => void;
};

const QUICK_STUDIES = [
  { id: "cf:Matt.1:23", label: "Matthew 1:23", note: "Emmanuel · quotes Isaiah 7:14" },
  { id: "cf:Isa.7:14", label: "Isaiah 7:14", note: "High-degree prophetic hub" },
  { id: "cf:John.1:1", label: "John 1:1", note: "Prologue · Patristic & Scholastic core" },
  { id: "cf:Matt.22:44", label: "Matthew 22:44", note: "Quotes Ps 109:1 (Vulgate canon frame)" },
  { id: "cf:John.19:36", label: "John 19:36", note: "Paschal Lamb · Exodus 12:46" },
  { id: "cf:Matt.2:15", label: "Matthew 2:15", note: "Out of Egypt · Hosea 11:1" },
];

export function CommandPalette({
  open,
  onClose,
  snap,
  sidecarOnline,
  onNavigateNode,
  onSelectBook,
  onSelectWork,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [remote, setRemote] = useState<SidecarSearchResponse | null>(null);
  const [searchingRemote, setSearchingRemote] = useState(false);

  // Open/close native modal <dialog> via showModal()
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) dlg.showModal();
      setQuery("");
      setActiveIdx(0);
      setRemote(null);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Mandatory Safari/WebKit fallback for <dialog closedby="any"> light-dismiss
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onCloseEvt = () => onClose();
    dlg.addEventListener("close", onCloseEvt);

    let onBackdropClick: ((e: MouseEvent) => void) | null = null;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      onBackdropClick = (event: MouseEvent) => {
        if (event.target !== dlg) return;
        const rect = dlg.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) dlg.close();
      };
      dlg.addEventListener("click", onBackdropClick);
    }

    return () => {
      dlg.removeEventListener("close", onCloseEvt);
      if (onBackdropClick) dlg.removeEventListener("click", onBackdropClick);
    };
  }, [onClose]);

  // Optional Kuzu sidecar search augmentation when online
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !sidecarOnline || trimmed.length < 3) {
      setRemote(null);
      setSearchingRemote(false);
      return;
    }
    let cancelled = false;
    setSearchingRemote(true);
    const t = window.setTimeout(() => {
      searchSidecar(trimmed, 8)
        .then((res) => {
          if (!cancelled) setRemote(res);
        })
        .catch(() => {
          if (!cancelled) setRemote(null);
        })
        .finally(() => {
          if (!cancelled) setSearchingRemote(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, open, sidecarOnline]);

  const local = useMemo(() => searchSnapshotLocal(query, snap, 8), [query, snap]);

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      const defaults: PaletteItem[] = QUICK_STUDIES.filter((q) => snap.anchorsById.has(q.id)).map((q) => ({
        id: `quick:${q.id}`,
        section: "Notable Study Passages",
        title: q.label,
        subtitle: q.note,
        badge: "Scripture",
        onSelect: () => {
          onNavigateNode(q.id);
          onClose();
        },
      }));
      for (const wid of ["work:catena-aurea", "work:summa", "work:1enoch"]) {
        const w = snap.worksById.get(wid);
        if (!w) continue;
        defaults.push({
          id: `qwork:${w.id}`,
          section: "Core Library Works",
          title: w.short ?? cleanTitle(w.title),
          subtitle: `${w.author}${w.era ? ` · ${w.era}` : ""}`,
          badge: "Library",
          onSelect: () => {
            onSelectWork(w.id);
            onClose();
          },
        });
      }
      return defaults;
    }

    const out: PaletteItem[] = [];

    for (const r of local.references) {
      const drb = snap.versesByAnchor.get(r.anchor.id)?.find((v) => v.translation === "drb");
      out.push({
        id: `ref:${r.anchor.id}`,
        section: "Jump to Passage",
        title: r.label,
        subtitle: r.note ? `${r.note} — ${drb?.text ?? ""}` : drb?.text,
        badge: "Passage",
        onSelect: () => {
          onNavigateNode(r.anchor.id);
          onClose();
        },
      });
    }

    for (const b of local.books) {
      out.push({
        id: `book:${b.osis}`,
        section: "Canon Books",
        title: b.name,
        subtitle: `${b.testament} · ${b.category}`,
        badge: b.osis,
        onSelect: () => {
          onSelectBook(b.osis);
          onClose();
        },
      });
    }

    for (const w of local.works) {
      out.push({
        id: `work:${w.id}`,
        section: "Patristic & Scholastic Works",
        title: w.short ?? cleanTitle(w.title),
        subtitle: cleanTitle(w.title),
        badge: w.era || "Work",
        onSelect: () => {
          onSelectWork(w.id);
          onClose();
        },
      });
    }

    // Merge local + remote Kuzu verse hits without duplicates
    const seenVerses = new Set<string>();
    for (const v of local.verses) {
      seenVerses.add(v.anchorId);
      out.push({
        id: `verse:${v.anchorId}`,
        section: "Scripture Text",
        title: v.label,
        subtitle: v.text,
        badge: translationLabel(v.translation, true),
        onSelect: () => {
          onNavigateNode(v.anchorId);
          onClose();
        },
      });
    }
    if (remote) {
      for (const rv of remote.verses) {
        if (seenVerses.has(rv.anchor)) continue;
        seenVerses.add(rv.anchor);
        const a = snap.anchorsById.get(rv.anchor);
        out.push({
          id: `rverse:${rv.anchor}`,
          section: "Scripture Text (Kuzu)",
          title: a ? formatAnchorRef(a) : rv.anchor,
          subtitle: rv.text,
          badge: translationLabel(rv.translation, true),
          onSelect: () => {
            onNavigateNode(rv.anchor);
            onClose();
          },
        });
      }
    }

    const seenFrags = new Set<string>();
    for (const f of local.fragments) {
      seenFrags.add(f.id);
      out.push({
        id: `frag:${f.id}`,
        section: "Fathers & Commentary",
        title: f.label,
        subtitle: f.text,
        badge: f.workShort,
        onSelect: () => {
          onNavigateNode(f.id);
          onClose();
        },
      });
    }
    if (remote) {
      for (const rf of remote.fragments) {
        if (seenFrags.has(rf.id) || !snap.fragmentsById.has(rf.id)) continue;
        seenFrags.add(rf.id);
        out.push({
          id: `rfrag:${rf.id}`,
          section: "Fathers & Commentary (Kuzu)",
          title: rf.label,
          subtitle: rf.text.slice(0, 200),
          badge: "Kuzu",
          onSelect: () => {
            onNavigateNode(rf.id);
            onClose();
          },
        });
      }
    }

    return out;
  }, [query, local, remote, snap, onNavigateNode, onSelectBook, onSelectWork, onClose]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter" && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].onSelect();
    }
  };

  // Group items preserving section order
  const sections = useMemo(() => {
    const map = new Map<string, { item: PaletteItem; index: number }[]>();
    items.forEach((item, index) => {
      const list = map.get(item.section);
      if (list) list.push({ item, index });
      else map.set(item.section, [{ item, index }]);
    });
    return [...map.entries()];
  }, [items]);

  const sectionIcon = (sec: string) => {
    if (sec.includes("Library") || sec.includes("Works")) return <Library size={13} />;
    if (sec.includes("Fathers")) return <FileText size={13} />;
    if (sec.includes("Book")) return <BookMarked size={13} />;
    return <BookOpen size={13} />;
  };

  return (
    <dialog
      ref={dialogRef}
      className="cmd-dialog"
      aria-label="Jump to passage or search corpus"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="cmd-shell" onKeyDown={handleKeyDown}>
        <div className="cmd-input-row">
          <Search size={16} className="cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            placeholder="Jump to verse (Matt 1:23, Ps 110, Jn 1), book, Father, or phrase…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search passages, books, and patristic works"
          />
          {searchingRemote && (
            <span className="cmd-kuzu-badge" title="Querying local Kuzu graph">
              <Sparkles size={12} /> Kuzu
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close search dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="cmd-results" role="listbox" aria-label="Search results">
          {sections.length === 0 ? (
            <div className="cmd-empty">
              No matches for “{query}”. Try a passage like <code>Isa 7:14</code>, a book name, or a phrase.
            </div>
          ) : (
            sections.map(([section, entries]) => (
              <div className="cmd-section" key={section}>
                <div className="cmd-section-title">
                  {sectionIcon(section)}
                  <span>{section}</span>
                </div>
                {entries.map(({ item, index }) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={index === activeIdx}
                    className={`cmd-item${index === activeIdx ? " active" : ""}`}
                    onMouseEnter={() => setActiveIdx(index)}
                    onClick={item.onSelect}
                  >
                    <div className="cmd-item-main">
                      <span className="cmd-item-title">{item.title}</span>
                      {item.subtitle && <span className="cmd-item-sub">{item.subtitle}</span>}
                    </div>
                    {item.badge && <span className="cmd-item-badge">{item.badge}</span>}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span>
            <kbd className="kbd">↑↓</kbd> navigate · <kbd className="kbd"><CornerDownLeft size={10} /></kbd> open ·{" "}
            <kbd className="kbd">Esc</kbd> close
          </span>
          <span>Vulgate / Douay-Rheims canon frame</span>
        </div>
      </div>
    </dialog>
  );
}
