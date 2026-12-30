(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m1",
    number: 1,
    title: "Filesystem Scanner & Lossless I/O",
    sourceFile: "src/scanner.py",
    status: "complete",
    summary:
      "Entry stage of the offline pipeline: deterministic sorted discovery, safe relative EXCLUDED_DIRS filtering, canonical POSIX path normalization, and raw UTF-8 reading.",
    playgroundId: "pg-crlf",
    lessons: [
      {
        id: "m1-l1",
        title: "Recursive Discovery & Deterministic Sorting",
        subtitle: "pathlib.Path.rglob('*') sorted by relative POSIX path",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "ملي كتقلب على كل الملفات داخل مجلد بـ rglob(\"*\")، كل نظام تشغيل كيعطيك الملفات بـ ترتيب شكل (Linux ext4 ماشي بحال Windows NTFS). إلا ما رتبناهمش قبل ما نرقموا الـ chunks، نفس المشروع غادي يخرجلك chunk_ids مخلطين فـ كل بيسي!",
          analogy:
            "بحال شي مكتبة كترتب الكتوبة حسب الشكارة لي جاو فيها: خاصك ديما تستّفهم أبجديا باش الصفحة رقم 12 تبقى هي نفسها عند كلشي."
        },
        firstPrinciples: [
          {
            heading: "Why filesystem order is never guaranteed",
            paragraphs: [
              "Path.rglob('*') delegates directory scanning to OS syscalls. Linux ext4 stores entries in hash trees (HTree order), while Windows NTFS uses B-trees sorted differently.",
              "Because indexer.py assigns sequential integer chunk_ids (0, 1, 2, ...), an unsorted scan changes doc_id order between machines and breaks deterministic tie-breaking in BM25Retriever."
            ],
            table: {
              headers: ["Step", "Expression", "Purpose"],
              rows: [
                ["1", "corpus_dir.rglob('*')", "Recursively yield every file and subfolder"],
                ["2", "key=lambda p: p.relative_to(corpus_dir).as_posix()", "Sort lexicographically by canonical relative path"],
                ["3", "if not path.is_file(): continue", "Skip directories (we only read files)"]
              ]
            }
          }
        ],
        docPane: {
          apiTitle: "Path.rglob(pattern) & sorted(iterable, key=...)",
          signature: "Path.rglob(pattern, *, case_sensitive=None) -> Iterator[Path]",
          params: [
            { name: "pattern", desc: "'*' matches every file and directory at any depth under corpus_dir." },
            { name: "key", desc: "Using relative_to(corpus_dir).as_posix() sorts independent of drive letter or OS slash." },
            { name: "path.is_file()", desc: "Filters out directory entries and broken symlinks before reading." }
          ],
          verifiedSnippet: {
            code: `from pathlib import Path
import tempfile

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root / "b.md").write_text("# B", encoding="utf-8")
    (root / "sub").mkdir()
    (root / "sub" / "a.py").write_text("x = 1", encoding="utf-8")

    found = sorted(
        (p for p in root.rglob("*") if p.is_file()),
        key=lambda p: p.relative_to(root).as_posix(),
    )
    print([p.relative_to(root).as_posix() for p in found])`,
            output: `['b.md', 'sub/a.py']`
          },
          officialDocs: [
            {
              label: "Python Docs — Path.rglob",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.Path.rglob"
            },
            {
              label: "Python Docs — sorted()",
              url: "https://docs.python.org/3/library/functions.html#sorted"
            }
          ]
        },
        codePane: {
          filePath: "src/scanner.py",
          lines: "L22-L39",
          code: `# WHY: Deterministic, filtered file discovery avoids hidden index diffs
# across Windows and Linux filesystems.
def scan_corpus(
    corpus_dir: Path,
    allowed_extensions: tuple[str, ...] = ALLOWED_EXTENSIONS,
    excluded_dirs: tuple[str, ...] = EXCLUDED_DIRS,
) -> list[Path]:
    """Return sorted allowed files under corpus_dir, skipping excluded dirs."""
    excluded = set(excluded_dirs)
    files: list[Path] = []
    # WHY: rglob() yields entries in OS/filesystem order; sorting by POSIX
    # relative path makes chunk_ids deterministic across Windows and Linux.
    for path in sorted(
        corpus_dir.rglob("*"),
        key=lambda p: p.relative_to(corpus_dir).as_posix(),
    ):
        if not path.is_file():
            continue`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Sorting by p.relative_to(corpus_dir).as_posix() produces the exact same file traversal order—and therefore identical chunk_id numbers—on Windows 11 and Ubuntu."
            },
            {
              label: "WHAT BREAKS",
              text: "Without sorting, ext4 directory order causes index.json diffs between runs and alters tie-breaking in heapq.nlargest(..., key=lambda x: (x[1], -x[0]))."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "NTFS happens to return entries mostly alphabetically, which masks missing-sort bugs during Windows testing until you move to Linux."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "rglob() returns OS-dependent order; sorting by relative_to(corpus_dir).as_posix() makes chunk_ids deterministic across Windows and Linux."
      },
      {
        id: "m1-l2",
        title: "Safe EXCLUDED_DIRS Filtering",
        subtitle: "Why relative_to(corpus_dir).parent.parts beats path.parts",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "خاصنا نتجاهلو مجلدات بحال .git و __pycache__ و .venv داخل الـ corpus. ولكن إلا شفتي path.parts كاملين، وصدق المشروع ديالك مخزون وسط مجلد سميتو .venv (بحال فـ pytest)، غادي ترفض كاع الملفات بالغلط! داكشي علاش كنشوفو غير الأجزاء النسبية داخل corpus_dir.",
          analogy:
            "بحال حارس قالو ليه: 'ما تدخلش لبيوت الخزين داخل الدار'. ما خاصوش يشوف واش الدار كاملة جاية فزنقة سميتها 'زنقة الخزين'!"
        },
        firstPrinciples: [
          {
            heading: "The ancestor-directory trap",
            paragraphs: [
              "Suppose a test harness or user creates the corpus at /tmp/.venv/corpus/docs/a.py. Calling path.parts produces ('/', 'tmp', '.venv', 'corpus', 'docs', 'a.py'), which contains '.venv'.",
              "Checking path.relative_to(corpus_dir).parent.parts produces ('docs',) only. Nested /corpus/nested/.venv/bad.py still gets skipped because its relative parent parts are ('nested', '.venv')."
            ],
            diagram: `path = /tmp/.venv/corpus/docs/a.py   corpus_dir = /tmp/.venv/corpus

BUG:  path.parts                         -> ('/', 'tmp', '.venv', 'corpus', 'docs', 'a.py')  [SKIPPED!]
SAFE: path.relative_to(corpus).parent.parts -> ('docs',)                                      [KEPT!]`
          },
          {
            heading: "O(1) set lookup and case-insensitive suffixes",
            paragraphs: [
              "Converting excluded_dirs to a set once before the loop makes each membership test O(1) instead of scanning the tuple repeatedly.",
              "Checking path.suffix.lower() handles uppercase extensions like README.MD or SCRIPT.PY while matching lowercase ALLOWED_EXTENSIONS."
            ]
          }
        ],
        docPane: {
          apiTitle: "PurePath.relative_to(), .parent.parts & .suffix",
          signature: "path.relative_to(corpus_dir).parent.parts -> tuple[str, ...]",
          params: [
            { name: "relative_to(other)", desc: "Strips the corpus_dir prefix so ancestor folder names never pollute the check." },
            { name: ".parent.parts", desc: "Directory segments strictly inside corpus_dir, excluding the filename itself." },
            { name: ".suffix.lower()", desc: "File extension including leading dot ('.py', '.md', '.txt'), normalized to lowercase." }
          ],
          verifiedSnippet: {
            code: `from pathlib import PurePosixPath

corpus = PurePosixPath("/tmp/.venv/corpus")
good = PurePosixPath("/tmp/.venv/corpus/docs/a.py")
bad = PurePosixPath("/tmp/.venv/corpus/nested/.venv/b.py")
excluded = {".git", "__pycache__", ".venv"}

print("BUG  good in full parts:", any(p in excluded for p in good.parts))
print("SAFE good in rel parts:", any(p in excluded for p in good.relative_to(corpus).parent.parts))
print("SAFE bad  in rel parts:", any(p in excluded for p in bad.relative_to(corpus).parent.parts))`,
            output: `BUG  good in full parts: True
SAFE good in rel parts: False
SAFE bad  in rel parts: True`
          },
          officialDocs: [
            {
              label: "Python Docs — PurePath.relative_to",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.PurePath.relative_to"
            },
            {
              label: "Python Docs — PurePath.parts",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.PurePath.parts"
            },
            {
              label: "Python Docs — PurePath.suffix",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.PurePath.suffix"
            }
          ]
        },
        codePane: {
          filePath: "src/scanner.py",
          lines: "L39-L46",
          code: `        # WHY: Check ONLY parts *relative* to corpus_dir. Checking path.parts
        # would wrongly skip the entire corpus if an ancestor directory above
        # corpus_dir happens to be named \`.venv\` or \`.git\`.
        rel_parts = path.relative_to(corpus_dir).parent.parts
        if any(part in excluded for part in rel_parts):
            continue
        if path.suffix.lower() in allowed_extensions:
            files.append(path)
    return files`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Only folders nested INSIDE corpus_dir are inspected against excluded, so tests/workspaces placed under a parent folder named .venv still scan properly (verified by test_scan_corpus_relative_excluded_dirs)."
            },
            {
              label: "WHAT BREAKS",
              text: "Checking path.parts silently returns [] when any ancestor matches .git or .venv, producing an empty index with zero error messages."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Using path.suffix.lower() keeps extension filtering consistent across case-insensitive Windows NTFS and case-sensitive Linux ext4."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Checking path.relative_to(corpus_dir).parent.parts ignores ancestor directories above the corpus while still skipping nested .git, __pycache__, and .venv folders."
      },
      {
        id: "m1-l3",
        title: "Canonical POSIX Path Normalization",
        subtitle: "Why .as_posix() and base_dir prevent 0.0 IoU on Windows",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "ملفات الـ evaluation الذهبية ديما مكتوبة بـ السلاش العادي (data/raw/vllm-0.10.1/...). إيلا كنتي فـ Windows وكتبتي str(path) غادي تخرجلك باك سلاش (\\)، و compute_iou كيطلب تطابق تام ديال السمية... يعني غادي تاخد 0.0 فكلشي! .as_posix() كيرجع كلشي سلاش عادي (/).",
          analogy:
            "بحال شي عنوان كيتطلب 'casablanca/maarif': إلا كتبتي 'casablanca\\maarif' السيستيم كيقولك ما كايناش نفس الزنقة!"
        },
        firstPrinciples: [
          {
            heading: "Exact string equality gates Span IoU",
            paragraphs: [
              "In src/evaluator.py, the very first line of compute_iou() checks: if pred.file_path != gold.file_path: return 0.0.",
              "Every gold dataset stores relative POSIX paths like 'data/raw/vllm-0.10.1/docs/features/lora.md'. Any backslash or leading absolute directory prefix causes zero recall."
            ]
          },
          {
            heading: "Three branches in normalize_file_path()",
            paragraphs: [
              "Branch 1 (absolute path inside root): strips root via relative_to(root) and converts slashes with .as_posix().",
              "Branch 2 (relative path with explicit base_dir): calls .resolve() on both sides before relative_to() so '.' or '..' segments normalize cleanly.",
              "Branch 3 (ValueError fallback): external temp paths (like pytest tmp_path outside cwd) cannot be made relative, so the catch block still returns file_path.as_posix()."
            ]
          }
        ],
        docPane: {
          apiTitle: "PurePath.as_posix() & Path.resolve()",
          signature: "PurePath.as_posix() -> str  |  Path.resolve() -> Path",
          params: [
            { name: "file_path", desc: "Input Path (absolute or relative) returned by scan_corpus()." },
            { name: "base_dir", desc: "Project root used to strip prefixes; defaults to Path.cwd() when None." },
            { name: "ValueError", desc: "Raised by relative_to() when file_path is outside root; caught safely." }
          ],
          verifiedSnippet: {
            code: `from pathlib import PureWindowsPath

win_rel = PureWindowsPath(r"data\\raw\\vllm-0.10.1\\docs\\lora.md")
print("raw str :", str(win_rel))
print("as_posix:", win_rel.as_posix())

root = PureWindowsPath(r"C:\\repo")
inside = PureWindowsPath(r"C:\\repo\\data\\raw\\a.py")
outside = PureWindowsPath(r"D:\\other\\b.md")
print("inside  :", inside.relative_to(root).as_posix())
try:
    outside.relative_to(root)
except ValueError:
    print("outside :", outside.as_posix())`,
            output: `raw str : data\\raw\\vllm-0.10.1\\docs\\lora.md
as_posix: data/raw/vllm-0.10.1/docs/lora.md
inside  : data/raw/a.py
outside : D:/other/b.md`
          },
          officialDocs: [
            {
              label: "Python Docs — PurePath.as_posix",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.PurePath.as_posix"
            },
            {
              label: "Python Docs — Path.resolve",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.Path.resolve"
            }
          ]
        },
        codePane: {
          filePath: "src/scanner.py",
          lines: "L49-L68",
          code: `# WHY: Gold dataset paths always use forward slashes (\`data/raw/...\`), so
# Windows backslashes must be converted via \`.as_posix()\` before indexing.
def normalize_file_path(file_path: Path, base_dir: Path | None = None) -> str:
    """Convert file_path to a POSIX string relative to base_dir when inside."""
    root = base_dir if base_dir is not None else Path.cwd()
    if file_path.is_absolute():
        try:
            rel_path = file_path.relative_to(root)
            return rel_path.as_posix()
        except ValueError:
            # WHY: External temp paths outside root still need POSIX slashes.
            return file_path.as_posix()
    if base_dir is not None:
        try:
            return file_path.resolve().relative_to(base_dir.resolve()).as_posix()
        except ValueError:
            return file_path.as_posix()
    # [LINUX 1337 CLUSTER VERSION]: str(file_path) already uses \`/\`, so
    # \`.as_posix()\` is a harmless no-op on Ubuntu while mandatory on Windows.
    return file_path.as_posix()`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Produces canonical 'data/raw/...' strings matching gold evaluation datasets, regardless of OS separator or working directory."
            },
            {
              label: "WHAT BREAKS",
              text: "Skipping .as_posix() on Windows writes 'data\\\\raw\\\\...' into chunks.json, causing compute_iou() to return 0.0 on every single question."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Mandatory on Windows 11; a harmless no-op on 1337 Ubuntu clusters where paths already use '/'."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "normalize_file_path strips base_dir when inside, catches ValueError for external temp paths, and calls .as_posix() so Windows '\\' never breaks compute_iou()."
      },
      {
        id: "m1-l4",
        title: "Lossless Raw Text Reading",
        subtitle: "End-to-end trace of read_file_raw() and offset preservation",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "هاد الدالة هي آخر بوابة قبل التقطيع: كتقرا الملف بالضبط كيف ما هو فـ الديسك (encoding=\"utf-8\" + errors=\"replace\" + newline=\"\"). لا كتبدل \\r\\n ولا كطيّح على بايت خاسر. وهاد نفس الدالة هي لي كيعاود يستعملها generator.py باش يقطع الجواب المباشر من الديسك.",
          analogy:
            "بحال سكانير ديال أوراق أصلية: خاصو يصور الورقة كيما هي بلا ما يقصّ الهوامش وبلا ما يمسح حتى سطر، باش تقدر ترجع لنفس النقطة بالملّيمتر من بعد."
        },
        firstPrinciples: [
          {
            heading: "Comparing Path.read_text() vs. open(..., newline='')",
            paragraphs: [
              "Path.read_text(encoding='utf-8') looks shorter, yet it omits newline=''. That triggers Python's Universal Newlines translation and corrupts character offsets on every Windows CRLF file.",
              "Both offline indexing (src/indexer.py) and online disk slicing (src/generator.py) call read_file_raw(). Using one shared reader guarantees that raw_text[first:last] matches the exact indexed slice every time."
            ],
            table: {
              headers: ["Reader Call", "CRLF Length", "Slice [10:16]", "Invalid Byte 0xFF"],
              rows: [
                ["path.read_text(encoding='utf-8')", "15 (-3 drift)", "'ne 2\\n' (corrupted)", "Raises UnicodeDecodeError"],
                ["open(..., errors='replace', newline='')", "18 (exact disk)", "'Line 2' (exact)", "Replaced with U+FFFD"]
              ]
            }
          }
        ],
        docPane: {
          apiTitle: "Path.open(mode='r', encoding='utf-8', errors='replace', newline='')",
          signature: "Path.open(mode='r', buffering=-1, encoding=None, errors=None, newline=None)",
          params: [
            { name: "encoding='utf-8'", desc: "Overrides OS locale (Windows cp1252) with standard UTF-8." },
            { name: "errors='replace'", desc: "Replaces invalid bytes with U+FFFD so indexing never crashes." },
            { name: "newline=''", desc: "Preserves exact '\\r\\n', '\\r', and '\\n' sequences verbatim." }
          ],
          verifiedSnippet: {
            code: `from pathlib import Path
import tempfile

with tempfile.TemporaryDirectory() as tmp:
    p = Path(tmp) / "win.md"
    payload = b"Line 1\\r\\n\\r\\nLine 2\\r\\n"
    p.write_bytes(payload)

    default_text = p.read_text(encoding="utf-8")
    with p.open("r", encoding="utf-8", errors="replace", newline="") as h:
        raw_text = h.read()

    print("disk bytes:", len(payload))
    print("read_text :", len(default_text), "slice[10:16]=", repr(default_text[10:16]))
    print("raw_read  :", len(raw_text), "slice[10:16]=", repr(raw_text[10:16]))`,
            output: `disk bytes: 18
read_text : 15 slice[10:16]= 'ne 2\\n'
raw_read  : 18 slice[10:16]= 'Line 2'`
          },
          officialDocs: [
            {
              label: "Python Docs — Path.open",
              url: "https://docs.python.org/3/library/pathlib.html#pathlib.Path.open"
            },
            {
              label: "Python Docs — codecs Error Handlers",
              url: "https://docs.python.org/3/library/codecs.html#error-handlers"
            }
          ]
        },
        codePane: {
          filePath: "src/scanner.py",
          lines: "L71-L83",
          code: `# WHY: Preserves exact raw characters (\`\\r\\n\` untouched) so character offsets
# match disk bytes/code points during span evaluation and snippet slicing.
def read_file_raw(file_path: Path) -> str:
    """Read a text file preserving original line endings and invalid bytes."""
    # WHY: \`errors="replace"\` prevents a single stray non-UTF-8 byte in a
    # large third-party repo from aborting the entire indexing run.
    # [LINUX 1337 CLUSTER VERSION]: \`newline=""\` is still safe on Ubuntu
    # where files use \`\\n\`, keeping identical code across both OSes.
    with file_path.open(
        "r", encoding="utf-8", errors="replace", newline=""
    ) as handle:
        return handle.read()`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Reused by both indexer.py (offline) and generator.py (online fresh disk slicing) so offsets stored in chunks.json always read back the exact original text."
            },
            {
              label: "WHAT BREAKS",
              text: "Calling path.read_text() shrinks every CRLF line by 1 char, making read_text()[10:16] return 'ne 2\\n' instead of 'Line 2' on the test file above."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Preserves '\\r\\n' verbatim on Windows and passes '\\n' through unchanged on Ubuntu, keeping one unified code path."
            }
          ]
        },
        playgroundId: "pg-crlf",
        defenseTip:
          "Never use Path.read_text() when storing character offsets: open(..., encoding='utf-8', errors='replace', newline='') is shared by indexer and generator for exact slicing."
      }
    ]
  });
})();
