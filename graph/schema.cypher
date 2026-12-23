// lectio graph schema — Kuzu (embedded Cypher), v1
// Invariant: every edge carries provenance {source, method, confidence, evidence}
// where method ∈ {curated, computed, inferred}. No edge without provenance.

// ── Nodes ────────────────────────────────────────────────────────────────

// Translation-independent canon-frame anchor. Cross-references live here.
CREATE NODE TABLE IF NOT EXISTS Anchor(
  id STRING,              // cf:Matt.1:23  (Vulgate enumeration)
  book STRING,            // OSIS book code
  chapter INT32,
  verse INT32,
  PRIMARY KEY(id)
);

// A verse in a specific translation, rendering one Anchor.
CREATE NODE TABLE IF NOT EXISTS Verse(
  id STRING,              // drb:Matt.1:23 | vulg:Matt.1:23 | lxx:Matt.1:23 | sblgnt:Matt.1:23
  translation STRING,
  book STRING,
  chapter INT32,
  verse INT32,
  text STRING,
  PRIMARY KEY(id)
);

// An extrabiblical work (patristic text, pseudepigraphon, scholastic work, DSS document).
CREATE NODE TABLE IF NOT EXISTS Work(
  id STRING,              // work:catena-aurea | work:1enoch | urn:cts:... where available
  title STRING,
  author STRING,
  era STRING,
  lang STRING,
  license STRING,
  PRIMARY KEY(id)
);

// A citable fragment of a Work (e.g., one Catena Aurea fragment, one homily section).
CREATE NODE TABLE IF NOT EXISTS Fragment(
  id STRING,              // frag:catena-aurea:Matt.1:23:jerome
  work STRING,
  label STRING,
  text STRING,
  PRIMARY KEY(id)
);

CREATE NODE TABLE IF NOT EXISTS Person(id STRING, name STRING, PRIMARY KEY(id));
CREATE NODE TABLE IF NOT EXISTS Place(id STRING, name STRING, PRIMARY KEY(id));
CREATE NODE TABLE IF NOT EXISTS Concept(id STRING, name STRING, PRIMARY KEY(id));
CREATE NODE TABLE IF NOT EXISTS Event(id STRING, name STRING, PRIMARY KEY(id));

// ── Edges ────────────────────────────────────────────────────────────────

CREATE REL TABLE IF NOT EXISTS RENDERS(FROM Verse TO Anchor);

// Verse↔Verse edges live on Anchors so they survive translation differences.
CREATE REL TABLE IF NOT EXISTS QUOTES(
  FROM Anchor TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS FULFILLS(
  FROM Anchor TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS ALLUDES_TO(
  FROM Anchor TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS CROSS_REFERENCES(
  FROM Anchor TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS PARALLEL(
  FROM Anchor TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);

// Extrabiblical commentary/citation.
CREATE REL TABLE IF NOT EXISTS COMMENTS_ON(
  FROM Fragment TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS WORK_QUOTES(
  FROM Fragment TO Anchor, source STRING, method STRING, confidence DOUBLE, evidence STRING);

// Language-level links between translations (translation-specific by nature).
CREATE REL TABLE IF NOT EXISTS LEXICAL_LINK(
  FROM Verse TO Verse, lemma STRING, lang STRING, source STRING, method STRING,
  confidence DOUBLE, evidence STRING);

// Entity mentions.
CREATE REL TABLE IF NOT EXISTS MENTIONS_PERSON(
  FROM Anchor TO Person, source STRING, method STRING, confidence DOUBLE, evidence STRING);
CREATE REL TABLE IF NOT EXISTS MENTIONS_PLACE(
  FROM Anchor TO Place, source STRING, method STRING, confidence DOUBLE, evidence STRING);

// v1.1 candidates (deferred): LITURGICAL_USE (lectionary), THEMATIC_LINK (Concept),
// NARRATES (Anchor→Event).
