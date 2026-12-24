import { useRef, useState } from "react";
import { AlertTriangle, BookOpen, ChevronDown, ChevronRight, Send, Sparkles, Trash2 } from "lucide-react";
import { askSidecar, type AskCitation, type AskResult, type SidecarHealth } from "../data/sidecar";
import type { Snapshot } from "../data/snapshot";

type AskTurn = {
  id: number;
  question: string;
  focusLabel: string;
  result?: AskResult;
  error?: string;
  pending?: boolean;
};

function AnswerText({
  answer,
  citations,
  onCite,
}: {
  answer: string;
  citations: AskCitation[];
  onCite: (target: string) => void;
}) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  return (
    <>
      {answer.split(/(\[\d+\])/g).map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        const c = byN.get(Number(m[1]));
        if (!c) {
          return (
            <span key={i} className="cite-invalid" title="Unverified citation outside supplied context">
              [{m[1]}]
            </span>
          );
        }
        const target = c.anchor ?? c.id;
        return (
          <button
            key={i}
            type="button"
            className="cite-ref"
            title={`${c.label} — click to open in Reader`}
            disabled={!target}
            onClick={() => target && onCite(target)}
          >
            [{c.n}]
          </button>
        );
      })}
    </>
  );
}

type Props = {
  snap: Snapshot;
  focusId: string | null;
  focusLabel: string;
  sidecarOnline: boolean | null;
  sidecarHealth: SidecarHealth | null;
  onNavigate: (id: string) => void;
  onSidecarState: (ok: boolean) => void;
};

