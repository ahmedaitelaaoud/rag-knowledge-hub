(function () {
  window.RAG_DEFENSE = {
    cards: [
      {
        id: "dc-01",
        module: "m0",
        tag: "Encoding",
        question: "Why does len('🚀') equal 1 in Python while len('🚀'.encode('utf-8')) equals 4?",
        answer:
          "Python 3 str stores a sequence of Unicode code points, not raw bytes. U+1F680 ('🚀') is 1 code point, and UTF-8 encodes code points above U+FFFF using 4 bytes. Our chunk offsets index Python code points read from UTF-8.",
        ref: "src/scanner.py:L71-L83"
      },
      {
        id: "dc-02",
        module: "m0",
        tag: "Encoding",
        question: "Why pass errors='replace' when opening corpus files as UTF-8?",
        answer:
          "Third-party repositories occasionally contain a stray Latin-1 or binary byte. With strict UTF-8 decoding, one bad byte raises UnicodeDecodeError and aborts indexing. errors='replace' substitutes U+FFFD so indexing completes cleanly.",
        ref: "src/scanner.py:L76-L82"
      },
      {
        id: "dc-03",
        module: "m0",
        tag: "Line Endings",
        question: "What breaks on Windows if you omit newline='' when reading files?",
        answer:
          "Python enables Universal Newlines by default and converts every '\\r\\n' into '\\n'. That shrinks the string by 1 character per line, shifting every downstream [first:last] character offset relative to the real file bytes on disk.",
        ref: "src/scanner.py:L11-L14, L80-L82"
      },
      {
        id: "dc-04",
        module: "m0",
        tag: "Config",
        question: "Why centralize constants in src/config.py with typing.Final and pathlib.Path?",
        answer:
          "One file holds every limit and threshold (MAX_CHUNK_SIZE=2000, BM25_K1=1.2, IOU_THRESHOLD=0.05) with zero magic numbers scattered across modules. mypy --strict rejects accidental reassignment of Final values, and Path handles '/' vs '\\' transparently.",
        ref: "src/config.py:L1-L55"
      },
      {
        id: "dc-05",
        module: "m0",
        tag: "Tooling",
        question: "Why does pyproject.toml set ignore_missing_imports = true only for fire, tqdm, torch, and transformers?",
        answer:
          "Those libraries do not ship complete inline type stubs across all versions. Overriding only those 4 modules keeps mypy --strict enforced on 100% of our own src/ and tests/ code without turning off global type checking.",
        ref: "pyproject.toml:L19-L33"
      },
      {
        id: "dc-06",
        module: "m0",
        tag: "Pydantic v2",
        question: "Why use Field(default_factory=lambda: str(uuid.uuid4())) instead of default=str(uuid.uuid4())?",
        answer:
          "A plain default= evaluates uuid.uuid4() once at class-definition time, giving every UnansweredQuestion the exact same ID. default_factory invokes the lambda on every instantiation so each question gets a unique UUID4.",
        ref: "src/models.py:L39-L41"
      },
      {
        id: "dc-07",
        module: "m0",
        tag: "Pydantic v2",
        question: "How does Pydantic v2 handle list[AnsweredQuestion | UnansweredQuestion] in RagDataset?",
        answer:
          "Pydantic v2 uses 'smart' union mode by default: it scores candidate branches by field matches instead of naive left-to-right parsing. Listing AnsweredQuestion first also makes intent explicit and protects against left_to_right mode regressions.",
        ref: "src/models.py:L10-L14, L67-L69"
      },
      {
        id: "dc-08",
        module: "m1",
        tag: "Determinism",
        question: "Why sort the output of corpus_dir.rglob('*') by relative POSIX path?",
        answer:
          "rglob() returns entries in OS/filesystem order (ext4 hash-tree vs NTFS B-tree). Sorting by p.relative_to(corpus_dir).as_posix() guarantees identical chunk_id assignments across Windows and 1337 Linux machines.",
        ref: "src/scanner.py:L31-L36"
      },
      {
        id: "dc-09",
        module: "m1",
        tag: "Bug Defense",
        question: "Why check path.relative_to(corpus_dir).parent.parts instead of path.parts for EXCLUDED_DIRS?",
        answer:
          "If the corpus lives inside an ancestor folder named '.venv' or '.git' (e.g., /tmp/.venv/corpus/docs/a.py), checking path.parts matches the ancestor and silently skips the entire corpus. Relative parent parts inspect only directories inside corpus_dir.",
        ref: "src/scanner.py:L39-L43"
      },
      {
        id: "dc-10",
        module: "m1",
        tag: "Cross-OS",
        question: "Why call .as_posix() on every path saved into chunks.json?",
        answer:
          "Gold evaluation datasets always store forward slashes (data/raw/vllm-0.10.1/...). On Windows, str(Path(...)) emits backslashes, which fail exact string equality in compute_iou() and score 0.0 for every file. On Linux, .as_posix() is a safe no-op.",
        ref: "src/scanner.py:L49-L68"
      },
      {
        id: "dc-11",
        module: "m1",
        tag: "Path Safety",
        question: "What happens in normalize_file_path() when a file is outside base_dir (like a pytest tmp_path)?",
        answer:
          "relative_to() raises ValueError when the path is not under root/base_dir. We catch ValueError and still return file_path.as_posix() so external paths never crash indexing and still use forward slashes.",
        ref: "src/scanner.py:L54-L66"
      },
      {
        id: "dc-12",
        module: "m1",
        tag: "Filtering",
        question: "Why convert excluded_dirs to a set and call path.suffix.lower()?",
        answer:
          "set membership is O(1) instead of scanning a tuple on every path part. Calling .lower() on suffix ensures uppercase extensions like .PY or .MD still match ALLOWED_EXTENSIONS.",
        ref: "src/scanner.py:L29, L44-L45"
      },
      {
        id: "dc-13",
        module: "m2",
        tag: "Golden Invariant",
        question: "What is the Golden Invariant in src/chunker.py and why raise ValueError instead of using assert?",
        answer:
          "Every emitted chunk guarantees 0 <= first < last <= len(raw_text), last - first <= 2000, and raw_text[first:last] == chunk.text. Raising ValueError keeps validation active even when Python runs with optimization flag -O (which strips assert).",
        ref: "src/chunker.py:L10-L13, L226-L238"
      },
      {
        id: "dc-14",
        module: "m2",
        tag: "AST Bug",
        question: "Why does get_line_starts() use re.finditer(r'\\r\\n|\\r|\\n') instead of str.splitlines(keepends=True)?",
        answer:
          "str.splitlines() splits on form feed (\\x0c), vertical tab (\\v), and Unicode line separators (\\u2028/\\u2029), but ast.parse() does not treat those as newlines. Using r'\\r\\n|\\r|\\n' keeps line offsets aligned with AST lineno and end_lineno.",
        ref: "src/chunker.py:L37-L46"
      },
      {
        id: "dc-15",
        module: "m2",
        tag: "Termination",
        question: "Prove why split_sliding_window() cannot enter an infinite loop even if overlap > max_chars.",
        answer:
          "eff_overlap is clamped to min(overlap, max_chars // 10) (or 0 if max_chars < 10), and the next iteration sets start = max(start + 1, end - eff_overlap). Because start strictly increases by at least 1 each step and length is finite, the loop always terminates.",
        ref: "src/chunker.py:L55-L76"
      },
      {
        id: "dc-16",
        module: "m3",
        tag: "Tokenizer",
        question: "Why emit both 'pagedattention' and ['paged', 'attention'], yet skip sub == whole?",
        answer:
          "Keeping the whole token rewards exact identifier queries while sub-tokens let natural-language queries match code symbols. Checking sub != whole prevents plain single words like 'cache' from being emitted twice and artificially doubling BM25 TF.",
        ref: "src/tokenizer.py:L42-L57"
      },
      {
        id: "dc-17",
        module: "m4",
        tag: "BM25",
        question: "Explain k1=1.2, b=0.75, and the +1.0 inside Lucene-style non-negative IDF.",
        answer:
          "k1 controls term-frequency saturation (repeating a word 20x yields diminishing returns). b controls document-length normalization (0 ignores length, 1 applies full normalization). The +1.0 inside math.log(...) guarantees non-negative IDF weights even for common terms on small corpora.",
        ref: "src/indexer.py:L86-L90, src/retriever.py:L79-L83"
      },
      {
        id: "dc-18",
        module: "m4",
        tag: "Ranking",
        question: "Why use heapq.nlargest(k, scores.items(), key=lambda item: (item[1], -item[0]))?",
        answer:
          "Finding top-k with a heap runs in O(M log k) instead of sorting all M candidate documents in O(M log M). Negating doc_id (-item[0]) breaks exact score ties deterministically in favor of the lower doc_id.",
        ref: "src/retriever.py:L88-L95"
      },
      {
        id: "dc-19",
        module: "m5",
        tag: "Evaluation",
        question: "Why does a 93-character gold span fail Span IoU >= 0.05 inside a full 2000-character chunk?",
        answer:
          "IoU = intersection / union. Even when the 2000-char chunk fully contains the 93-char gold span, IoU is 93 / 2000 = 0.0465, which is below 0.05. The chunk must be at most 93 / 0.05 = 1860 chars to pass.",
        ref: "src/evaluator.py:L24-L38"
      },
      {
        id: "dc-20",
        module: "m6",
        tag: "Architecture",
        question: "Why lazy-import torch/transformers and return None from every Python Fire command?",
        answer:
          "Lazy imports keep index, search, and evaluate instant with zero PyTorch startup or GPU cost (torch stays absent from sys.modules). Returning None prevents Python Fire from auto-printing return values onto stdout and corrupting JSON output.",
        ref: "src/generator.py:L88-L108, src/cli.py:L10-L13"
      },
      {
        id: "dc-21",
        module: "m4",
        tag: "Boosting",
        question: "Why must tokenize(chunk.file_path) * FILENAME_BOOST be appended before computing doc_lengths and avgdl?",
        answer:
          "Appending path tokens before doc_lengths.append(len(tokens)) and Counter(tokens) keeps BM25's dl / avgdl ratio consistent with tf. Otherwise boosted terms could exceed dl and suppress length normalization.",
        ref: "src/indexer.py:L75-L82"
      },
      {
        id: "dc-22",
        module: "m5",
        tag: "Evaluation",
        question: "Why does evaluate_search_results() loop over answered_by_id and deduplicate results_by_id?",
        answer:
          "Looping over ground-truth answered_by_id ensures missing questions score 0.0 instead of inflating Recall. Deduplicating results_by_id (first entry wins) prevents duplicate question_id rows from double-counting hits.",
        ref: "src/evaluator.py:L41-L86"
      },
      {
        id: "dc-23",
        module: "m6",
        tag: "CLI Safety",
        question: "Why check isinstance(k, bool) or not isinstance(k, int) in Python Fire CLI commands?",
        answer:
          "In Python, bool subclasses int so isinstance(True, int) is True. Fire parses --k=True as a bool, --k=1.5 as a float, and --k=abc as a string; the explicit guard rejects all three cleanly on stderr.",
        ref: "src/cli.py:L57-L61, L89-L93"
      },
      {
        id: "dc-24",
        module: "m6",
        tag: "Makefile",
        question: "Why are '# [LINUX 1337 CLUSTER VERSION]:' comments placed at column 0 instead of tab-indented?",
        answer:
          "GNU Make passes any tab-indented recipe line directly to the shell. On Windows cmd.exe, a leading '#' is not a comment and fails with Error 2. Column-0 comments are stripped by Make itself on every OS.",
        ref: "Makefile:L1-L47"
      }
    ],
    checklist: [
      {
        id: "cl-1",
        time: "0:00 - 1:00",
        title: "Architecture & Zero-Black-Box Pitch",
        detail:
          "Walk through the offline pipeline (scanner -> chunker -> tokenizer -> indexer -> JSON) and online pipeline (BM25 -> evaluator / lazy Qwen3). Emphasize pure Python stdlib + mandatory deps only."
      },
      {
        id: "cl-2",
        time: "1:00 - 2:00",
        title: "Scanner, CRLF & Cross-OS Determinism",
        detail:
          "Defend sorted rglob(), relative EXCLUDED_DIRS check (parent.parts vs path.parts), .as_posix() normalization, and newline='' + errors='replace' in read_file_raw()."
      },
      {
        id: "cl-3",
        time: "2:00 - 3:00",
        title: "Chunking & Golden Invariant",
        detail:
          "State the 3 Golden Invariant checks enforced by ValueError, explain AST line-start table vs splitlines() (\\x0c/\\u2028), and prove sliding-window termination."
      },
      {
        id: "cl-4",
        time: "3:00 - 4:00",
        title: "Tokenizer, Inverted Index & Okapi BM25",
        detail:
          "Trace PagedAttention and get_kv_cache by hand (sub != whole guard), explain FILENAME_BOOST=2, Lucene-style non-negative IDF (+1.0), k1=1.2, b=0.75, and heapq.nlargest tie-breaking."
      },
      {
        id: "cl-5",
        time: "4:00 - 5:00",
        title: "Span IoU Ceiling, Lazy Qwen3 & Edge Cases",
        detail:
          "Show the 93/2000 = 0.0465 IoU math, prove torch is not in sys.modules during search, explain enable_thinking=False + do_sample=False, and note Fire returning None + empty-query/k=0 guards."
      }
    ]
  };
})();
