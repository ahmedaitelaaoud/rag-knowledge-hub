(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m5",
    number: 5,
    title: "Span IoU & Recall@k Evaluator",
    sourceFile: "src/evaluator.py",
    status: "complete",
    summary:
      "Measure retrieval quality locally in pure Python using half-open character Span IoU >= 0.05, deduplicated Recall@1/3/5/10, and the 93-character gold span math.",
    playgroundId: "pg-iou",
    lessons: [
      {
        id: "m5-l1",
        title: "Half-Open Span IoU Geometry & Why >= 0.05",
        subtitle: "Exact file_path gate, intersection / union math, and the union == 0 guard",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "حيت كل طالب كيقطع الملفات بطريقتو (AST ولا sliding window)، ما نقدرش نطلب منو نفس [first, last] حرف بـ حرف ديال المولينيت. داكشي علاش كنستعملو IoU: كنقسمو طول البلاصة المشتركة بين المجال ديالك والصحيح على المجموع ديالهم بجوج داخل نفس الملف، وإلا فات 0.05 كيتحسب hit.",
          analogy:
            "بحال جوج مسطرات محطوطين فوق بعضياتهم على نفس السطر: IoU هو الطول لي مغطيّينو بجوج مقسوم على المساحة الكلية من أول طرف حتى آخر طرف."
        },
        firstPrinciples: [
          {
            heading: "Interval overlap in 1D character coordinates",
            paragraphs: [
              "Given two half-open spans [a1, a2) and [b1, b2) inside the exact same normalized file_path, the overlapping region starts at max(a1, b1) and ends at min(a2, b2).",
              "If inter_end <= inter_start, the spans are disjoint and IoU is 0.0. Otherwise union = pred_len + gold_len - intersection, and IoU = intersection / union lies strictly in [0.0, 1.0]."
            ],
            diagram: `Gold [200, 700)   |=========|          (len 500)
Pred [450, 950)         |=========|    (len 500)
Intersection            |===|          [450, 700) = 250
Union             |===============|    500 + 500 - 250 = 750
IoU = 250 / 750 = 0.3333  (>= 0.05 -> HIT)`
          },
          {
            heading: "Why IoU >= 0.05 instead of exact equality",
            paragraphs: [
              "Exact offset equality would reject a valid 1,500-char AST chunk that clearly contains a 150-char answer just because its start/end differ by a few lines. A 0.05 threshold rewards finding the right file and overlapping region.",
              "Notice the file_path check comes first: even identical offsets [200, 700) in two different files score 0.0."
            ]
          }
        ],
        docPane: {
          apiTitle: "Jaccard Index (IoU) on Half-Open Intervals",
          signature: "compute_iou(pred: MinimalSource, gold: MinimalSource) -> float",
          params: [
            { name: "pred.file_path != gold.file_path", desc: "Hard gate returning 0.0 immediately across different files." },
            { name: "max(0, inter_end - inter_start)", desc: "Clamps disjoint or touching spans to 0 intersection." },
            { name: "if union > 0 else 0.0", desc: "Guards against ZeroDivisionError on degenerate zero-length spans." }
          ],
          verifiedSnippet: {
            code: `def iou(fp1, a1, a2, fp2, b1, b2):
    if fp1 != fp2:
        return 0.0
    inter = max(0, min(a2, b2) - max(a1, b1))
    if inter == 0:
        return 0.0
    union = max(0, a2 - a1) + max(0, b2 - b1) - inter
    return inter / union if union > 0 else 0.0

print("exact:    ", round(iou("a.md", 200, 700, "a.md", 200, 700), 4))
print("partial:  ", round(iou("a.md", 450, 950, "a.md", 200, 700), 4))
print("disjoint: ", iou("a.md", 0, 100, "a.md", 100, 200))
print("diff_file:", iou("b.md", 200, 700, "a.md", 200, 700))
print("zero_len: ", iou("a.md", 50, 50, "a.md", 50, 50))`,
            output: `exact:     1.0
partial:   0.3333
disjoint:  0.0
diff_file: 0.0
zero_len:  0.0`
          },
          officialDocs: [
            {
              label: "Wikipedia — Jaccard Index (IoU)",
              url: "https://en.wikipedia.org/wiki/Jaccard_index"
            },
            {
              label: "Python Docs — min()",
              url: "https://docs.python.org/3/library/functions.html#min"
            },
            {
              label: "Python Docs — max()",
              url: "https://docs.python.org/3/library/functions.html#max"
            }
          ]
        },
        codePane: {
          filePath: "src/evaluator.py",
          lines: "L24-L38",
          code: `# WHY: Half-open interval [first, last) IoU measures overlap between two
# character spans inside the exact same normalized file path.
def compute_iou(pred: MinimalSource, gold: MinimalSource) -> float:
    """Return Intersection-over-Union in [0.0, 1.0] for two source spans."""
    if pred.file_path != gold.file_path:
        return 0.0
    inter_start = max(pred.first_character_index, gold.first_character_index)
    inter_end = min(pred.last_character_index, gold.last_character_index)
    intersection = max(0, inter_end - inter_start)
    if intersection == 0:
        return 0.0
    pred_len = max(0, pred.last_character_index - pred.first_character_index)
    gold_len = max(0, gold.last_character_index - gold.first_character_index)
    union = pred_len + gold_len - intersection
    return intersection / union if union > 0 else 0.0`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Computing overlap on half-open intervals [first, last) works consistently across any chunking strategy without penalizing minor boundary shifts."
            },
            {
              label: "WHAT BREAKS",
              text: "Forgetting the exact file_path check awards false hits when two unrelated files share similar character indices; omitting union > 0 risks ZeroDivisionError."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Exact string equality on file_path is why M1 calls .as_posix()—a single backslash on Windows causes compute_iou() to return 0.0 across the entire dataset."
            }
          ]
        },
        playgroundId: "pg-iou",
        defenseTip:
          "Span IoU gates on exact normalized file_path, then computes max(0, min(end) - max(start)) / (pred_len + gold_len - inter) with a 0.05 hit threshold."
      },
      {
        id: "m5-l2",
        title: "Recall@1/3/5/10 Math & Ground-Truth Loop Integrity",
        subtitle: "Why iterating over answered_by_id prevents missing-question inflation",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "إلا مشيتي درتي loop على results ديال الطالب بدل dataset الأصلي، الطالب يقدر ينقص 90 سؤال من 100 ويخلي غير 10 ساهلين ويجيب 100% Recall! داكشي علاش كنمشيو ديما على answered_by_id، وأي سؤال ناقص كيتحسب 0.0، وإلا تكرر نفس question_id كنشدو غير الأول.",
          analogy:
            "بحال أستاذ كيصحح امتحان من 10 أسئلة: النقطة ديالك كتقسم على 10 أسئلة ديال الورقة الأصلية، ماشي غير على الأسئلة لي بغيتي تجاوب عليهم."
        },
        firstPrinciples: [
          {
            heading: "Per-question Recall@k across multiple gold spans",
            paragraphs: [
              "A single AnsweredQuestion can list multiple gold source spans. At cutoff k, we inspect only matched.retrieved_sources[:k] and count how many gold spans have at least one predicted span with IoU >= 0.05.",
              "Per-question recall is hits / len(gold_q.sources). Overall Recall@k is the arithmetic mean across all ground-truth AnsweredQuestion items that have at least one gold source (skipping UnansweredQuestion entries via isinstance() and empty sources via if not gold_q.sources: continue)."
            ]
          },
          {
            heading: "Preventing two classic scoring bugs",
            paragraphs: [
              "Bug 1 (missing questions): looping over student results silently ignores skipped questions and inflates Recall. Looping over answered_by_id assigns 0.0 whenever matched is None.",
              "Bug 2 (duplicate question IDs): if results contains the same question_id twice, storing only the first occurrence in results_by_id prevents double-counting easy wins."
            ]
          }
        ],
        docPane: {
          apiTitle: "isinstance(q, AnsweredQuestion) & Deduplicated Lookup",
          signature: "evaluate_search_results(results, dataset, ks=(1, 3, 5, 10), iou_threshold=0.05)",
          params: [
            { name: "answered_by_id", desc: "Dict built strictly from dataset.rag_questions matching isinstance(q, AnsweredQuestion)." },
            { name: "results_by_id", desc: "First-seen deduplication map: skips duplicate question_id entries." },
            { name: "any(compute_iou(...) >= 0.05)", desc: "Counts each gold span at most once even if multiple chunks overlap it." }
          ],
          verifiedSnippet: {
            code: `gold_ids = ["q1", "q2"]
raw_results = [("q1", True), ("q1", True)]  # q2 missing, q1 duplicated
dedup = {}
for qid, hit in raw_results:
    if qid not in dedup:
        dedup[qid] = hit

correct = [1.0 if dedup.get(qid) else 0.0 for qid in gold_ids]
buggy = [1.0 if hit else 0.0 for _, hit in raw_results]
print("honest Recall@5:", sum(correct) / len(correct))
print("buggy  Recall@5:", sum(buggy) / len(buggy))`,
            output: `honest Recall@5: 0.5
buggy  Recall@5: 1.0`
          },
          officialDocs: [
            {
              label: "Python Docs — isinstance()",
              url: "https://docs.python.org/3/library/functions.html#isinstance"
            },
            {
              label: "Python Docs — any()",
              url: "https://docs.python.org/3/library/functions.html#any"
            }
          ]
        },
        codePane: {
          filePath: "src/evaluator.py",
          lines: "L41-L86",
          code: `# WHY: Iterates over ground-truth \`answered_by_id\` with deduplicated results
# so missing questions score 0.0 and duplicate entries never double-count.
def evaluate_search_results(
    results: StudentSearchResults,
    dataset: RagDataset,
    ks: tuple[int, ...] = (1, 3, 5, 10),
    iou_threshold: float = IOU_THRESHOLD,
) -> dict[int, float]:
    """Compute Recall@k across ks using Span IoU >= iou_threshold."""
    answered_by_id: dict[str, AnsweredQuestion] = {
        q.question_id: q
        for q in dataset.rag_questions
        if isinstance(q, AnsweredQuestion)
    }
    if not answered_by_id:
        raise ValueError("Dataset contains no AnsweredQuestion entries.")

    results_by_id: dict[str, MinimalSearchResults] = {}
    for item in results.search_results:
        if item.question_id not in results_by_id:
            results_by_id[item.question_id] = item

    scores: dict[int, float] = {}
    # [LINUX 1337 CLUSTER VERSION]: Official grading runs via \`./moulinette\`
    # against hidden datasets (targets: Docs Recall@5 >= 80%, Code >= 50%).
    for k in ks:
        recalls: list[float] = []
        for gold_q in answered_by_id.values():
            if not gold_q.sources:
                continue
            matched = results_by_id.get(gold_q.question_id)
            if matched is None:
                recalls.append(0.0)
                continue
            top_k = matched.retrieved_sources[:k]
            hits = sum(
                1
                for gold in gold_q.sources
                if any(
                    compute_iou(pred, gold) >= iou_threshold for pred in top_k
                )
            )
            recalls.append(hits / len(gold_q.sources))
        scores[k] = sum(recalls) / len(recalls) if recalls else 0.0
    return scores`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Iterating over answered_by_id enforces fair grading: skipped questions earn 0.0 and duplicated result entries are ignored after the first appearance."
            },
            {
              label: "WHAT BREAKS",
              text: "Looping over results.search_results lets a buggy or truncated output file appear to score 100% Recall@5 even when half the dataset is missing."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "src/evaluator.py runs locally on Windows and Linux for fast iteration; final official scoring uses the Linux 1337 binary ./moulinette."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Always loop over ground-truth answered_by_id and deduplicate results_by_id by question_id so missing questions score 0.0 and duplicates never inflate Recall@k."
      },
      {
        id: "m5-l3",
        title: "The 93-Char Gold Span Ceiling & Local vs. ./moulinette",
        subtitle: "Why 93 / 2000 = 0.0465 fails IoU >= 0.05 even with a perfect containment hit",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "هادي خدعة رياضياتية مهمة بزاف! إلا كان الجواب الصحيح فيه غير 93 حرف، وجبتي chunk كامل فيه 2000 حرف وكيحتويه كامل، التداخل هو 93 والمجموع هو 2000. القسمة 93/2000 = 0.0465 لي أقل من 0.05! يعني واخا جبتي الصفحة الصحيحة، خاص الـ chunk ما يفوتش 1860 حرف باش تنجح.",
          analogy:
            "بحال إلى قلتي 'المفتاح كاين وسط دار فيها 2000 متر': الدقة ضعيفة بزاف. خاصك تصغّر البحث لـ 1860 متر ولا قل باش يتقبل منك."
        },
        firstPrinciples: [
          {
            heading: "Proving the IoU ceiling algebraically",
            paragraphs: [
              "When a chunk of length L completely contains a gold span of length G, intersection = G and union = L, so IoU = G / L.",
              "Solving G / L >= 0.05 for G = 93 gives L <= 93 / 0.05 = 1860 chars. For a full L = 2000-char chunk, any gold span shorter than 2000 * 0.05 = 100 chars is mathematically impossible to pass."
            ],
            table: {
              headers: ["Gold span G", "Chunk len L", "IoU = G / L", "Result (>= 0.05)"],
              rows: [
                ["93 chars", "2000 chars", "0.0465", "FAIL (ceiling)"],
                ["93 chars", "1860 chars", "0.0500", "PASS (boundary)"],
                ["100 chars", "2000 chars", "0.0500", "PASS (min gold)"]
              ]
            }
          },
          {
            heading: "Local evaluator.py vs. 1337 ./moulinette",
            paragraphs: [
              "On Windows we cannot execute the Linux ELF grading binary ./moulinette. src/evaluator.py reproduces the same Span IoU >= 0.05 Recall@k metric against public AnsweredQuestion JSON datasets.",
              "On the 1337 cluster, run ./moulinette against the official datasets (targets: Docs Recall@5 >= 80%, Code Recall@5 >= 50%)."
            ]
          }
        ],
        docPane: {
          apiTitle: "IoU Ceiling Inequality & math.ceil()",
          signature: "G / L >= IOU_THRESHOLD  ==>  L <= G / 0.05  and  G >= L * 0.05",
          params: [
            { name: "IOU_THRESHOLD = 0.05", desc: "Configured in src/config.py (L55)." },
            { name: "MAX_CHUNK_SIZE = 2000", desc: "Configured in src/config.py (L31)." },
            { name: "93 / 2000 = 0.0465", desc: "Try the '93-char Ceiling' preset in Playground 4 below." }
          ],
          verifiedSnippet: {
            code: `import math

thr = 0.05
print("93 / 2000:", round(93 / 2000, 4), "pass?", (93 / 2000) >= thr)
print("93 / 1860:", round(93 / 1860, 4), "pass?", (93 / 1860) >= thr)
print("min gold for 2000-char chunk:", math.ceil(2000 * thr))`,
            output: `93 / 2000: 0.0465 pass? False
93 / 1860: 0.05 pass? True
min gold for 2000-char chunk: 100`
          },
          officialDocs: [
            {
              label: "Python Docs — math.ceil",
              url: "https://docs.python.org/3/library/math.html#math.ceil"
            },
            {
              label: "Wikipedia — Jaccard Index (IoU)",
              url: "https://en.wikipedia.org/wiki/Jaccard_index"
            }
          ]
        },
        codePane: {
          filePath: "src/config.py & src/evaluator.py",
          lines: "L30-L33, L54-L55, L61-L65",
          code: `# src/config.py
# WHY: 2000 chars is the hard subject ceiling; exceeding it fails validation.
MAX_CHUNK_SIZE: Final[int] = 2000
# WHY: 200 chars (~10%) keeps sentences/signatures intact across window cuts.
CHUNK_OVERLAP: Final[int] = 200
# WHY: Span IoU >= 0.05 matches the 42 evaluation tolerance for partial hits.
IOU_THRESHOLD: Final[float] = 0.05

# src/evaluator.py
    # [LINUX 1337 CLUSTER VERSION]: Official grading runs via \`./moulinette\`
    # against hidden datasets (targets: Docs Recall@5 >= 80%, Code >= 50%).`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Understanding the 93 / 2000 = 0.0465 ceiling explains why structure-aware AST/paragraph chunking beats blindly filling every chunk to 2000 characters."
            },
            {
              label: "WHAT BREAKS",
              text: "If every chunk is padded to 2000 chars, every short (<100-char) gold span mathematically fails IoU >= 0.05 even when retrieval finds the exact right file and line."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Use `uv run python -m src evaluate ...` on Windows to tune chunking and BM25; switch to `./moulinette evaluate ...` on the 1337 Linux cluster for official scores."
            }
          ]
        },
        playgroundId: "pg-iou",
        defenseTip:
          "A 93-char gold span inside a 2000-char chunk caps IoU at 93/2000 = 0.0465 (< 0.05 FAIL). Structure-aware smaller chunks keep short answers above the 0.05 threshold."
      }
    ]
  });
})();