export function AskPane({
  snap,
  focusId,
  focusLabel,
  sidecarOnline,
  sidecarHealth,
  onNavigate,
  onSidecarState,
}: Props) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [asking, setAsking] = useState(false);
  const [openContextTurn, setOpenContextTurn] = useState<number | null>(null);
  const seqRef = useRef(1);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const starterPrompts = focusLabel
    ? [
        `Who does ${focusLabel} quote or fulfill from the Old Testament?`,
        `Summarize what the Church Fathers say about ${focusLabel}.`,
        `Compare the Douay-Rheims, Vulgate, and Greek witnesses for ${focusLabel}.`,
      ]
    : [
        "Explain the Christological use of Isaiah 7:14 in Matthew.",
        "How does the Catena Aurea interpret the Prologue of John?",
      ];

  const submit = async (customPrompt?: string) => {
    const q = (customPrompt ?? question).trim() || `Explain ${focusLabel || "the selected passage"}.`;
    if (asking) return;
    const turnId = seqRef.current++;
    setTurns((prev) => [...prev, { id: turnId, question: q, focusLabel, pending: true }]);
    if (!customPrompt) setQuestion("");
    setAsking(true);
    window.setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" }), 30);

    try {
      const result = await askSidecar(q, focusId);
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, result, pending: false } : t))
      );
      onSidecarState(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, error: msg, pending: false } : t))
      );
      onSidecarState(false);
    } finally {
      setAsking(false);
      window.setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" }), 40);
    }
  };

  const handleCite = (target: string) => {
    if (target.startsWith("cf:") || snap.fragmentsById.has(target)) {
      onNavigate(target);
    }
  };

  return (
    <div className="ask-studio">
      <div className="ask-studio-head">
        <div className="ask-focus-pill">
          <BookOpen size={12} />
          <span>Focus: {focusLabel || "Full corpus"}</span>
        </div>
        <div className="ask-head-right">
          <span className={`ask-model-tag${sidecarOnline === false ? " offline" : ""}`}>
            <Sparkles size={11} />
            <span>
              {sidecarOnline === true
                ? sidecarHealth?.model_resolved ?? "Ollama local"
                : sidecarOnline === false
                  ? "Sidecar offline"
                  : "Checking…"}
            </span>
          </span>
          {turns.length > 0 && (
            <button
              type="button"
              className="mini-icon-btn"
              onClick={() => setTurns([])}
              disabled={asking}
              title="Clear study thread"
              aria-label="Clear study thread"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {sidecarOnline === false && (
        <div className="ask-offline-banner">
          <AlertTriangle size={14} className="offline-icon" />
          <div>
            <strong>Local AI sidecar is offline.</strong> Start it locally (no cloud AI is used):
            <code>cd pipeline &amp;&amp; ../.venv/bin/python -m sensus_pipeline.sidecar</code>
          </div>
        </div>
      )}

      <div className="ask-thread">
        {turns.length === 0 ? (
          <div className="ask-welcome">
            <p className="ask-welcome-title">Constrained-Citation Corpus Study</p>
            <p className="ask-welcome-note">
              Answers are grounded strictly in Kuzu graph retrieval. Every <code>[n]</code> citation is
              verified server-side and opens directly in the Reader on the left.
            </p>
            <div className="starter-prompts">
              {starterPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="starter-chip"
                  disabled={asking}
                  onClick={() => submit(p)}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => {
            const ctxOpen = openContextTurn === turn.id;
            return (
              <div key={turn.id} className="ask-turn">
                <div className="ask-q-bubble">
                  <div className="ask-q-text">{turn.question}</div>
                  {turn.focusLabel && <span className="ask-q-focus">{turn.focusLabel}</span>}
                </div>

                {turn.pending && (
                  <div className="ask-a-card pending">
                    <span className="thinking-dots">Retrieving corpus context &amp; generating local answer…</span>
                  </div>
                )}

                {turn.error && (
                  <div className="ask-a-card error-card">
                    <p className="error">{turn.error}</p>
                  </div>
                )}

                {turn.result && (
                  <div className="ask-a-card">
                    <div className="ask-answer">
                      <AnswerText
                        answer={turn.result.answer}
                        citations={turn.result.citations}
                        onCite={handleCite}
                      />
                    </div>

                    {turn.result.invalid_citations.length > 0 && (
                      <p className="ask-warn">
                        Filtered ungrounded citations outside supplied context:{" "}
                        {turn.result.invalid_citations.join(", ")}
                      </p>
                    )}

                    {turn.result.citations.length > 0 && (
                      <div className="ask-citations">
                        {turn.result.citations.map((c) => (
                          <button
                            key={c.n}
                            type="button"
                            className="cite-chip"
                            title={`${c.label} — open in Reader`}
                            onClick={() => handleCite(c.anchor ?? c.id)}
                          >
                            <span className="cite-n">[{c.n}]</span>
                            <span className="cite-label">{c.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="ask-turn-footer">
                      <button
                        type="button"
                        className="context-audit-btn"
                        onClick={() => setOpenContextTurn(ctxOpen ? null : turn.id)}
                      >
                        {ctxOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        <span>
                          {turn.result.citations.length} cited · {turn.result.context_entries} supplied context entries
                        </span>
                      </button>
                      <span className="ask-model-mini">{turn.result.model}</span>
                    </div>

                    {ctxOpen && turn.result.citations.length > 0 && (
                      <div className="context-audit-list">
                        {turn.result.citations.map((c) => (
                          <div key={c.n} className="context-audit-item">
                            <div className="context-audit-head">
                              <span className="cite-n">[{c.n}]</span>
                              <strong>{c.label}</strong>
                              <span className="context-kind">{c.kind}</span>
                            </div>
                            <p>{c.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={threadEndRef} />
      </div>

      <form
        className="ask-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          className="ask-input"
          rows={2}
          placeholder={
            focusLabel
              ? `Ask about ${focusLabel} or anything in the corpus… (⌘Enter to send)`
              : "Ask about Scripture, the Fathers, or the Summa… (⌘Enter to send)"
          }
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="ask-composer-bar">
          <span className="ask-composer-hint">100% local · Kuzu + Ollama</span>
          <button type="submit" className="ctrl-btn primary" disabled={asking}>
            <Send size={13} />
            <span>{asking ? "Thinking…" : "Ask"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
