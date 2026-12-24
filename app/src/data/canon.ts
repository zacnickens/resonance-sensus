// Catholic 73-book canon metadata (Vulgate/Douay-Rheims canon frame),
// passage reference parser, work catalog grouping, and P3-ready display registries.
import type { Anchor, Snapshot, Work } from "./snapshot";

export type BookMeta = {
  osis: string;
  name: string;
  testament: "OT" | "NT";
  category:
    | "Pentateuch"
    | "Historical"
    | "Wisdom"
    | "Prophets"
    | "Gospels"
    | "Pauline"
    | "Catholic Epistles"
    | "Apocalypse";
  deuterocanon: boolean;
  chapters: number;
  aliases?: string[];
  notes?: string;
};

export const CANON_BOOKS: BookMeta[] = [
  { osis: "Gen", name: "Genesis", testament: "OT", category: "Pentateuch", deuterocanon: false, chapters: 50, aliases: ["gn", "ge"] },
  { osis: "Exod", name: "Exodus", testament: "OT", category: "Pentateuch", deuterocanon: false, chapters: 40, aliases: ["ex", "exo"] },
  { osis: "Lev", name: "Leviticus", testament: "OT", category: "Pentateuch", deuterocanon: false, chapters: 27, aliases: ["lv", "le"] },
  { osis: "Num", name: "Numbers", testament: "OT", category: "Pentateuch", deuterocanon: false, chapters: 36, aliases: ["nm", "nu"] },
  { osis: "Deut", name: "Deuteronomy", testament: "OT", category: "Pentateuch", deuterocanon: false, chapters: 34, aliases: ["dt", "deu"] },
  { osis: "Josh", name: "Joshua", testament: "OT", category: "Historical", deuterocanon: false, chapters: 24, aliases: ["jos", "jsh"] },
  { osis: "Judg", name: "Judges", testament: "OT", category: "Historical", deuterocanon: false, chapters: 21, aliases: ["jdg", "jg"] },
  { osis: "Ruth", name: "Ruth", testament: "OT", category: "Historical", deuterocanon: false, chapters: 4, aliases: ["ru", "rth"] },
  { osis: "1Sam", name: "1 Samuel", testament: "OT", category: "Historical", deuterocanon: false, chapters: 31, aliases: ["1sm", "1sa", "1 samuel", "1 regum"], notes: "Vulgate: 1 Kings (1 Regum)" },
  { osis: "2Sam", name: "2 Samuel", testament: "OT", category: "Historical", deuterocanon: false, chapters: 24, aliases: ["2sm", "2sa", "2 samuel", "2 regum"], notes: "Vulgate: 2 Kings (2 Regum)" },
  { osis: "1Kgs", name: "1 Kings", testament: "OT", category: "Historical", deuterocanon: false, chapters: 22, aliases: ["1kg", "1ki", "1 kings", "3 regum"], notes: "Vulgate: 3 Kings (3 Regum)" },
  { osis: "2Kgs", name: "2 Kings", testament: "OT", category: "Historical", deuterocanon: false, chapters: 25, aliases: ["2kg", "2ki", "2 kings", "4 regum"], notes: "Vulgate: 4 Kings (4 Regum)" },
  { osis: "1Chr", name: "1 Chronicles", testament: "OT", category: "Historical", deuterocanon: false, chapters: 29, aliases: ["1ch", "1 chronicles", "1 par"], notes: "Vulgate: 1 Paralipomenon" },
  { osis: "2Chr", name: "2 Chronicles", testament: "OT", category: "Historical", deuterocanon: false, chapters: 36, aliases: ["2ch", "2 chronicles", "2 par"], notes: "Vulgate: 2 Paralipomenon" },
  { osis: "Ezra", name: "Ezra", testament: "OT", category: "Historical", deuterocanon: false, chapters: 10, aliases: ["ezr", "1 esdras"], notes: "Vulgate: 1 Esdras" },
  { osis: "Neh", name: "Nehemiah", testament: "OT", category: "Historical", deuterocanon: false, chapters: 13, aliases: ["ne", "2 esdras"], notes: "Vulgate: 2 Esdras" },
  { osis: "Tob", name: "Tobit", testament: "OT", category: "Historical", deuterocanon: true, chapters: 14, aliases: ["tb", "tobias"] },
  { osis: "Jdt", name: "Judith", testament: "OT", category: "Historical", deuterocanon: true, chapters: 16, aliases: ["jdth", "jud"] },
  { osis: "Esth", name: "Esther", testament: "OT", category: "Historical", deuterocanon: false, chapters: 16, aliases: ["est", "es"], notes: "Ch. 11–16 deuterocanonical additions" },
  { osis: "Job", name: "Job", testament: "OT", category: "Historical", deuterocanon: false, chapters: 42, aliases: ["jb"] },
  { osis: "Ps", name: "Psalms", testament: "OT", category: "Wisdom", deuterocanon: false, chapters: 150, aliases: ["psa", "psalm", "pss"], notes: "Vulgate/LXX numbering (canon frame)" },
  { osis: "Prov", name: "Proverbs", testament: "OT", category: "Wisdom", deuterocanon: false, chapters: 31, aliases: ["pr", "prv", "pro"] },
  { osis: "Eccl", name: "Ecclesiastes", testament: "OT", category: "Wisdom", deuterocanon: false, chapters: 12, aliases: ["ecc", "qoh", "qoheleth"] },
  { osis: "Song", name: "Song of Songs", testament: "OT", category: "Wisdom", deuterocanon: false, chapters: 8, aliases: ["sg", "sos", "cant", "canticles", "canticle of canticles"] },
  { osis: "Wis", name: "Wisdom", testament: "OT", category: "Wisdom", deuterocanon: true, chapters: 19, aliases: ["ws", "wisdom of solomon"] },
  { osis: "Sir", name: "Sirach", testament: "OT", category: "Wisdom", deuterocanon: true, chapters: 51, aliases: ["ecclus", "ecclesiasticus", "ben sira"], notes: "a.k.a. Ecclesiasticus" },
  { osis: "Isa", name: "Isaiah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 66, aliases: ["is", "isaias"] },
  { osis: "Jer", name: "Jeremiah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 52, aliases: ["jr", "jeremias"] },
  { osis: "Lam", name: "Lamentations", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 5, aliases: ["la", "lm"] },
  { osis: "Bar", name: "Baruch", testament: "OT", category: "Prophets", deuterocanon: true, chapters: 6, aliases: ["ba"] },
  { osis: "Ezek", name: "Ezekiel", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 48, aliases: ["ez", "eze", "ezechiel"] },
  { osis: "Dan", name: "Daniel", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 14, aliases: ["dn", "da"], notes: "Ch. 13–14 deuterocanonical (Susanna, Bel)" },
  { osis: "Hos", name: "Hosea", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 14, aliases: ["ho", "osee"] },
  { osis: "Joel", name: "Joel", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 3, aliases: ["jl", "joe"] },
  { osis: "Amos", name: "Amos", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 9, aliases: ["am"] },
  { osis: "Obad", name: "Obadiah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 1, aliases: ["ob", "abdias"] },
  { osis: "Jonah", name: "Jonah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 4, aliases: ["jon", "jnh", "jonas"] },
  { osis: "Mic", name: "Micah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 7, aliases: ["mi", "micheas"] },
  { osis: "Nah", name: "Nahum", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 3, aliases: ["na"] },
  { osis: "Hab", name: "Habakkuk", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 3, aliases: ["hb", "habacuc"] },
  { osis: "Zeph", name: "Zephaniah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 3, aliases: ["zep", "soph", "sophonias"] },
  { osis: "Hag", name: "Haggai", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 2, aliases: ["hg", "aggeus"] },
  { osis: "Zech", name: "Zechariah", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 14, aliases: ["zec", "zach", "zacharias"] },
  { osis: "Mal", name: "Malachi", testament: "OT", category: "Prophets", deuterocanon: false, chapters: 4, aliases: ["ml", "malachias"] },
  { osis: "1Macc", name: "1 Maccabees", testament: "OT", category: "Prophets", deuterocanon: true, chapters: 16, aliases: ["1mc", "1ma", "1 maccabees", "1 machabees"] },
  { osis: "2Macc", name: "2 Maccabees", testament: "OT", category: "Prophets", deuterocanon: true, chapters: 15, aliases: ["2mc", "2ma", "2 maccabees", "2 machabees"] },
  { osis: "Matt", name: "Matthew", testament: "NT", category: "Gospels", deuterocanon: false, chapters: 28, aliases: ["mt", "mat"] },
  { osis: "Mark", name: "Mark", testament: "NT", category: "Gospels", deuterocanon: false, chapters: 16, aliases: ["mk", "mrk", "mr"] },
  { osis: "Luke", name: "Luke", testament: "NT", category: "Gospels", deuterocanon: false, chapters: 24, aliases: ["lk", "luk", "lu"] },
  { osis: "John", name: "John", testament: "NT", category: "Gospels", deuterocanon: false, chapters: 21, aliases: ["jn", "joh", "jhn"] },
  { osis: "Acts", name: "Acts", testament: "NT", category: "Gospels", deuterocanon: false, chapters: 28, aliases: ["ac", "act", "acts of the apostles"] },
  { osis: "Rom", name: "Romans", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 16, aliases: ["rm", "ro"] },
  { osis: "1Cor", name: "1 Corinthians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 16, aliases: ["1co", "1 cor", "1 corinthians"] },
  { osis: "2Cor", name: "2 Corinthians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 13, aliases: ["2co", "2 cor", "2 corinthians"] },
  { osis: "Gal", name: "Galatians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 6, aliases: ["ga"] },
  { osis: "Eph", name: "Ephesians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 6, aliases: ["ep"] },
  { osis: "Phil", name: "Philippians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 4, aliases: ["php", "pp"] },
  { osis: "Col", name: "Colossians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 4, aliases: ["co"] },
  { osis: "1Thess", name: "1 Thessalonians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 5, aliases: ["1th", "1 thes", "1 thessalonians"] },
  { osis: "2Thess", name: "2 Thessalonians", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 3, aliases: ["2th", "2 thes", "2 thessalonians"] },
  { osis: "1Tim", name: "1 Timothy", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 6, aliases: ["1ti", "1 tim", "1 timothy"] },
  { osis: "2Tim", name: "2 Timothy", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 4, aliases: ["2ti", "2 tim", "2 timothy"] },
  { osis: "Titus", name: "Titus", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 3, aliases: ["ti", "tit"] },
  { osis: "Phlm", name: "Philemon", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 1, aliases: ["phm", "pm"] },
  { osis: "Heb", name: "Hebrews", testament: "NT", category: "Pauline", deuterocanon: false, chapters: 13, aliases: ["he"] },
  { osis: "Jas", name: "James", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 5, aliases: ["jm", "jam", "jac"] },
  { osis: "1Pet", name: "1 Peter", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 5, aliases: ["1pt", "1pe", "1 pet", "1 peter"] },
  { osis: "2Pet", name: "2 Peter", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 3, aliases: ["2pt", "2pe", "2 pet", "2 peter"] },
  { osis: "1John", name: "1 John", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 5, aliases: ["1jn", "1jo", "1 john"] },
  { osis: "2John", name: "2 John", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 1, aliases: ["2jn", "2jo", "2 john"] },
  { osis: "3John", name: "3 John", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 1, aliases: ["3jn", "3jo", "3 john"] },
  { osis: "Jude", name: "Jude", testament: "NT", category: "Catholic Epistles", deuterocanon: false, chapters: 1, aliases: ["jd", "jud"] },
  { osis: "Rev", name: "Revelation", testament: "NT", category: "Apocalypse", deuterocanon: false, chapters: 22, aliases: ["re", "rv", "apoc", "apocalypse"] },
];

export const BOOK_BY_OSIS = new Map<string, BookMeta>(CANON_BOOKS.map((b) => [b.osis, b]));

export function bookName(osis: string): string {
  return BOOK_BY_OSIS.get(osis)?.name ?? osis;
}

export function formatAnchorRef(a: Pick<Anchor, "book" | "chapter" | "verse">, compact = false): string {
  return `${compact ? a.book : bookName(a.book)} ${a.chapter}:${a.verse}`;
}

export function cleanTitle(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export type TranslationMeta = {
  code: string;
  label: string;
  short: string;
  lang: "en" | "la" | "grc";
  order: number;
};

export const TRANSLATIONS: Record<string, TranslationMeta> = {
  drb: { code: "drb", label: "Douay-Rheims", short: "DRB", lang: "en", order: 1 },
  vulg: { code: "vulg", label: "Clementine Vulgate", short: "Vulgate", lang: "la", order: 2 },
  sblgnt: { code: "sblgnt", label: "SBL Greek NT", short: "Greek NT", lang: "grc", order: 3 },
  lxx: { code: "lxx", label: "Septuagint (LXX)", short: "LXX", lang: "grc", order: 4 },
};

export function translationLabel(code: string, short = false): string {
  const t = TRANSLATIONS[code];
  if (!t) return code.toUpperCase();
  return short ? t.short : t.label;
}

export function sortTranslations(codes: Iterable<string>): string[] {
  return [...codes].sort((a, b) => (TRANSLATIONS[a]?.order ?? 99) - (TRANSLATIONS[b]?.order ?? 99) || a.localeCompare(b));
}

export type EdgeTypeMeta = {
  type: string;
  label: string;
  short: string;
  colorDark: string;
  colorLight: string;
  undirected?: boolean;
};

export const EDGE_TYPE_REGISTRY: EdgeTypeMeta[] = [
  { type: "CROSS_REFERENCES", label: "Cross-reference", short: "Cross-ref", colorDark: "#6395f2", colorLight: "#2c5db8", undirected: true },
  { type: "COMMENTS_ON", label: "Commentary", short: "Commentary", colorDark: "#e2ae48", colorLight: "#9c6812" },
  { type: "WORK_QUOTES", label: "Patristic citation", short: "Patristic", colorDark: "#c077e3", colorLight: "#7c3ba0" },
  { type: "QUOTES", label: "Direct quote", short: "Quotes", colorDark: "#4ac18b", colorLight: "#1e7a50" },
  { type: "FULFILLS", label: "Fulfillment", short: "Fulfills", colorDark: "#38b2ac", colorLight: "#166f6b" },
  { type: "ALLUDES_TO", label: "Allusion", short: "Allusion", colorDark: "#8f9cae", colorLight: "#546171", undirected: true },
  { type: "PARALLEL", label: "Parallel", short: "Parallel", colorDark: "#798fa8", colorLight: "#4b627a", undirected: true },
  { type: "LEXICAL_LINK", label: "Lexical link", short: "Lexical", colorDark: "#e07a5f", colorLight: "#b2472b", undirected: true },
];

export const EDGE_META_BY_TYPE = new Map(EDGE_TYPE_REGISTRY.map((e) => [e.type, e]));
export const UNDIRECTED_EDGE_TYPES = new Set(EDGE_TYPE_REGISTRY.filter((e) => e.undirected).map((e) => e.type));

export function edgeColor(type: string, isDark: boolean): string {
  const m = EDGE_META_BY_TYPE.get(type);
  if (!m) return isDark ? "#7c8594" : "#5c6675";
  return isDark ? m.colorDark : m.colorLight;
}

export function edgeLabel(type: string, short = false): string {
  const m = EDGE_META_BY_TYPE.get(type);
  if (!m) return type.replace(/_/g, " ").toLowerCase();
  return short ? m.short : m.label;
}

export type WorkGroupBucket = {
  id: string;
  label: string;
  works: Work[];
};

export function groupWorks(works: Work[]): WorkGroupBucket[] {
  const buckets: WorkGroupBucket[] = [
    { id: "primary", label: "Core Reference", works: [] },
    { id: "anf", label: "Ante-Nicene Fathers (ANF)", works: [] },
    { id: "npnf1", label: "Nicene & Post-Nicene I", works: [] },
    { id: "npnf2", label: "Nicene & Post-Nicene II", works: [] },
    { id: "other", label: "Second Temple & Other", works: [] },
  ];
  const byId = new Map(buckets.map((b) => [b.id, b]));
  for (const w of works) {
    if (w.id === "work:catena-aurea" || w.id === "work:summa") byId.get("primary")!.works.push(w);
    else if (w.id.startsWith("work:anf-")) byId.get("anf")!.works.push(w);
    else if (w.id.startsWith("work:npnf1-")) byId.get("npnf1")!.works.push(w);
    else if (w.id.startsWith("work:npnf2-")) byId.get("npnf2")!.works.push(w);
    else byId.get("other")!.works.push(w);
  }
  return buckets.filter((b) => b.works.length > 0);
}

/** Approximate MT → Vulgate/Canon Psalm number note for search UX. */
export function mtPsalmHint(psalmNum: number): number | null {
  if (psalmNum >= 11 && psalmNum <= 114) return psalmNum - 1;
  if (psalmNum >= 117 && psalmNum <= 146) return psalmNum - 1;
  if (psalmNum === 10) return 9;
  if (psalmNum === 115) return 113;
  if (psalmNum === 116) return 114;
  return null;
}

export type ParsedReference = {
  anchor: Anchor;
  label: string;
  note?: string;
};

const BOOK_LOOKUP: { norm: string; meta: BookMeta }[] = [];
for (const b of CANON_BOOKS) {
  const keys = [b.osis, b.name, ...(b.aliases ?? [])];
  for (const k of keys) {
    BOOK_LOOKUP.push({ norm: k.toLowerCase().replace(/[^a-z0-9]/g, ""), meta: b });
  }
}
BOOK_LOOKUP.sort((a, b) => b.norm.length - a.norm.length);

/**
 * Parse natural scripture citations such as:
 * "Matt 1:23", "mt 1 23", "1 cor 13:4", "isa 7", "Ps 110:1", "cf:Matt.1:23".
 */
export function parseReference(raw: string, snap: Snapshot): ParsedReference[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Exact canonical anchor ID
  if (trimmed.startsWith("cf:")) {
    const a = snap.anchorsById.get(trimmed);
    return a ? [{ anchor: a, label: formatAnchorRef(a) }] : [];
  }

  // Match "<book> <chapter>[:.<space><verse>]"
  const m = /^([1-3]?\s*[a-zA-Z][a-zA-Z.\s]*?)\s+(\d+)(?:[:.\s]+(\d+))?$/.exec(trimmed);
  if (!m) return [];

  const bookNorm = m[1].toLowerCase().replace(/[^a-z0-9]/g, "");
  const chapter = Number(m[2]);
  const verse = m[3] ? Number(m[3]) : 1;
  if (!bookNorm || !Number.isFinite(chapter) || chapter < 1) return [];

  const matches: BookMeta[] = [];
  const seen = new Set<string>();
  for (const entry of BOOK_LOOKUP) {
    if (entry.norm === bookNorm || entry.norm.startsWith(bookNorm)) {
      if (!seen.has(entry.meta.osis)) {
        seen.add(entry.meta.osis);
        matches.push(entry.meta);
      }
    }
  }

  const results: ParsedReference[] = [];
  for (const meta of matches.slice(0, 3)) {
    const id = `cf:${meta.osis}.${chapter}:${verse}`;
    const exact = snap.anchorsById.get(id);
    if (exact) {
      results.push({ anchor: exact, label: formatAnchorRef(exact) });
    } else if (!m[3]) {
      const firstInChap = snap.anchors.find((a) => a.book === meta.osis && a.chapter === chapter);
      if (firstInChap) results.push({ anchor: firstInChap, label: formatAnchorRef(firstInChap) });
    }

    // If Psalms, also offer the Vulgate canon-frame equivalent when MT numbering diverges
    if (meta.osis === "Ps") {
      const vulgChap = mtPsalmHint(chapter);
      if (vulgChap) {
        const alt =
          snap.anchorsById.get(`cf:Ps.${vulgChap}:${verse}`) ??
          snap.anchors.find((a) => a.book === "Ps" && a.chapter === vulgChap);
        if (alt && !results.some((r) => r.anchor.id === alt.id)) {
          results.push({
            anchor: alt,
            label: formatAnchorRef(alt),
            note: `Vulgate canon frame for MT Ps ${chapter}`,
          });
        }
      }
    }
  }
  return results;
}
