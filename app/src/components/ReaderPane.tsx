import { useMemo } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Columns3, GitBranch, MessageSquareText } from "lucide-react";
import {
  BOOK_BY_OSIS,
  bookName,
  cleanTitle,
  formatAnchorRef,
  sortTranslations,
  TRANSLATIONS,
  translationLabel,
} from "../data/canon";
import { fragmentGroup, type Anchor, type Fragment, type Snapshot, type Work } from "../data/snapshot";
import type { ReadingPrefs } from "../data/theme";

type Props = {
  snap: Snapshot;
  sourceKind: "bible" | "work";
  book: string;
  chapter: number;
  chapters: number[];
  chapterVerses: Anchor[];
  selected: string;
  translation: string;
  onChangeTranslation: (t: string) => void;
  readingLayout: "single" | "parallel";
  onChangeReadingLayout: (mode: "single" | "parallel") => void;
  onChangeChapter: (chapter: number) => void;
  onSelectNode: (id: string) => void;
  onOpenWitnessTab: () => void;
  onOpenGraphTab: () => void;
  activeWork: Work | null;
  workGroups: string[];
  activeGroup: string | null;
  groupFragments: Fragment[];
  onSelectWorkGroup: (group: string) => void;
  readingPrefs: ReadingPrefs;
};

