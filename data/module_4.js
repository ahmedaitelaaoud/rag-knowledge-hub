(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m4",
    number: 4,
    title: "Inverted Index & BM25 Retriever",
    sourceFile: "src/indexer.py & src/retriever.py",
    status: "complete",
    summary:
      "Build a transparent JSON inverted index with filename boosting and Lucene-style non-negative IDF statistics, then rank candidate chunks using Okapi BM25 and heapq.nlargest.",
    playgroundId: "pg-bm25",
    playgroundFocus: "bm25",
    lessons: [
      {
        id: "m4-l1",
        title: "Linear Scan vs. Inverted Index & Offset-Only JSON",
        subtitle: "Flipping doc -> terms into term -> [[chunk_id, tf], ...] for O(postings) lookup",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "إلا قلّبتي على كلمة فـ 10,000 chunk واحد بواحد، خاصك تدوز على الكل فـ كل سؤال. الفهرس المعكوس (Inverted Index) بحال الفهرس لي كاين فآخر الكتاب: كتعطيه الكلمة، كيعطيك غير الأرقام ديال الصفحات لي فيها وشحال من مرة تكرّرات. و chunks.json كنخزنو فيه غير الإزاحات [first, last] بلا النص كامل.",
          analogy:
            "بحال ملي كتقلب على 'BM25' فـ كتاب ديال 800 صفحة: كتمشي نيشان لصفحة الفهرس وتلقى 'ص 42، ص 190' بلا ما تقرا الكتاب كامل."
        },
        firstPrinciples: [
          {
            heading: "Why an inverted index beats linear scanning",
            paragraphs: [
              "A linear scan checks every chunk and every word in O(N * L) time per query. An inverted index maps each unique term to a postings list of [chunk_id, tf] pairs, so query time depends only on the chunks that actually contain the query terms: O(sum |postings|).",
              "During indexing, collections.Counter(tokens) counts term frequencies inside one chunk in O(len(tokens)), and postings.setdefault(term, []).append([chunk_id, tf]) appends the compact pair."
            ],
            diagram: `chunks:
  0: "kv cache paged"     --> postings["cache"] = [[0, 1], [2, 2]]
  1: "python ast parser"  --> postings["paged"] = [[0, 1]]
  2: "cache hit cache"    --> postings["ast"]   = [[1, 1]]`
          },
          {
            heading: "Offset-only chunks.json and clean stderr progress",
            paragraphs: [
              "chunks.json stores only {file_path, first_character_index, last_character_index}—never full chunk text. That keeps the artifact small and forces AnswerGenerator to slice fresh text from disk.",
              "_infer_base_dir() preserves canonical data/raw/... paths when indexing an external directory ending in .../data/raw. tqdm writes its progress bar to sys.stderr so stdout stays clean for piped JSON."
            ]
          }
        ],
        docPane: {
          apiTitle: "collections.Counter & dict.setdefault",
          signature: "postings.setdefault(term, []).append([chunk_id, tf])",
          params: [
            { name: "Counter(tokens)", desc: "Counts occurrences of every token in a single chunk in linear time." },
            { name: "setdefault(term, [])", desc: "Fetches the existing postings list or creates an empty list on first sighting." },
            { name: "tqdm(..., file=sys.stderr)", desc: "Keeps progress bars off stdout so JSON output can be redirected cleanly." }
          ],
          verifiedSnippet: {
            code: `from collections import Counter

docs = [
    ("a.py", ["kv", "cache", "paged"]),
    ("b.py", ["ast", "parser"]),
    ("c.md", ["cache", "hit", "cache"]),
]
chunks_meta, postings = [], {}
for chunk_id, (fp, tokens) in enumerate(docs):
    chunks_meta.append({"file_path": fp, "first": 0, "last": len(tokens)})
    for term, tf in Counter(tokens).items():
        postings.setdefault(term, []).append([chunk_id, tf])
print("cache postings:", postings["cache"])
print("chunk 0 meta:", chunks_meta[0])`,
            output: `cache postings: [[0, 1], [2, 2]]
chunk 0 meta: {'file_path': 'a.py', 'first': 0, 'last': 3}`
          },
          officialDocs: [
            {
              label: "Python Docs — collections.Counter",
              url: "https://docs.python.org/3/library/collections.html#collections.Counter"
            },
            {
              label: "Python Docs — dict.setdefault",
              url: "https://docs.python.org/3/library/stdtypes.html#dict.setdefault"
            },
            {
              label: "Python Docs — json.dumps",
              url: "https://docs.python.org/3/library/json.html#json.dumps"
            }
          ]
        },
        codePane: {
          filePath: "src/indexer.py",
          lines: "L36-L83, L92-L109",
          code: `def _infer_base_dir(raw_data_dir: Path, base_dir: Path | None) -> Path | None:
    """Infer root directory used for POSIX path normalization."""
    if base_dir is not None:
        return base_dir
    if (
        raw_data_dir.is_absolute()
        and raw_data_dir.name == "raw"
        and raw_data_dir.parent.name == "data"
    ):
        return raw_data_dir.parent.parent
    return None


def build_index(
    raw_data_dir: Path,
    processed_data_dir: Path,
    max_chunk_size: int = MAX_CHUNK_SIZE,
    base_dir: Path | None = None,
) -> tuple[int, int]:
    """Scan, chunk, tokenize, and write chunks.json and index.json."""
    effective_base = _infer_base_dir(raw_data_dir, base_dir)
    files = scan_corpus(raw_data_dir)
    chunks_meta: list[dict[str, Any]] = []
    doc_lengths: list[int] = []
    postings: dict[str, list[list[int]]] = {}

    # WHY: Write tqdm progress to stderr so stdout stays clean for JSON/piping.
    for path in tqdm(files, desc="Indexing corpus", file=sys.stderr):
        raw_text = read_file_raw(path)
        norm_path = normalize_file_path(path, base_dir=effective_base)
        for chunk in chunk_file(path, norm_path, raw_text, max_chunk_size):
            chunk_id = len(chunks_meta)
            chunks_meta.append(
                {
                    "file_path": chunk.file_path,
                    "first_character_index": chunk.first_character_index,
                    "last_character_index": chunk.last_character_index,
                }
            )
            tokens = tokenize(chunk.text)
            tokens.extend(tokenize(chunk.file_path) * FILENAME_BOOST)
            doc_lengths.append(len(tokens))
            for term, tf in Counter(tokens).items():
                postings.setdefault(term, []).append([chunk_id, tf])`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Saving only {file_path, first_character_index, last_character_index} keeps chunks.json tiny, auditable, and strictly faithful to the source files on disk."
            },
            {
              label: "WHAT BREAKS",
              text: "Writing tqdm bars to stdout breaks any pipeline or evaluation script reading JSON from `python -m src search`."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Both chunks.json and index.json are explicitly encoded as UTF-8, avoiding Windows cp1252 decode errors when loaded later."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "The inverted index maps term -> [[chunk_id, tf], ...] for O(postings) search, while chunks.json stores only character offsets to keep the index compact and force fresh disk reads."
      },
      {
        id: "m4-l2",
        title: "Okapi BM25 Derivation & Worked 3-Document Math",
        subtitle: "Smoothed IDF (+1.0), TF saturation (k1=1.2), and length normalization (b=0.75)",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "التكرار العادي (TF) كيغلط حيت وثيقة طويلة تقدر تعاود نفس الكلمة 20 مرة وتغلب وثيقة قصيرة ومباشرة. BM25 كيحل المشكل بـ 3 حوايج: IDF كيعطي قيمة أكبر للكلمات النادرة، k1=1.2 كيحبس تأثير التكرار المبالغ فيه، و b=0.75 كيعاقب الوثائق الطوال بزاف.",
          analogy:
            "بحال أستاذ كيصحح امتحان: أول مرة كتشرح فيها الفكرة كتاخد نقطة كاملة، ولكن إلا عاودتي نفس الجملة 10 مرات ما كيعطيكش 10 ديال النقط."
        },
        firstPrinciples: [
          {
            heading: "From raw TF to Okapi BM25",
            paragraphs: [
              "Raw TF rewards keyword stuffing linearly. TF-IDF weights rare terms higher via Inverse Document Frequency, and classic Okapi BM25 adds two bounded controls: TF saturation (k1 = 1.2) and document-length normalization (b = 0.75).",
              "Our IDF adds +1.0 inside math.log((N - df + 0.5) / (df + 0.5) + 1.0) (Lucene-style non-negative IDF; true BM25+ by Lv & Zhai, 2011 adds a delta lower bound to the TF term rather than +1 inside IDF). Without +1.0, any term appearing in more than half of a small corpus produces a negative IDF and penalizes matching documents."
            ],
            table: {
              headers: ["Doc", "tf", "dl", "norm (b=0.75)", "Role"],
              rows: [
                ["D0 (short exact)", "2", "10", "0.625", "Short focused chunk (0.7520) stays close despite 3x lower tf"],
                ["D1 (long verbose)", "6", "40", "1.750", "3x higher tf still edges out D0 (0.7659), but length norm shrinks the gap"],
                ["D2 (no match)", "0", "10", "0.625", "Skipped (not in postings)"]
              ]
            }
          },
          {
            heading: "Reading k1 and b directly",
            paragraphs: [
              "As tf grows huge, tf_weight = tf * (k1 + 1) / (tf + k1 * norm) saturates toward the asymptote k1 + 1 = 2.2. Repeating a word 20x never scores 20x higher.",
              "Setting b = 0 disables length normalization entirely; setting b = 1 applies full proportional normalization relative to avgdl."
            ]
          }
        ],
        docPane: {
          apiTitle: "Lucene-Style Non-Negative IDF & Okapi BM25 Formula",
          signature: "score(D, q) = sum IDF(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgdl))",
          params: [
            { name: "IDF(t)", desc: "math.log((N - df + 0.5) / (df + 0.5) + 1.0) — strictly positive for every term." },
            { name: "k1 = 1.2", desc: "Controls how fast TF saturates toward k1 + 1 = 2.2." },
            { name: "b = 0.75", desc: "Scales document length penalty via dl / avgdl." }
          ],
          verifiedSnippet: {
            code: `import math

N, df, k1, b, avgdl = 3, 2, 1.2, 0.75, 20.0
idf = math.log((N - df + 0.5) / (df + 0.5) + 1.0)

def bm25(tf, dl):
    norm = 1.0 - b + b * (dl / avgdl)
    return idf * (tf * (k1 + 1.0)) / (tf + k1 * norm)

print(f"IDF: {idf:.4f}")
print(f"D0 (tf=2, dl=10): {bm25(2, 10):.4f}")
print(f"D1 (tf=6, dl=40): {bm25(6, 40):.4f}")
print(f"classic IDF without +1: {math.log((N - df + 0.5) / (df + 0.5)):.4f}")`,
            output: `IDF: 0.4700
D0 (tf=2, dl=10): 0.7520
D1 (tf=6, dl=40): 0.7659
classic IDF without +1: -0.5108`
          },
          officialDocs: [
            {
              label: "Python Docs — math.log",
              url: "https://docs.python.org/3/library/math.html#math.log"
            },
            {
              label: "Wikipedia — Okapi BM25",
              url: "https://en.wikipedia.org/wiki/Okapi_BM25"
            }
          ]
        },
        codePane: {
          filePath: "src/indexer.py & src/retriever.py",
          lines: "L84-L90, L75-L84",
          code: `# src/indexer.py
    n_docs = len(chunks_meta)
    avgdl = sum(doc_lengths) / n_docs if n_docs else 0.0
    # WHY: The \`+ 1.0\` inside log(...) is Lucene-style non-negative IDF so common
    # terms never get zero or negative IDF weights on small corpora.
    idf: dict[str, float] = {
        term: math.log((n_docs - len(plist) + 0.5) / (len(plist) + 0.5) + 1.0)
        for term, plist in postings.items()
    }

# src/retriever.py
            idf = self.idf[term]
            for doc_id, tf in posting_list:
                dl = self.doc_lengths[doc_id]
                # WHY: Exact Okapi BM25 formula (TF saturation + length norm).
                norm = 1.0 - self.b + self.b * (dl / avgdl)
                denom = tf + self.k1 * norm
                tf_weight = (tf * (self.k1 + 1.0)) / denom
                scores[doc_id] = scores.get(doc_id, 0.0) + idf * tf_weight`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Classic IDF drops below zero when df > N / 2 (-0.5108 in the 3-doc example). Adding +1.0 keeps every matching term strictly positive while preserving rarity ordering."
            },
            {
              label: "WHAT BREAKS",
              text: "Without k1 saturation, a long file repeating 'cache' 30 times drowns out a concise function defining it twice; without +1.0, small unit-test corpora score matching docs negatively."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Pure IEEE-754 float math produces identical BM25 scores on Windows and Linux with zero native BLAS or vector libraries."
            }
          ]
        },
        playgroundId: "pg-bm25",
        playgroundFocus: "bm25",
        defenseTip:
          "k1=1.2 saturates term frequency toward k1+1=2.2, b=0.75 normalizes document length relative to avgdl, and +1.0 inside log() stops common terms from turning negative on small corpora."
      },
      {
        id: "m4-l3",
        title: "Filename Boosting (FILENAME_BOOST = 2) & doc_lengths",
        subtitle: "Boosting module paths while keeping dl and avgdl mathematically consistent",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "إلا سولتي على 'scheduler' ولا 'lora'، الملف لي سميتو scheduler.py غالبا هو لي فيه الجواب الرئيسي، حتى إلى ما عاودش الكلمة بزاف فالنص. كنزيدو tokens ديال file_path جوج مرات فـ نفس لائحة الكلمات قبل ما نحسبو Counter و doc_lengths باش BM25 يبقى متوازن.",
          analogy:
            "بحال شي دوسي فالمكتبة: العنوان لي مكتوب فوق الغلاف كياخد وزن مضاعف على كلمة عادية وسط الورقة 4."
        },
        firstPrinciples: [
          {
            heading: "Why boost paths inside the token list",
            paragraphs: [
              "A chunk from data/raw/vllm/core/scheduler.py might never repeat the word 'scheduler' inside a short helper method. Appending tokenize(chunk.file_path) * FILENAME_BOOST injects those path tokens with tf += 2.",
              "Because the tokens are appended BEFORE doc_lengths.append(len(tokens)) and Counter(tokens), every boosted term automatically contributes to both its own tf and the chunk's total length dl (and therefore avgdl)."
            ]
          },
          {
            heading: "Why 2x and not 20x",
            paragraphs: [
              "FILENAME_BOOST = 2 breaks ties cleanly toward the right module or file without letting a filename match overwhelm a chunk whose body text directly answers the question."
            ]
          }
        ],
        docPane: {
          apiTitle: "Sequence Repetition (*) & Consistent doc_lengths",
          signature: "tokens.extend(tokenize(chunk.file_path) * FILENAME_BOOST)",
          params: [
            { name: "FILENAME_BOOST = 2", desc: "Defined as Final[int] in src/config.py; appends path tokens twice." },
            { name: "doc_lengths.append(len(tokens))", desc: "Includes the boosted tokens so dl and avgdl stay consistent with tf." },
            { name: "Counter(tokens)", desc: "Counts body + boosted filename tokens together in one pass." }
          ],
          verifiedSnippet: {
            code: `from collections import Counter

FILENAME_BOOST = 2
body_tokens = ["step", "outputs", "queue"]
path_tokens = ["data", "raw", "vllm", "core", "scheduler", "py"]
tokens = body_tokens + path_tokens * FILENAME_BOOST
counts = Counter(tokens)
print("scheduler tf:", counts["scheduler"])
print("step tf:", counts["step"])
print("doc_len:", len(tokens))`,
            output: `scheduler tf: 2
step tf: 1
doc_len: 15`
          },
          officialDocs: [
            {
              label: "Python Docs — Common Sequence Operations",
              url: "https://docs.python.org/3/library/stdtypes.html#common-sequence-operations"
            },
            {
              label: "Python Docs — collections.Counter",
              url: "https://docs.python.org/3/library/collections.html#collections.Counter"
            }
          ]
        },
        codePane: {
          filePath: "src/indexer.py & src/config.py",
          lines: "L75-L82, L41-L43",
          code: `# src/config.py
# WHY: Appending tokenized file_path twice boosts module/filename matches
# without drowning out real body-text hits.
FILENAME_BOOST: Final[int] = 2

# src/indexer.py
            # WHY: Append tokenized file_path 2x so queries mentioning module
            # or file names (e.g. "lora", "scheduler") rank those files higher.
            tokens = tokenize(chunk.text)
            tokens.extend(tokenize(chunk.file_path) * FILENAME_BOOST)
            doc_lengths.append(len(tokens))
            for term, tf in Counter(tokens).items():
                postings.setdefault(term, []).append([chunk_id, tf])`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Computing doc_lengths after appending filename tokens keeps the BM25 ratio dl / avgdl honest—every token counted in tf is also counted in dl."
            },
            {
              label: "WHAT BREAKS",
              text: "Recording doc_lengths before boosting makes tf exceed dl on short chunks and artificially suppresses the length-normalization penalty."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Because chunk.file_path is already POSIX-normalized with forward slashes, tokenize(chunk.file_path) emits identical path tokens on both OSes."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Appending tokenize(chunk.file_path) * 2 before doc_lengths.append(len(tokens)) boosts module matches while keeping tf, dl, and avgdl mathematically consistent."
      },
      {
        id: "m4-l4",
        title: "Min-Heap Top-k (heapq.nlargest), Tie-Breaking & Guards",
        subtitle: "O(M log k) selection, deterministic (score, -doc_id) keys, and edge-case safety",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "إلا طابقو 5000 chunk وبغينا غير أحسن 5 (k=5)، الترتيب الكامل كيضيع الوقت فـ 4995 chunk ما غاديش نستعملوهم. heapq.nlargest كيستعمل min-heap صغير بحجم 5 باش يعزل أحسن النتائج بـ O(M log k). وملي كيتعادلو جوج نتائج، المفتاح (score, -doc_id) كيخلي الرقم الصغير هو لي يربح ديما.",
          analogy:
            "بحال مسابقة فيها 1000 مشارك ولكن المنصة فيها غير 5 بلايص: كتحتفظ غير بلائحة الـ 5 الأوائل وتبدل أضعف واحد فيهم غير ملي يجي شي واحد حسن منو."
        },
        firstPrinciples: [
          {
            heading: "How a min-heap finds top-k in O(M log k)",
            paragraphs: [
              "Sorting all M candidate scores takes O(M log M). heapq.nlargest(k, scores.items(), key=...) maintains a binary min-heap of at most k items: each candidate compares against the smallest current top-k item in O(log k).",
              "Because nlargest sorts in descending key order, passing key=lambda item: (item[1], -item[0]) puts higher scores first and, on an exact score tie, prefers the larger -doc_id—which is the smaller doc_id."
            ]
          },
          {
            heading: "One-time loading and defensive search guards",
            paragraphs: [
              "BM25Retriever.__init__() parses chunks.json and index.json once so batch search_dataset runs never re-read JSON per question.",
              "search() returns [] cleanly when k <= 0, the query is blank or punctuation-only, n_docs == 0, or all tokens are out-of-vocabulary. If avgdl == 0.0, it substitutes 1.0 to avoid ZeroDivisionError."
            ]
          }
        ],
        docPane: {
          apiTitle: "heapq.nlargest(n, iterable, key=None)",
          signature: "heapq.nlargest(k, scores.items(), key=lambda item: (item[1], -item[0]))",
          params: [
            { name: "k", desc: "Maximum number of top results to retain in the heap." },
            { name: "item[1]", desc: "BM25 score (descending: higher wins)." },
            { name: "-item[0]", desc: "Negated doc_id (descending -doc_id means lower doc_id wins exact ties)." }
          ],
          verifiedSnippet: {
            code: `import heapq

scores = {5: 1.5, 2: 1.5, 9: 3.0, 1: 0.4}
top = heapq.nlargest(2, scores.items(), key=lambda item: (item[1], -item[0]))
print("top 2:", top)
print("k=0:", heapq.nlargest(0, scores.items(), key=lambda item: (item[1], -item[0])))`,
            output: `top 2: [(9, 3.0), (2, 1.5)]
k=0: []`
          },
          officialDocs: [
            {
              label: "Python Docs — heapq.nlargest",
              url: "https://docs.python.org/3/library/heapq.html#heapq.nlargest"
            },
            {
              label: "Python Docs — Heap Theory",
              url: "https://docs.python.org/3/library/heapq.html#theory"
            }
          ]
        },
        codePane: {
          filePath: "src/retriever.py",
          lines: "L60-L96",
          code: `    def search(self, query: str, k: int = 5) -> list[MinimalSource]:
        """Return the top-k matching MinimalSource spans for query."""
        # WHY: Guard k=0, blank/punctuation queries, and empty indexes cleanly.
        if k <= 0 or not query or not query.strip() or self.n_docs == 0:
            return []
        query_tokens = tokenize(query)
        if not query_tokens:
            return []

        scores: dict[int, float] = {}
        # WHY: Guard against avgdl == 0.0 when all indexed chunks were empty.
        avgdl = self.avgdl if self.avgdl > 0.0 else 1.0
        for term in dict.fromkeys(query_tokens):
            posting_list = self.postings.get(term)
            if not posting_list:
                continue
            idf = self.idf[term]
            for doc_id, tf in posting_list:
                dl = self.doc_lengths[doc_id]
                norm = 1.0 - self.b + self.b * (dl / avgdl)
                denom = tf + self.k1 * norm
                tf_weight = (tf * (self.k1 + 1.0)) / denom
                scores[doc_id] = scores.get(doc_id, 0.0) + idf * tf_weight

        if not scores:
            return []
        # WHY: heapq.nlargest is O(M log k) instead of sorting all M scores;
        # \`-item[0]\` breaks exact score ties deterministically by lower doc_id.
        top_items = heapq.nlargest(
            k, scores.items(), key=lambda item: (item[1], -item[0])
        )
        return [MinimalSource(**self.chunks[doc_id]) for doc_id, _ in top_items]`,
          whyCallouts: [
            {
              label: "WHY",
              text: "heapq.nlargest avoids sorting the full candidate list, and negating doc_id makes exact ties deterministic—combined with sorted rglob() in M1."
            },
            {
              label: "WHAT BREAKS",
              text: "Omitting the avgdl == 0.0 check raises ZeroDivisionError on an empty-text index; heapq.nlargest(k <= 0, ...) already returns [], so the early k <= 0 and blank-query guard simply skips unnecessary BM25 scoring work."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Exact (score, -doc_id) ordering combined with M1 POSIX path sorting produces identical top-k JSON results on Windows and Linux."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "heapq.nlargest runs in O(M log k), and key=lambda item: (item[1], -item[0]) breaks exact score ties deterministically toward the lower doc_id."
      }
    ]
  });
})();
