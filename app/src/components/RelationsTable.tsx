import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, Plus } from "lucide-react";
import { edgeColor, edgeLabel } from "../data/canon";
import type { Snapshot } from "../data/snapshot";
import type { EdgeDetail } from "./GraphPane";

export type RelationRow = EdgeDetail & {
  id: string;
  otherId: string;
  otherLabel: string;
  preview: string;
  isAnchor: boolean;
};

type SortCol = "otherLabel" | "type" | "method" | "confidence" | "source";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

type Props = {
  rows: RelationRow[];
  snap: Snapshot;
  isDark: boolean;
  expanded: string[];
  onNavigate: (id: string) => void;
  onExpand: (id: string) => void;
  onInspectEdge: (detail: EdgeDetail) => void;
};

export function RelationsTable({
  rows,
  isDark,
  expanded,
  onNavigate,
  onExpand,
  onInspectEdge,
}: Props) {
  const captionId = useId();
  const [sortCol, setSortCol] = useState<SortCol>("confidence");
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");
  const [announcement, setAnnouncement] = useState("");

  const toggleSort = (col: SortCol, label: string) => {
    const nextDir: "ascending" | "descending" =
      sortCol === col ? (sortDir === "ascending" ? "descending" : "ascending") : col === "confidence" ? "descending" : "ascending";
    setSortCol(col);
    setSortDir(nextDir);
    setAnnouncement(`Sorted by ${label}, ${nextDir}, ${rows.length} relations`);
  };

  const sortedRows = useMemo(() => {
    const factor = sortDir === "ascending" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sortCol === "confidence") return factor * (a.confidence - b.confidence);
      return factor * collator.compare(String(a[sortCol]), String(b[sortCol]));
    });
  }, [rows, sortCol, sortDir]);

  const sortIcon = (col: SortCol) => {
    if (sortCol !== col) return <ArrowUpDown size={11} className="sort-icon idle" aria-hidden="true" />;
    return sortDir === "ascending"
      ? <ArrowUp size={11} className="sort-icon active" aria-hidden="true" />
      : <ArrowDown size={11} className="sort-icon active" aria-hidden="true" />;
  };

  const expandedSet = useMemo(() => new Set(expanded), [expanded]);

  if (rows.length === 0) {
    return (
      <div className="rel-table-empty">
        No relations match the current filters for this passage.
      </div>
    );
  }

  return (
    <div className="rel-table-wrap" role="region" aria-labelledby={captionId} tabIndex={0}>
      <span role="status" className="sr-only">
        {announcement}
      </span>
      <table className="rel-table">
        <caption id={captionId} className="sr-only">
          Context graph relations and provenance
        </caption>
        <thead>
          <tr>
            <th scope="col" aria-sort={sortCol === "otherLabel" ? sortDir : undefined}>
              <button
                type="button"
                aria-description="Sortable"
                onClick={() => toggleSort("otherLabel", "Passage or fragment")}
              >
                <span>Connected Node</span>
                {sortIcon("otherLabel")}
              </button>
            </th>
            <th scope="col" aria-sort={sortCol === "type" ? sortDir : undefined}>
              <button
                type="button"
                aria-description="Sortable"
                onClick={() => toggleSort("type", "Relation type")}
              >
                <span>Relation</span>
                {sortIcon("type")}
              </button>
            </th>
            <th scope="col" aria-sort={sortCol === "method" ? sortDir : undefined}>
              <button
                type="button"
                aria-description="Sortable"
                onClick={() => toggleSort("method", "Provenance method")}
              >
                <span>Method</span>
                {sortIcon("method")}
              </button>
            </th>
            <th scope="col" aria-sort={sortCol === "confidence" ? sortDir : undefined}>
              <button
                type="button"
                aria-description="Sortable"
                onClick={() => toggleSort("confidence", "Confidence")}
              >
                <span>Conf.</span>
                {sortIcon("confidence")}
              </button>
            </th>
            <th scope="col" aria-sort={sortCol === "source" ? sortDir : undefined}>
              <button
                type="button"
                aria-description="Sortable"
                onClick={() => toggleSort("source", "Source")}
              >
                <span>Source</span>
                {sortIcon("source")}
              </button>
            </th>
            <th scope="col" className="col-actions">Actions</th>
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((r) => (
            <tr key={r.id} onClick={() => onInspectEdge(r)}>
              <td className="rel-node-cell">
                <div className="rel-node-title">{r.otherLabel}</div>
                {r.preview && <div className="rel-node-preview">{r.preview}</div>}
              </td>
              <td>
                <span className="rel-type-pill">
                  <span
                    className="chip-dot"
                    style={{ background: edgeColor(r.type, isDark) }}
                    aria-hidden="true"
                  />
                  <span>{edgeLabel(r.type, true)}</span>
                </span>
              </td>
              <td>
                <span className={`method ${r.method}`}>{r.method}</span>
              </td>
              <td className="mono" data-value={r.confidence}>
                <div className="rel-conf-cell">
                  <span className="conf-meter" aria-hidden="true">
                    <span style={{ width: `${Math.round(r.confidence * 100)}%` }} />
                  </span>
                  <span>{Math.round(r.confidence * 100)}%</span>
                </div>
              </td>
              <td className="rel-source-cell" title={r.evidence || r.source}>
                {r.source}
              </td>
              <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                <div className="rel-row-actions">
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => onNavigate(r.otherId)}
                    title={`Open ${r.otherLabel} in Reader`}
                    aria-label={`Open ${r.otherLabel} in Reader`}
                  >
                    <ArrowUpRight size={13} />
                  </button>
                  {r.isAnchor && (
                    <button
                      type="button"
                      className={`mini-icon-btn${expandedSet.has(r.otherId) ? " active" : ""}`}
                      onClick={() => onExpand(r.otherId)}
                      title="Expand neighbors in graph"
                      aria-label={`Expand ${r.otherLabel} in graph`}
                    >
                      <Plus size={13} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