export function ReaderPane({
  snap,
  sourceKind,
  book,
  chapter,
  chapters,
  chapterVerses,
  selected,
  translation,
  onChangeTranslation,
  readingLayout,
  onChangeReadingLayout,
  onChangeChapter,
  onSelectNode,
  onOpenWitnessTab,
  onOpenGraphTab,
  activeWork,
  workGroups,
  activeGroup,
  groupFragments,
  onSelectWorkGroup,
  readingPrefs,
}: Props) {
  const chapterTranslations = useMemo(() => {
    const present = new Set<string>();
    for (const a of chapterVerses) {
      for (const v of snap.versesByAnchor.get(a.id) ?? []) present.add(v.translation);
    }
    return sortTranslations(present);
  }, [snap, chapterVerses]);

  const chapterIdx = chapters.indexOf(chapter);
  const bookMeta = BOOK_BY_OSIS.get(book);
  const groupIdx = activeGroup ? workGroups.indexOf(activeGroup) : -1;

  const measureClass =
    readingPrefs.measure === "compact"
      ? "measure-compact"
      : readingPrefs.measure === "wide"
        ? "measure-wide"
        : "measure-comfortable";

  const fontStyle = { "--reader-font-size": `${readingPrefs.fontSize}px` } as React.CSSProperties;

  if (sourceKind === "work" && activeWork) {
    const titleClean = cleanTitle(activeWork.title);
    return (
      <section className="reader-pane" aria-label="Patristic and scholastic reader" style={fontStyle}>
        <div className="reader-header">
          <div className="reader-title-block">
            <h2 className="reader-heading">{activeWork.short ?? titleClean}</h2>
            <span className="reader-subtitle">
              {activeWork.author}
              {activeWork.era ? ` · ${activeWork.era}` : ""}
            </span>
          </div>

          <div className="reader-controls">
            {workGroups.length > 1 && (
              <>
                <select
                  className="ctrl-select work-group-select"
                  value={activeGroup ?? ""}
                  onChange={(e) => onSelectWorkGroup(e.target.value)}
                  aria-label="Work section"
                >
                  {workGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <div className="btn-group">
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={groupIdx <= 0}
                    onClick={() => groupIdx > 0 && onSelectWorkGroup(workGroups[groupIdx - 1])}
                    title="Previous section"
                    aria-label="Previous section"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={groupIdx < 0 || groupIdx >= workGroups.length - 1}
                    onClick={() => groupIdx < workGroups.length - 1 && onSelectWorkGroup(workGroups[groupIdx + 1])}
                    title="Next section"
                    aria-label="Next section"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="reader-scroll">
          <div className={`reader-content ${measureClass}`}>
            {titleClean !== activeWork.short && (
              <p className="work-full-title">{titleClean}</p>
            )}
            {activeGroup && <div className="work-section-banner">{activeGroup}</div>}

            {groupFragments.map((f) => {
              const linkedAnchors = snap.anchorsByFragment.get(f.id) ?? [];
              const isSelected = f.id === selected;
              return (
                <article
                  key={f.id}
                  id={`frag-${f.id}`}
                  className={`frag-card${isSelected ? " selected" : ""}`}
                  onClick={() => onSelectNode(f.id)}
                >
                  <div className="frag-card-head">
                    <span className="frag-label">{f.label}</span>
                    {f.father && <span className="frag-father-tag">{f.father}</span>}
                  </div>
                  <div className="frag-card-body">{f.text}</div>
                  {linkedAnchors.length > 0 && (
                    <div className="frag-citations" aria-label="Cited Scripture passages">
                      {linkedAnchors.slice(0, 12).map((aid) => {
                        const a = snap.anchorsById.get(aid);
                        return (
                          <button
                            key={aid}
                            type="button"
                            className="inline-ref-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectNode(aid);
                            }}
                            title={`Jump to ${a ? formatAnchorRef(a) : aid}`}
                          >
                            {a ? formatAnchorRef(a, true) : aid}
                          </button>
                        );
                      })}
                      {linkedAnchors.length > 12 && (
                        <span className="inline-ref-more">+{linkedAnchors.length - 12} more</span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}

            <footer className="reader-license">
              <span>Section: {fragmentGroup(groupFragments[0] ?? { id: "", work: activeWork.id, label: "", text: "" })}</span>
              <span>License: {activeWork.license}</span>
            </footer>
          </div>
        </div>
      </section>
    );
  }

  // Scripture reading pane
  const activeTranslationLang = TRANSLATIONS[translation]?.lang ?? "en";

  return (
    <section className="reader-pane" aria-label="Scripture reader" style={fontStyle}>
      <div className="reader-header">
        <div className="reader-title-block">
          <h2 className="reader-heading">
            {bookName(book)} <span className="reader-chap-num">{chapter}</span>
          </h2>
          {bookMeta?.notes && (
            <span className="reader-subtitle" title={bookMeta.notes}>
              {bookMeta.notes}
            </span>
          )}
        </div>

        <div className="reader-controls">
          <div className="segmented" role="group" aria-label="Reading layout">
            <button
              type="button"
              className={`seg-btn${readingLayout === "single" ? " active" : ""}`}
              onClick={() => onChangeReadingLayout("single")}
              title="Single translation reading"
            >
              <BookOpen size={13} />
              <span>Read</span>
            </button>
            <button
              type="button"
              className={`seg-btn${readingLayout === "parallel" ? " active" : ""}`}
              onClick={() => onChangeReadingLayout("parallel")}
              disabled={chapterTranslations.length < 2}
              title="Side-by-side parallel columns"
            >
              <Columns3 size={13} />
              <span>Parallel</span>
            </button>
          </div>

          {readingLayout === "single" && (
            <div className="segmented" role="tablist" aria-label="Translation">
              {chapterTranslations.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={t === translation}
                  className={`seg-btn${t === translation ? " active" : ""}`}
                  onClick={() => onChangeTranslation(t)}
                >
                  {translationLabel(t, true)}
                </button>
              ))}
            </div>
          )}

          <select
            className="ctrl-select verse-jump-select"
            aria-label="Jump to verse in chapter"
            value={selected}
            onChange={(e) => onSelectNode(e.target.value)}
          >
            {chapterVerses.map((a) => (
              <option key={a.id} value={a.id}>
                v. {a.verse}
              </option>
            ))}
          </select>

          <div className="btn-group">
            <button
              type="button"
              className="icon-btn"
              disabled={chapterIdx <= 0}
              onClick={() => chapterIdx > 0 && onChangeChapter(chapters[chapterIdx - 1])}
              title="Previous chapter"
              aria-label="Previous chapter"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={chapterIdx < 0 || chapterIdx >= chapters.length - 1}
              onClick={() => chapterIdx < chapters.length - 1 && onChangeChapter(chapters[chapterIdx + 1])}
              title="Next chapter"
              aria-label="Next chapter"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      <div className="reader-scroll">
        {readingLayout === "parallel" ? (
          <div className="parallel-chapter">
            <div
              className="parallel-head"
              style={{ gridTemplateColumns: `36px repeat(${chapterTranslations.length}, minmax(0, 1fr))` }}
            >
              <span className="parallel-head-v">#</span>
              {chapterTranslations.map((t) => (
                <span key={t} className={`parallel-head-col t-${t}`}>
                  {translationLabel(t)}
                </span>
              ))}
            </div>
            {chapterVerses.map((a) => {
              const byTr = new Map((snap.versesByAnchor.get(a.id) ?? []).map((v) => [v.translation, v]));
              const isSelected = a.id === selected;
              return (
                <div
                  key={a.id}
                  id={`verse-${a.id}`}
                  className={`parallel-row${isSelected ? " selected" : ""}`}
                  style={{ gridTemplateColumns: `36px repeat(${chapterTranslations.length}, minmax(0, 1fr))` }}
                  onClick={() => onSelectNode(a.id)}
                >
                  <span className="vnum">{a.verse}</span>
                  {chapterTranslations.map((t) => {
                    const v = byTr.get(t);
                    const lang = TRANSLATIONS[t]?.lang ?? "en";
                    return (
                      <div key={t} className={`parallel-cell lang-${lang}`} lang={lang}>
                        {v ? v.text : <span className="missing-witness">—</span>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`reader-content ${measureClass}`}>
            <div className={`chapter-body lang-${activeTranslationLang}`} lang={activeTranslationLang}>
              {chapterVerses.map((a) => {
                const v = (snap.versesByAnchor.get(a.id) ?? []).find((x) => x.translation === translation);
                if (!v) return null;
                const isSelected = a.id === selected;
                const xrefCount = snap.xrefCountByAnchor.get(a.id) ?? 0;
                const commCount = snap.fragmentsByAnchor.get(a.id)?.length ?? 0;

                return (
                  <div
                    key={a.id}
                    id={`verse-${a.id}`}
                    className={`verse-row${isSelected ? " selected" : ""}`}
                    onClick={() => onSelectNode(a.id)}
                  >
                    <span className="vnum">{a.verse}</span>
                    <span className="vtext">{v.text}</span>
                    {readingPrefs.showMarginHints && (xrefCount > 0 || commCount > 0) && (
                      <span className="verse-margin">
                        {xrefCount > 0 && (
                          <button
                            type="button"
                            className="margin-chip xref"
                            title={`${xrefCount} cross-references`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectNode(a.id);
                              onOpenGraphTab();
                            }}
                          >
                            <GitBranch size={10} />
                            <span>{xrefCount}</span>
                          </button>
                        )}
                        {commCount > 0 && (
                          <button
                            type="button"
                            className="margin-chip comm"
                            title={`${commCount} patristic commentaries & citations`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectNode(a.id);
                              onOpenWitnessTab();
                            }}
                          >
                            <MessageSquareText size={10} />
                            <span>{commCount}</span>
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <footer className="reader-footer-nav">
              <button
                type="button"
                className="ctrl-btn"
                disabled={chapterIdx <= 0}
                onClick={() => chapterIdx > 0 && onChangeChapter(chapters[chapterIdx - 1])}
              >
                <ChevronLeft size={14} />
                <span>Previous chapter</span>
              </button>
              <span className="reader-footer-attr">
                DRB (PD) · Vulgate (PD) · SBLGNT · OpenBible (CC BY 4.0) · CCEL/Catena (PD)
              </span>
              <button
                type="button"
                className="ctrl-btn"
                disabled={chapterIdx < 0 || chapterIdx >= chapters.length - 1}
                onClick={() => chapterIdx < chapters.length - 1 && onChangeChapter(chapters[chapterIdx + 1])}
              >
                <span>Next chapter</span>
                <ChevronRight size={14} />
              </button>
            </footer>
          </div>
        )}
      </div>
    </section>
  );
}
