(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m0",
    number: 0,
    title: "Foundations",
    sourceFile: "src/config.py, pyproject.toml & src/models.py",
    status: "complete",
    summary:
      "First-principles foundations before writing a single line of retrieval code: bytes vs. Unicode code points, CRLF offset drift, cross-OS paths, uv/mypy tooling, and Pydantic v2 data contracts.",
    playgroundId: null,
    lessons: [
      {
        id: "m0-l1",
        title: "Bytes, Unicode Code Points & UTF-8",
        subtitle: "Why RAM stores bytes while Python slices code points",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "البيسي والـ RAM ما كيعرفو لا حروف لا إيموجي، كيعرفو غير بايتات (أرقام من 0 حتى 255). باش نكتبو 'é' ولا 'م' ولا '🚀'، UTF-8 كيحول كل حرف لـ بايت واحد حتى لـ 4 بايتات، بينما Python str كيعدّ غير الحروف (code points). يعني طول النص بالبايت ماشي ديما هو len(s)!",
          analogy:
            "بحال شي كاميون فيه صناديق بأحجام مختلفة: صندوق ديال حرف 'A' فيه كيلو (1B)، وصندوق ديال '🚀' فيه 4 كيلو (4B). ملي كتحسب شحال من صندوق، كيطلع 1، ولكن الوزن الحقيقي فـ الديسك كيتبدل."
        },
        firstPrinciples: [
          {
            heading: "From raw bytes to variable-length UTF-8",
            paragraphs: [
              "A file on disk stores a flat sequence of bytes (integers 0 through 255). ASCII maps the first 128 English characters and symbols to single bytes, which left no room for accents, Arabic, or emoji.",
              "Unicode assigns a unique integer called a code point to every character (written U+0041 for 'A'). UTF-8 encodes each code point into 1 to 4 bytes while keeping all ASCII bytes identical.",
              "In Python 3, a bytes object indexes raw bytes, and a str object indexes Unicode code points. Your chunk offsets (first_character_index, last_character_index) index Python str code points."
            ],
            table: {
              headers: ["Character", "Code Point", "UTF-8 Bytes (Hex)", "UTF-8 len()", "Python str len()"],
              rows: [
                ["'A'", "U+0041", "41", "1", "1"],
                ["'é'", "U+00E9", "c3 a9", "2", "1"],
                ["'م'", "U+0645", "d9 85", "2", "1"],
                ["'🚀'", "U+1F680", "f0 9f 9a 80", "4", "1"]
              ]
            }
          },
          {
            heading: "Why invalid bytes happen in real corpora",
            paragraphs: [
              "Open-source repositories sometimes contain a stray Latin-1 byte (for example 0xFF) inside a comment or doc file. Decoding with default strict mode raises UnicodeDecodeError and crashes the entire indexing run.",
              "Passing errors=\"replace\" substitutes U+FFFD (the replacement character '\uFFFD') so the reader stays lossless on valid UTF-8 and resilient on malformed bytes."
            ]
          }
        ],
        docPane: {
          apiTitle: "str.encode() & bytes.decode(errors='replace')",
          signature: "bytes.decode(encoding='utf-8', errors='strict') -> str",
          params: [
            { name: "encoding", desc: "Codec name; 'utf-8' matches standard JSON and source code corpora." },
            { name: "errors", desc: "'replace' swaps invalid byte sequences with U+FFFD instead of raising UnicodeDecodeError." }
          ],
          verifiedSnippet: {
            code: `for ch in ("A", "é", "م", "🚀"):
    raw = ch.encode("utf-8")
    print(f"{ch!r} len(str)={len(ch)} len(bytes)={len(raw)} hex={raw.hex(' ')}")

bad = b"hi\\xff!"
decoded = bad.decode("utf-8", errors="replace")
print("replace:", repr(decoded), "ascii:", ascii(decoded))`,
            output: `'A' len(str)=1 len(bytes)=1 hex=41
'é' len(str)=1 len(bytes)=2 hex=c3 a9
'م' len(str)=1 len(bytes)=2 hex=d9 85
'🚀' len(str)=1 len(bytes)=4 hex=f0 9f 9a 80
replace: 'hi\uFFFD!' ascii: 'hi\\ufffd!'`
          },
          officialDocs: [
            {
              label: "Python Docs — Unicode HOWTO",
              url: "https://docs.python.org/3/howto/unicode.html"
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
              text: "Explicit encoding='utf-8' avoids platform-dependent defaults (cp1252 on Windows vs. UTF-8 on Linux), and errors='replace' prevents a single corrupted byte from killing an indexing job."
            },
            {
              label: "WHAT BREAKS",
              text: "Without encoding='utf-8', Windows Python uses the system locale (often cp1252), throwing UnicodeDecodeError on emojis or box-drawing characters inside Markdown docs."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "UTF-8 is the default on 1337 Ubuntu machines, which hides missing encoding='utf-8' bugs until someone runs the same code on Windows 11."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Python 3 str counts Unicode code points (len('🚀') == 1), while UTF-8 stores 1-4 bytes per code point; we always pass encoding='utf-8' and errors='replace'."
      },
      {
        id: "m0-l2",
        title: "Line Endings (\\r\\n vs \\n) & Offset Drift",
        subtitle: "Why Python silently shrinks Windows files without newline=''",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "فـ Windows كل سطر كيسالي بـ جوج حروف (\\r\\n)، وفـ Linux كيسالي غير بـ واحد (\\n). ملي كتفتح ملف بـ Python العادي بلا newline=\"\"، كيمسح الـ \\r من كل سطر بوحدو! النتيجة؟ النص كينقص بـ حرف فكل سطر، وكل offset [first:last] كيديك لبلاصة غالطة.",
          analogy:
            "بحال شي واحد عطاك رقم السطر والحرف فـ نسخة فيها 2 حروف فـ آخر كل سطر، ونتا قريتي نسخة ممسوحين منها. فـ السطر الأول فرق ديال 0، وفـ السطر 50 كتولي هايط بـ 50 حرف كاملين!"
        },
        firstPrinciples: [
          {
            heading: "Two control characters from 1960s teletypes",
            paragraphs: [
              "Physical teletype printers needed two separate mechanical commands at the end of a line: Carriage Return (\\r, 0x0D) moved the print head back to column 0, and Line Feed (\\n, 0x0A) rolled the paper up one row.",
              "Windows kept the pair CRLF (\\r\\n) for text files. Unix and Linux simplified it to a single LF (\\n). That 1-character difference matters whenever you compute exact character indices."
            ],
            diagram: `Disk bytes:   L  i  n  e  1  \\r  \\n  L  i  n  e  2  \\r  \\n
raw index:    0  1  2  3  4   5   6  7  8  9 10 11  12  13   (len = 14)

newline=None: L  i  n  e  1  \\n  L  i  n  e  2  \\n
drifted idx:  0  1  2  3  4   5  6  7  8  9 10  11           (len = 12, -2!)

Slice [7:12]: raw='Line2'   vs   translated='ine2\\n'  <-- SILENT DRIFT`
          },
          {
            heading: "How Universal Newlines breaks RAG offsets",
            paragraphs: [
              "By default, open(..., newline=None) enables Universal Newlines mode: Python silently translates every \\r\\n and \\r into \\n during reading.",
              "Passing newline=\"\" disables translation completely. You still iterate and slice normal str characters, and every index matches the exact raw file on disk."
            ]
          }
        ],
        docPane: {
          apiTitle: "open(..., newline='') & io.TextIOWrapper",
          signature: "open(file, mode='r', buffering=-1, encoding=None, errors=None, newline=None, closefd=True, opener=None)",
          params: [
            { name: "newline=None", desc: "Default: translates '\\r\\n' and '\\r' into '\\n', shrinking string length by 1 per CRLF line." },
            { name: "newline=''", desc: "Disables translation on read so '\\r\\n' remains two characters in the returned str." }
          ],
          verifiedSnippet: {
            code: `import io

payload = b"Line1\\r\\nLine2\\r\\n"
raw = io.TextIOWrapper(io.BytesIO(payload), encoding="utf-8", newline="").read()
translated = io.TextIOWrapper(io.BytesIO(payload), encoding="utf-8", newline=None).read()

print("raw:", repr(raw), "len=", len(raw), "slice[7:12]=", repr(raw[7:12]))
print("def:", repr(translated), "len=", len(translated), "slice[7:12]=", repr(translated[7:12]))`,
            output: `raw: 'Line1\\r\\nLine2\\r\\n' len= 14 slice[7:12]= 'Line2'
def: 'Line1\\nLine2\\n' len= 12 slice[7:12]= 'ine2\\n'`
          },
          officialDocs: [
            {
              label: "Python Docs — open() newline parameter",
              url: "https://docs.python.org/3/library/functions.html#open"
            },
            {
              label: "Python Docs — io.TextIOWrapper",
              url: "https://docs.python.org/3/library/io.html#io.TextIOWrapper"
            }
          ]
        },
        codePane: {
          filePath: "src/scanner.py",
          lines: "L10-L15, L78-L83",
          code: `#1 defense question:
    Why pass \`newline=""\` to \`open()\`? Without it, Python on Windows converts
    \`\\r\\n\` to \`\\n\`, shrinking the string by 1 char per line and shifting
    every downstream \`[first:last]\` character offset against the real file.

    with file_path.open(
        "r", encoding="utf-8", errors="replace", newline=""
    ) as handle:
        return handle.read()`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Passing newline='' keeps raw '\\r\\n' characters intact so every [first:last] chunk offset matches the exact file contents stored on disk."
            },
            {
              label: "WHAT BREAKS",
              text: "On a 200-line Windows CRLF file, omitting newline='' shifts the bottom of the file by 200 characters, corrupting Span IoU and returning cut-off snippets in generator.py."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "On Linux files with '\\n', newline='' behaves identically to newline=None, so keeping newline='' makes the exact same code safe on both OSes."
            }
          ]
        },
        playgroundId: "pg-crlf",
        defenseTip:
          "Default open() translates \\r\\n into \\n and shrinks offsets by 1 char per line; newline='' preserves exact disk indices on Windows and is a safe no-op on Linux."
      },
      {
        id: "m0-l3",
        title: "Filesystems, Paths & Centralized Config",
        subtitle: "pathlib.Path vs. raw strings and typing.Final constants",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "بدل ما نلصقو المسارات بالـ '+' بحال \"data\" + \"/\" + \"raw\" ونوقعو فـ مشاكل السلاش بين Windows (\\) و Linux (/)، كنستعملو pathlib.Path لي كيفهم جوج أنظمة تلقائيا. وكاع الأرقام الثابتة (2000، 1.2، 0.75، 0.05) كنجمعوهم فـ src/config.py بـ Final باش ما ندورو نقلبو عليهم فكل ملف.",
          analogy:
            "بحال لوحة التحكم ديال الدار (التابلو ديال الضو): كاع لي ديجونكتور مجموعين فـ بلاصة وحدة. إلا بغيتي تبدل threshold ما كتبقاش تحفر فالحيط ديال كل بيت."
        },
        firstPrinciples: [
          {
            heading: "How OS paths differ (POSIX vs. Windows)",
            paragraphs: [
              "Filesystems organize files as a rooted tree of directories. Linux (POSIX) separates path segments with forward slash '/', while Windows uses backslash '\\' and drive letters such as 'C:\\'.",
              "Concatenating strings with hardcoded slashes fails across OSes or creates duplicate slashes ('a//b'). pathlib.Path represents paths as structured objects and overloads '/' to join segments cleanly."
            ],
            table: {
              headers: ["Operation", "Raw string (fragile)", "pathlib.Path (safe)"],
              rows: [
                ["Join path", "root + '/' + 'raw'", "root / 'raw'"],
                ["Extension", "p.split('.')[-1]", "p.suffix.lower()"],
                ["Force POSIX", "p.replace('\\\\', '/')", "p.as_posix()"],
                ["Reassign guard", "MAX = 2000", "MAX: Final[int] = 2000"]
              ]
            }
          },
          {
            heading: "Single source of truth with typing.Final",
            paragraphs: [
              "Annotating constants with typing.Final tells mypy --strict to reject accidental reassignment anywhere in the codebase.",
              "Using tuple[str, ...] instead of list[str] for ALLOWED_EXTENSIONS and EXCLUDED_DIRS prevents runtime code from accidentally mutating global configuration."
            ]
          }
        ],
        docPane: {
          apiTitle: "pathlib.Path, PureWindowsPath & typing.Final",
          signature: "Path(*pathsegments) / child  |  Final[T]",
          params: [
            { name: "Path / child", desc: "Joins path segments using the host OS separator automatically." },
            { name: "PurePath.as_posix()", desc: "Returns a string with forward slashes '/' on every OS." },
            { name: "typing.Final[T]", desc: "Marks a constant so static type checkers (mypy) forbid reassignment." }
          ],
          verifiedSnippet: {
            code: `from pathlib import Path, PureWindowsPath

p = Path("data") / "raw" / "docs"
win = PureWindowsPath(r"data\\raw\\vllm\\lora.md")
print("joined:", p.as_posix())
print("win str:", str(win))
print("win posix:", win.as_posix())`,
            output: `joined: data/raw/docs
win str: data\\raw\\vllm\\lora.md
win posix: data/raw/vllm/lora.md`
          },
          officialDocs: [
            {
              label: "Python Docs — pathlib",
              url: "https://docs.python.org/3/library/pathlib.html"
            },
            {
              label: "Python Docs — typing.Final",
              url: "https://docs.python.org/3/library/typing.html#typing.Final"
            }
          ]
        },
        codePane: {
          filePath: "src/config.py",
          lines: "L14-L55",
          code: `from pathlib import Path
from typing import Final

# 1. Default Directories (Path objects, not raw strings)
RAW_DATA_DIR: Final[Path] = Path("data/raw")
PROCESSED_DATA_DIR: Final[Path] = Path("data/processed")
SEARCH_OUT_DIR: Final[Path] = Path("data/output/search_results")
ANSWER_OUT_DIR: Final[Path] = Path("data/output/search_results_and_answer")

# 2. Scanner & Chunking Rules
ALLOWED_EXTENSIONS: Final[tuple[str, ...]] = (".py", ".md", ".txt")
IGNORED_DIRS: Final[tuple[str, ...]] = (".git", "__pycache__", ".venv")
EXCLUDED_DIRS: Final[tuple[str, ...]] = IGNORED_DIRS
MAX_CHUNK_SIZE: Final[int] = 2000
CHUNK_OVERLAP: Final[int] = 200

# 3. Index Artifacts & BM25 Parameters
CHUNKS_FILENAME: Final[str] = "chunks.json"
INDEX_FILENAME: Final[str] = "index.json"
FILENAME_BOOST: Final[int] = 2
BM25_K1: Final[float] = 1.2
BM25_B: Final[float] = 0.75

# 4. Generator & Evaluation Defaults
DEFAULT_LLM_MODEL: Final[str] = "Qwen/Qwen3-0.6B"
TOP_K_CONTEXT_SNIPPETS: Final[int] = 3
MAX_CONTEXT_CHARS: Final[int] = 6000
MAX_NEW_TOKENS: Final[int] = 256
IOU_THRESHOLD: Final[float] = 0.05`,
          whyCallouts: [
            {
              label: "WHY",
              text: "All pipeline limits (2000 chars, 200 overlap, k1=1.2, b=0.75, IoU=0.05) live in one module so tuning experiments never leave stale magic numbers in another file."
            },
            {
              label: "WHAT BREAKS",
              text: "If scanner.py uses list['.py'] instead of tuple, a helper mutating it silently drops extensions across the entire process."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Path('data/raw') accepts forward slashes on both Windows and Linux, then .as_posix() guarantees forward slashes whenever paths leave Python into JSON."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Final marks constants for mypy --strict, tuple prevents runtime mutation, and pathlib.Path avoids manual '/' vs '\\' string bugs."
      },
      {
        id: "m0-l4",
        title: "Modern Tooling: uv, pyproject.toml & mypy",
        subtitle: "Reproducible environments across Windows 11 and 1337 Linux",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "باش الكود لي خدام عندك فـ Windows يخدم بنفس النسخ ديال المكتبات فـ بيسي ديال 1337 (Ubuntu)، كنستعملو uv مع uv.lock لي كيقفل كل نسخة بالضبط. و mypy --strict كيحضي الأنواع ديال الكود ديالنا قبل ما نرانوه، مع استثناء غير 4 مكتبات خارجية ما عندهمش type stubs.",
          analogy:
            "بحال وصفة ديال الطياب فيها المقادير بالغرام بالضبط (uv.lock): سوا طيبتيها فـ كازا ولا فـ خريبكة، كيطلع نفس الطبق!"
        },
        firstPrinciples: [
          {
            heading: "Why uv + lockfiles beat plain pip install",
            paragraphs: [
              "Running pip install transformers grabs whatever latest release exists today. Two months later, a minor update can break evaluation or chat templates.",
              "uv manages a local .venv and records exact resolved package versions and hashes in uv.lock. Running uv sync reproduces the identical environment on both your laptop and the cluster."
            ]
          },
          {
            heading: "Targeted mypy overrides keep strictness intact",
            paragraphs: [
              "With strict = true, mypy requires full type annotations on every function in src/ and tests/. Unannotated third-party packages would trigger missing-stub errors.",
              "Instead of disabling strict mode globally, [[tool.mypy.overrides]] sets ignore_missing_imports = true solely for fire, tqdm, transformers, and torch."
            ],
            table: {
              headers: ["Tool", "Command", "Role in 42/1337 Grading"],
              rows: [
                ["uv", "uv sync", "Creates .venv matching uv.lock deterministically"],
                ["flake8", "uv run flake8 src tests", "Checks PEP 8 style and line lengths"],
                ["mypy", "uv run mypy src tests", "Enforces strict static types (Python 3.10 target)"],
                ["pytest", "uv run pytest -v", "Runs unit tests for models, scanner, chunker, BM25, IoU"]
              ]
            }
          }
        ],
        docPane: {
          apiTitle: "pyproject.toml & stdlib tomllib",
          signature: "tomllib.loads(s: str) -> dict[str, Any]  (Python 3.11+)",
          params: [
            { name: "requires-python", desc: "Minimum supported version (>=3.10) checked by uv and mypy." },
            { name: "[tool.mypy] strict", desc: "Enables disallow_untyped_defs, warn_return_any, check_untyped_defs, etc." },
            { name: "pythonpath = ['.']", desc: "Lets pytest import `from src.models import ...` without editable install hacks." }
          ],
          verifiedSnippet: {
            code: `import tomllib

cfg = tomllib.loads("""
[project]
name = "rag"
requires-python = ">=3.10"
[tool.mypy]
python_version = "3.10"
strict = true
""")
print("project:", cfg["project"]["name"], cfg["project"]["requires-python"])
print("mypy strict:", cfg["tool"]["mypy"]["strict"])`,
            output: `project: rag >=3.10
mypy strict: True`
          },
          officialDocs: [
            {
              label: "uv Docs — Locking & Syncing",
              url: "https://docs.astral.sh/uv/concepts/projects/sync/"
            },
            {
              label: "mypy Docs — Config File & Overrides",
              url: "https://mypy.readthedocs.io/en/stable/config_file.html"
            },
            {
              label: "pytest Docs — Configuration",
              url: "https://docs.pytest.org/en/stable/reference/customize.html"
            }
          ]
        },
        codePane: {
          filePath: "pyproject.toml",
          lines: "L1-L38",
          code: `[project]
name = "rag"
version = "0.1.0"
description = "RAG against the machine"
readme = "README.md"
requires-python = ">=3.10"
dependencies = [
    "fire>=0.7.1",
    "flake8>=7.4.1",
    "mypy>=2.4.1",
    "pydantic>=2.14.4",
    "pytest>=9.2.0",
    "torch>=2.2.0",
    "tqdm>=4.70.1",
    "transformers>=4.56.0",
]

[tool.mypy]
python_version = "3.10"
strict = true
warn_unused_ignores = true

[[tool.mypy.overrides]]
module = [
    "fire", "fire.*", "tqdm", "tqdm.*",
    "transformers", "transformers.*", "torch", "torch.*",
]
ignore_missing_imports = true

[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]`,
          whyCallouts: [
            {
              label: "WHY",
              text: "python_version = '3.10' in mypy guarantees compatibility with the 42/1337 subject baseline even when you develop on Python 3.12+."
            },
            {
              label: "WHAT BREAKS",
              text: "Using Python 3.11+ stdlib modules like tomllib inside src/ breaks on a Python 3.10 evaluator environment; keep runtime src/ strictly 3.10-compatible."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "In Makefile, clean uses a Python shutil.rmtree one-liner on Windows instead of rm -rf, while eval runs ./moulinette on the 1337 Linux cluster."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "uv.lock locks exact versions across Windows and Linux, while scoped mypy overrides ignore missing stubs for only 4 external libs instead of disabling strict mode."
      },
      {
        id: "m0-l5",
        title: "Pydantic v2 Data Contracts",
        subtitle: "Validated JSON schemas, default_factory, and smart unions",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "عوض ما نقبلو أي JSON ونبقاو نقلبو واش فيها مفتاح 'k' ولا لا، Pydantic v2 كيدير البوليسي فالباب: إيلا كان شي رقم مكتوب كنص ولا شي حقل ناقص، كيرفضو دغيا بـ ValidationError. وعقل مزيان على default_factory: بلا بيها كاع الأسئلة غادي ياخدو نفس الـ UUID!",
          analogy:
            "بحال فورمولير فـ السيت فيه حقول إجبارية (int, str): ما كيخليكش تدوز الخطوة الجاية إلا عمرتي كلشي بالنوع الصحيح."
        },
        firstPrinciples: [
          {
            heading: "Boundary validation & model inheritance",
            paragraphs: [
              "Every module exchanges data through 8 Pydantic v2 models in src/models.py. AnsweredQuestion inherits from UnansweredQuestion, and MinimalAnswer inherits from MinimalSearchResults, so shared fields live in one place.",
              "model_validate_json() parses and validates JSON strings in Rust (pydantic-core). model_dump_json(indent=2) writes guaranteed schema-valid JSON outputs for the evaluator."
            ],
            diagram: `UnansweredQuestion (question_id, question)
   └── AnsweredQuestion (+ sources: list[MinimalSource], answer: str)

MinimalSearchResults (question_id, question, retrieved_sources)
   └── MinimalAnswer (+ answer: str)`
          },
          {
            heading: "Two classic Pydantic v2 defense traps",
            paragraphs: [
              "Trap 1 (shared UUID): writing question_id: str = str(uuid.uuid4()) evaluates uuid4() once at class-definition time. Field(default_factory=lambda: str(uuid.uuid4())) runs per instance.",
              "Trap 2 (union mode): RagDataset holds list[AnsweredQuestion | UnansweredQuestion]. Pydantic v2 defaults to 'smart' union mode, scoring each candidate branch by field matches so an answered dict never gets downgraded to UnansweredQuestion. Listing AnsweredQuestion first also guards against left_to_right mode."
            ]
          }
        ],
        docPane: {
          apiTitle: "BaseModel, Field(default_factory=...), model_validate_json",
          signature: "Model.model_validate_json(json_data: str | bytes) -> Model",
          params: [
            { name: "default_factory", desc: "Zero-arg callable invoked on each new instance to produce fresh defaults (like UUID4)." },
            { name: "A | B union", desc: "Pydantic v2 'smart' mode picks the closest matching model branch rather than naive left-to-right." },
            { name: "ValidationError", desc: "Raised when types mismatch or required fields are missing (never silent corruption)." }
          ],
          verifiedSnippet: {
            code: `import uuid
from pydantic import BaseModel, Field, ValidationError

class UnansweredQuestion(BaseModel):
    question_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    question: str

class AnsweredQuestion(UnansweredQuestion):
    answer: str

class RagDataset(BaseModel):
    rag_questions: list[AnsweredQuestion | UnansweredQuestion]

q1 = UnansweredQuestion(question="A?")
q2 = UnansweredQuestion(question="B?")
print("unique ids:", q1.question_id != q2.question_id)

ds = RagDataset.model_validate_json(
    '{"rag_questions":[{"question":"X?","answer":"Y"},{"question":"Z?"}]}'
)
print("types:", [type(q).__name__ for q in ds.rag_questions])

try:
    RagDataset.model_validate_json('{"rag_questions":"bad"}')
except ValidationError as exc:
    print("caught error count:", exc.error_count())`,
            output: `unique ids: True
types: ['AnsweredQuestion', 'UnansweredQuestion']
caught error count: 1`
          },
          officialDocs: [
            {
              label: "Pydantic v2 — Models",
              url: "https://docs.pydantic.dev/latest/concepts/models/"
            },
            {
              label: "Pydantic v2 — Fields & default_factory",
              url: "https://docs.pydantic.dev/latest/concepts/fields/"
            },
            {
              label: "Pydantic v2 — Unions (smart mode)",
              url: "https://docs.pydantic.dev/latest/concepts/unions/"
            }
          ]
        },
        codePane: {
          filePath: "src/models.py",
          lines: "L19-L70",
          code: `class MinimalSource(BaseModel):
    file_path: str
    first_character_index: int
    last_character_index: int

class UnansweredQuestion(BaseModel):
    # WHY: default_factory calls uuid4() per instance instead of sharing one
    # UUID across every object created without an explicit question_id.
    question_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    question: str

class AnsweredQuestion(UnansweredQuestion):
    # WHY: Inherits question_id and question so both question types stay
    # interchangeable in RagDataset and evaluation lookups.
    sources: list[MinimalSource]
    answer: str

class RagDataset(BaseModel):
    # WHY: Pydantic v2 uses "smart" union matching by default; listing the
    # stricter AnsweredQuestion first also keeps schema intent explicit.
    rag_questions: list[AnsweredQuestion | UnansweredQuestion]`,
          whyCallouts: [
            {
              label: "WHY",
              text: "model_validate_json catches schema bugs immediately at CLI boundaries, while model_dump_json serializes StudentSearchResults in the exact grading format."
            },
            {
              label: "WHAT BREAKS",
              text: "If you write default=str(uuid.uuid4()) instead of default_factory, every question without an explicit ID collapses onto the same key inside answered_by_id."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Pydantic v2 schemas are pure JSON contracts identical across OSes; passing encoding='utf-8' when reading dataset files keeps Arabic/Unicode questions consistent."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "default_factory creates a fresh UUID4 per instance, and Pydantic v2 'smart' union mode matches AnsweredQuestion cleanly while keeping intent explicit by listing it first."
      }
    ]
  });
})();
