// Fast local offline search across canon books, works, verses, and fragments.
import { CANON_BOOKS, cleanTitle, formatAnchorRef, parseReference, type ParsedReference } from "./canon";
import type { Snapshot, Work } from "./snapshot";

export type LocalVerseHit = {
  anchorId: string;
  label: string;
  translation: string;
  text: string;
  score: number;
};

export type LocalFragmentHit = {
  id: string;
  workId: string;
  workShort: string;
  label: string;
  text: string;
  score: number;
};

export type LocalSearchResults = {
  references: ParsedReference[];
  books: { osis: string; name: string; testament: string; category: string }[];
  works: Work[];
  verses: LocalVerseHit[];
  fragments: LocalFragmentHit[];
};

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "what", "who", "how",
  "in", "of", "to", "a", "an", "on", "by", "as", "at", "be", "it", "is", "are",
]);

function tokenize(query: string): string[] {
  return [...new Set(
    query
      .toLowerCase()
      .split(/[^a-z0-9\u0370-\u03ff\u1f00-\u1fff]+/u)
      .filter((t) => t.length >= 2 && !STOP.has(t))
  )].slice(0, 6);
}

export function searchSnapshotLocal(query: string, snap: Snapshot, limit = 10): LocalSearchResults {
  const q = query.trim();
  if (!q) {
    return { references: [], books: [], works: [], verses: [], fragments: [] };
  }

  const references = parseReference(q, snap);
  const qLower = q.toLowerCase();

  const books = CANON_BOOKS.filter(
    (b) =>
      b.name.toLowerCase().includes(qLower) ||
      b.osis.toLowerCase().includes(qLower) ||
      (b.aliases ?? []).some((a) => a.toLowerCase().includes(qLower))
  )
    .slice(0, 5)
    .map((b) => ({ osis: b.osis, name: b.name, testament: b.testament, category: b.category }));

  const works = snap.works
    .filter((w) => {
      const hay = `${w.short ?? ""} ${cleanTitle(w.title)} ${w.author}`.toLowerCase();
      return hay.includes(qLower);
    })
    .slice(0, 6);

  const tokens = tokenize(q);
  const verses: LocalVerseHit[] = [];
  const fragments: LocalFragmentHit[] = [];

  if (tokens.length > 0 && q.length >= 3) {
    // Search DRB first (or all translations if non-ASCII Greek query)
    const isGreek = /[\u0370-\u03ff\u1f00-\u1fff]/u.test(q);
    for (const a of snap.anchors) {
      const list = snap.versesByAnchor.get(a.id);
      if (!list) continue;
      for (const v of list) {
        if (isGreek ? v.translation !== "sblgnt" && v.translation !== "lxx" : v.translation !== "drb" && v.translation !== "vulg") {
          continue;
        }
        const hay = v.text.toLowerCase();
        let score = 0;
        if (hay.includes(qLower)) score += 3;
        for (const t of tokens) {
          if (hay.includes(t)) score += 1;
        }
        if (score >= tokens.length) {
          verses.push({
            anchorId: a.id,
            label: formatAnchorRef(a),
            translation: v.translation,
            text: v.text,
            score,
          });
          break; // one hit per anchor
        }
      }
      if (verses.length >= 40) break;
    }

    for (const f of snap.fragments) {
      const hayLabel = f.label.toLowerCase();
      const hayText = f.text.toLowerCase();
      let score = 0;
      if (hayLabel.includes(qLower)) score += 4;
      if (hayText.includes(qLower)) score += 2;
      for (const t of tokens) {
        if (hayLabel.includes(t)) score += 1.5;
        else if (hayText.includes(t)) score += 1;
      }
      if (score >= tokens.length) {
        const w = snap.worksById.get(f.work);
        fragments.push({
          id: f.id,
          workId: f.work,
          workShort: w?.short ?? f.work,
          label: f.label,
          text: f.text.slice(0, 220),
          score,
        });
      }
      if (fragments.length >= 40) break;
    }
  }

  verses.sort((a, b) => b.score - a.score);
  fragments.sort((a, b) => b.score - a.score);

  return {
    references,
    books,
    works,
    verses: verses.slice(0, limit),
    fragments: fragments.slice(0, limit),
  };
}
