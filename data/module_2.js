(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m2",
    number: 2,
    title: "Structure-Aware Chunker",
    sourceFile: "src/chunker.py",
    status: "complete",
    summary:
      "Split raw Python, Markdown, and plain text files into <= 2000-character retrieval chunks while strictly preserving the Golden Invariant on character offsets.",
    playgroundId: "pg-chunker",
    lessons: [
      {
        id: "m2-l1",
        title: "Character Spans, Golden Invariant & the .strip() Trap",
        subtitle: "Half-open [first:last] slices, frozen TextChunk, and ValueError under -O",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "كل chunk كنخرجوه خاصو يبقى مربوط بالبلاصة الحقيقية ديالو فـ الملف الأصلي: إلا درنا raw_text[first:last] خاصو يعطينا نفس النص حرف بـ حرف. إلا عيّطنا على .strip() قبل ما نحسبو الإزاحات، كنمسحو فراغات فالأول وكنزحزحو كاع الأرقام ديال الحروف لي من بعد!",
          analogy:
            "بحال ملي كتقطع سطر من جريدة وكتقيد 'من الكلمة 10 حتى 40': إلا قصّيتي الهامش الأبيض بلاما تبدّل الرقم، الترقيم غادي يولي غالط."
        },
        firstPrinciples: [
          {
            heading: "Half-open slices and the Golden Invariant",
            paragraphs: [
              "Python string slices use half-open intervals [first, last): index first is included, index last is excluded, and slice length is exactly last - first.",
              "Every chunk emitted by src/chunker.py obeys the Golden Invariant: 0 <= first < last <= len(raw_text), last - first <= 2000, and raw_text[first:last] == chunk.text."
            ],
            table: {
              headers: ["Check", "Condition", "Why it matters"],
              rows: [
                ["Bounds", "0 <= first < last <= len(raw_text)", "Rejects negative, empty, or out-of-range offsets"],
                ["Size cap", "last - first <= max_chunk_size <= 2000", "Enforces the hard 42/1337 chunk limit"],
                ["Exactness", "raw_text[first:last] == chunk.text", "Guarantees disk slicing and evaluator IoU agree"]
              ]
            }
          },
          {
            heading: "Why .strip() breaks offsets and assert disappears",
            paragraphs: [
              "Calling raw_text.strip() removes leading whitespace before slicing, shifting every offset left by the number of removed characters. Instead, chunk_file() tests chunk_text.strip() purely as a boolean filter to skip blank chunks without altering kept spans.",
              "Running Python with python -O strips all assert statements from bytecode. Raising ValueError keeps Golden Invariant validation active in every execution mode."
            ]
          }
        ],
        docPane: {
          apiTitle: "@dataclass(frozen=True) & ValueError vs assert",
          signature: "class TextChunk(file_path: str, first_character_index: int, last_character_index: int, text: str)",
          params: [
            { name: "frozen=True", desc: "Prevents accidental mutation of chunk offsets after construction." },
            { name: "chunk_text.strip()", desc: "Used only to detect whitespace-only spans; never reassigned back to chunk_text." },
            { name: "raise ValueError(...)", desc: "Survives python -O optimization, unlike bare assert statements." }
          ],
          verifiedSnippet: {
            code: `from dataclasses import dataclass

@dataclass(frozen=True)
class Chunk:
    first: int
    last: int
    text: str

raw = "   hello world\\n"
bad_text = raw.strip()
print("stripped matches [0:len]:", raw[0:len(bad_text)] == bad_text)
good = Chunk(0, len(raw), raw[0:len(raw)])
print("kept matches [first:last]:", raw[good.first:good.last] == good.text)
print("len:", good.last - good.first)`,
            output: `stripped matches [0:len]: False
kept matches [first:last]: True
len: 15`
          },
          officialDocs: [
            {
              label: "Python Docs — dataclasses",
              url: "https://docs.python.org/3/library/dataclasses.html"
            },
            {
              label: "Python Docs — str.strip",
              url: "https://docs.python.org/3/library/stdtypes.html#str.strip"
            },
            {
              label: "Python Docs — The assert statement",
              url: "https://docs.python.org/3/reference/simple_stmts.html#the-assert-statement"
            }
          ]
        },
        codePane: {
          filePath: "src/chunker.py",
          lines: "L27-L34, L204-L241",
          code: `@dataclass(frozen=True)
class TextChunk:
    """Immutable chunk carrying exact character offsets in its raw file."""

    file_path: str
    first_character_index: int
    last_character_index: int
    text: str


# WHY: Single dispatcher that filters blank chunks without mutating offsets
# and enforces the Golden Invariant via ValueError (active even under -O).
def chunk_file(
    file_path: Path,
    normalized_path: str,
    raw_text: str,
    max_chunk_size: int = MAX_CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[TextChunk]:
    """Chunk a file according to extension and enforce offset invariants."""
    if not raw_text.strip():
        return []
    spans = (
        chunk_python_file(raw_text, max_chunk_size, overlap)
        if file_path.suffix.lower() == ".py"
        else chunk_doc_file(raw_text, max_chunk_size, overlap)
    )
    chunks: list[TextChunk] = []
    for first, last in spans:
        chunk_text = raw_text[first:last]
        # WHY: Skip whitespace-only spans without stripping kept spans.
        if not chunk_text.strip():
            continue
        if not (0 <= first < last <= len(raw_text)):
            raise ValueError(f"Chunk offset out of bounds: {first}..{last}")
        if not (last - first <= max_chunk_size <= MAX_CHUNK_SIZE):
            raise ValueError(f"Chunk exceeds max size: {last - first}")
        chunks.append(TextChunk(normalized_path, first, last, chunk_text))
    return chunks`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Checking chunk_text.strip() only as a skip condition keeps every character index exact against the raw file on disk, and ValueError guarantees enforcement even under python -O."
            },
            {
              label: "WHAT BREAKS",
              text: "Stripping raw_text or chunk_text shifts every offset left by leading whitespace, breaking raw_text[first:last] == chunk.text and lowering Span IoU in evaluation."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Paired with newline=\"\" in read_file_raw(), \\r\\n stays two characters inside raw_text, so chunk offsets match raw UTF-8 files identically across both OSes."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Never call .strip() before slicing offsets. Validate 0 <= first < last <= len(raw_text) and last - first <= 2000 with ValueError so checks survive python -O."
      },
      {
        id: "m2-l2",
        title: "Line-Start Offset Table vs. str.splitlines() Drift",
        subtitle: "Matching ast.parse() line numbering with re.finditer(r'\\r\\n|\\r|\\n')",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "ast.parse() كيعطينا غير رقم السطر (lineno)، ماشي رقم الحرف. باش نحولو رقم السطر لإزاحة حرفية خاصنا جدول starts. إلا استعملنا splitlines()، كتعتابر حروف بحال \\x0c و \\u2028 سطور جداد واخا Python parser ما كيعتابرهمش سطور، وكيتخلط الترقيم كامل!",
          analogy:
            "بحال إلى نتا وشي واحد كتحسبو الطوابق ديال عمارة، ولكن نتا كتحسب السطح طابق زيادة: فوق منه غادي تغلط فـ كل شقة."
        },
        firstPrinciples: [
          {
            heading: "Mapping 1-based AST lines to 0-based raw indices",
            paragraphs: [
              "Python's AST attaches 1-based lineno and end_lineno attributes to each node. To slice raw_text directly, get_line_starts() builds a list where starts[line - 1] is the starting character index of that line.",
              "Appending len(text) as the final sentinel lets any line range [first_line, end_line] slice cleanly as raw_text[starts[first_line - 1] : starts[end_line]]."
            ],
            diagram: `text = "a = 1\\nb = 2\\n"
starts = [0, 6, 12]
line 1 (a = 1\\n): starts[0]:starts[1] -> text[0:6]
line 2 (b = 2\\n): starts[1]:starts[2] -> text[6:12]`
          },
          {
            heading: "Why str.splitlines() diverges from ast.parse()",
            paragraphs: [
              "str.splitlines() splits on 10 single Unicode line-boundary characters plus the 2-character \\r\\n sequence (11 entries in the Python docs table), including form feed (\\x0c), vertical tab (\\v), U+2028 (Line Separator), and U+2029 (Paragraph Separator).",
              "Python's parser only increments lineno on \\r\\n, \\r, and \\n. Matching that exact regex keeps AST slices aligned even when string literals contain \\x0c or \\u2028."
            ]
          }
        ],
        docPane: {
          apiTitle: "re.finditer(r'\\r\\n|\\r|\\n', text) vs str.splitlines()",
          signature: "re.finditer(pattern, string) -> Iterator[re.Match[str]]",
          params: [
            { name: "r'\\r\\n|\\r|\\n'", desc: "Matches CRLF as a single break first (alternation is left-to-right), then bare CR or LF." },
            { name: "m.end()", desc: "Index immediately after the line terminator, i.e. the exact start of the next line." },
            { name: "if starts[-1] != len(text)", desc: "Adds final sentinel when the file does not end with a newline." }
          ],
          verifiedSnippet: {
            code: `import ast
import re

src = "s = 'a\\x0cb\\u2028c'\\nx = 1\\n"
tree = ast.parse(src)
fixed = [0] + [m.end() for m in re.finditer(r"\\r\\n|\\r|\\n", src)]
buggy_lines = src.splitlines(keepends=True)
x_lineno = tree.body[1].lineno
print("AST lineno of x:", x_lineno)
print("fixed line count:", len(fixed) - 1)
print("splitlines count:", len(buggy_lines))
print("fixed slice:", repr(src[fixed[x_lineno - 1]:fixed[x_lineno]]))`,
            output: `AST lineno of x: 2
fixed line count: 2
splitlines count: 4
fixed slice: 'x = 1\\n'`
          },
          officialDocs: [
            {
              label: "Python Docs — re.finditer",
              url: "https://docs.python.org/3/library/re.html#re.finditer"
            },
            {
              label: "Python Docs — str.splitlines",
              url: "https://docs.python.org/3/library/stdtypes.html#str.splitlines"
            },
            {
              label: "Python Docs — ast.AST.lineno",
              url: "https://docs.python.org/3/library/ast.html#ast.AST.lineno"
            }
          ]
        },
        codePane: {
          filePath: "src/chunker.py",
          lines: "L37-L46",
          code: `# WHY: Maps 1-based AST \`lineno\` values to 0-based raw character offsets.
# Uses \`\\r\\n|\\r|\\n\` rather than \`splitlines(keepends=True)\` so \`\\f\`, \`\\v\`,
# \`\\u2028\`, and \`\\u2029\` do NOT increment line numbers (matching \`ast.parse\`).
def get_line_starts(text: str) -> list[int]:
    """Return starting character offset of each line plus trailing length."""
    starts = [0] + [m.end() for m in re.finditer(r"\\r\\n|\\r|\\n", text)]
    if starts[-1] != len(text):
        starts.append(len(text))
    return starts`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Putting \\r\\n before \\r and \\n guarantees a Windows CRLF pair advances the table by one line, matching ast.parse() character for character."
            },
            {
              label: "WHAT BREAKS",
              text: "Using splitlines(keepends=True) injects phantom line breaks on \\x0c, \\v, \\u2028, and \\u2029, causing every later AST chunk in that file to slice the wrong lines."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Regex alternation handles CRLF (\\r\\n), classic Mac CR (\\r), and Linux LF (\\n) uniformly inside a single linear pass."
            }
          ]
        },
        playgroundId: "pg-chunker",
        defenseTip:
          "str.splitlines() splits on \\x0c, \\v, \\u2028, and \\u2029, while ast.parse() does not. Using re.finditer(r'\\r\\n|\\r|\\n', text) keeps AST line offsets exact."
      },
      {
        id: "m2-l3",
        title: "Sliding Window, Newline Snapping & Termination Proof",
        subtitle: "eff_overlap clamping, second-half rfind('\\n'), and strict forward progress",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "إلا كان شي نص طويل بزاف ومافيهش فواصل، كنستعملو نافذة منزلقة (sliding window) كتقطع كل max_chars حرف وكتخلي شوية ديال التداخل (overlap) باش المعنى ما يتقطعش. وباش ما نطيحوش فـ حلقة لا نهائية إلى عطانا شي واحد overlap كبير، كنحبسو التداخل فـ 10% وكنضمنو start ديما كيزيد على الأقل بـ 1.",
          analogy:
            "بحال ملي كتصوّر بانوراما بـ تيليفون: كل تصويرة كتعاود طرف صغير من لي قبلها، ولكن ضروري تحرك يدك لقدام شوية فـ كل خطوة."
        },
        firstPrinciples: [
          {
            heading: "Two guarantees of split_sliding_window()",
            paragraphs: [
              "First, overlap is clamped to eff_overlap = min(overlap, max_chars // 10) if max_chars >= 10 else 0. Even a caller passing overlap=500 with max_chars=20 gets at most 2 characters of overlap instead of a chunk explosion.",
              "Second, every loop iteration advances via start = max(start + 1, end - eff_overlap). Because start strictly increases by at least 1 and length is finite, termination is guaranteed mathematically."
            ]
          },
          {
            heading: "Why snap only in the second half",
            paragraphs: [
              "When end < length, text.rfind('\\n', half, end) searches only between half = start + (end - start) // 2 and end. This prefers breaking at a clean line boundary without producing tiny stub chunks when a newline happens to appear right after start."
            ]
          }
        ],
        docPane: {
          apiTitle: "str.rfind(sub, start, end) & max(a, b)",
          signature: "split_sliding_window(text, base_offset, max_chars=2000, overlap=200) -> list[tuple[int, int]]",
          params: [
            { name: "eff_overlap", desc: "min(overlap, max_chars // 10) when max_chars >= 10, else 0." },
            { name: "half", desc: "start + (end - start) // 2; bounds rfind('\\n', half, end) to the second half." },
            { name: "start = max(start + 1, end - eff_overlap)", desc: "Guarantees strict forward progress on any non-empty input." }
          ],
          verifiedSnippet: {
            code: `def slide(text, max_chars, overlap):
    eff = min(overlap, max_chars // 10) if max_chars >= 10 else 0
    spans, start, n = [], 0, len(text)
    while start < n:
        end = min(start + max_chars, n)
        if end < n:
            nl = text.rfind("\\n", start + (end - start) // 2, end)
            if nl != -1:
                end = nl + 1
        spans.append((start, end))
        if end >= n:
            break
        start = max(start + 1, end - eff)
    return eff, spans

eff1, s1 = slide("a" * 30, 12, 50)
eff2, s2 = slide("line1\\nline2\\nline3\\nline4", 12, 50)
print("eff_overlap:", eff1, "single_line:", s1)
print("eff_overlap:", eff2, "multi_line:", s2)`,
            output: `eff_overlap: 1 single_line: [(0, 12), (11, 23), (22, 30)]
eff_overlap: 1 multi_line: [(0, 12), (11, 23)]`
          },
          officialDocs: [
            {
              label: "Python Docs — str.rfind",
              url: "https://docs.python.org/3/library/stdtypes.html#str.rfind"
            },
            {
              label: "Python Docs — max()",
              url: "https://docs.python.org/3/library/functions.html#max"
            }
          ]
        },
        codePane: {
          filePath: "src/chunker.py",
          lines: "L49-L76",
          code: `# WHY: Safe fallback splitter for oversized docs, giant Python classes, or
# files with SyntaxError; snaps to \`\\n\` and cannot infinite-loop.
def split_sliding_window(
    text: str,
    base_offset: int,
    max_chars: int = MAX_CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[tuple[int, int]]:
    """Split text into overlapping windows snapped to newlines."""
    spans: list[tuple[int, int]] = []
    # WHY: Clamp overlap to <= 10% of max_chars (0 when max_chars < 10) to
    # prevent chunk-count explosion on small windows while keeping progress.
    eff_overlap = min(overlap, max_chars // 10) if max_chars >= 10 else 0
    start = 0
    length = len(text)
    while start < length:
        end = min(start + max_chars, length)
        if end < length:
            # WHY: Only snap inside the second half of the window so we avoid
            # creating tiny stub chunks when a newline appears near \`start\`.
            half = start + (end - start) // 2
            nl = text.rfind("\\n", half, end)
            if nl != -1:
                end = nl + 1
        spans.append((base_offset + start, base_offset + end))
        if end >= length:
            break
        # WHY: max(start + 1, ...) mathematically proves strict forward
        # progress even in pathological single-line inputs.
        start = max(start + 1, end - eff_overlap)
    return spans`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Clamping eff_overlap to <= 10% of max_chars prevents chunk explosion on small test windows, and max(start + 1, end - eff_overlap) makes infinite loops impossible."
            },
            {
              label: "WHAT BREAKS",
              text: "Without the clamp, passing overlap >= max_chars causes start = end - overlap <= start, hanging forever or emitting thousands of near-identical chunks."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Snapping at nl + 1 works with both LF (\\n) and CRLF (\\r\\n) because \\n is always the final byte of CRLF, so a pair is never split down the middle."
            }
          ]
        },
        playgroundId: "pg-chunker",
        defenseTip:
          "eff_overlap is clamped to max_chars // 10 (0 below 10), and start = max(start + 1, end - eff_overlap) strictly advances start by at least 1 every iteration."
      },
      {
        id: "m2-l4",
        title: "Markdown Blank-Line Splitting & Greedy Paragraph Merging",
        subtitle: "CRLF-safe BLANK_LINE_RE and keeping prose paragraphs intact up to max_chars",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "ملفات Markdown و .txt فيها فقرات مفصولة بسطر خاوي. بلا ما نقطعو كل فقرة بوحدها ونديرو chunks صغار بزاف، كنجمعو الفقرات المتتالية حدّ ما كيدخلو فـ max_chars. وغير إلى كانت شي فقرة وحدة أكبر من max_chars عاد كنعيّطو لـ split_sliding_window.",
          analogy:
            "بحال ملي كتستّف كتوبة فصندوق صغير: كتجمع أكبر عدد ديال الكتوبة الصغار فصندوق واحد، وحتى إلى كان كتاب كبير ما كيدخلش عاد كتصاوب ليه تقطيعة خاصة."
        },
        firstPrinciples: [
          {
            heading: "Matching blank lines under both LF and CRLF",
            paragraphs: [
              "Because read_file_raw() preserves \\r\\n, a naive split on '\\n\\n' fails on Windows Markdown files. BLANK_LINE_RE = re.compile(r'\\r?\\n\\s*\\r?\\n') matches LF (\\n\\n), CRLF (\\r\\n\\r\\n), and blank lines containing spaces or tabs.",
              "Scanning with finditer() records exact (cursor, match.start()) character offsets into raw_text rather than creating stripped substring copies with re.split()."
            ]
          },
          {
            heading: "Greedy merging keeps cross-paragraph context",
            paragraphs: [
              "Each paragraph span (p_start, p_end) is appended to the current window as long as p_end - cur_start <= max_chars. Merging automatically preserves the original blank line separator inside raw_text[cur_start:cur_end].",
              "If a single paragraph exceeds max_chars, the current buffer flushes first and that oversized block delegates to split_sliding_window() with base_offset = p_start."
            ]
          }
        ],
        docPane: {
          apiTitle: "re.compile(r'\\r?\\n\\s*\\r?\\n') & finditer()",
          signature: "BLANK_LINE_RE: Final[re.Pattern[str]] = re.compile(r\"\\r?\\n\\s*\\r?\\n\")",
          params: [
            { name: "\\r?\\n", desc: "Matches either LF or CRLF line ending." },
            { name: "\\s*", desc: "Allows spaces, tabs, or extra blank lines between paragraphs." },
            { name: "p_end - cur_start <= max_chars", desc: "Includes the original blank-line gap in the total character budget." }
          ],
          verifiedSnippet: {
            code: `import re

BLANK_LINE_RE = re.compile(r"\\r?\\n\\s*\\r?\\n")
doc = "# Title\\r\\n\\r\\nFirst paragraph here.\\r\\n\\r\\nSecond paragraph.\\n\\nThird block."
spans, cursor = [], 0
for m in BLANK_LINE_RE.finditer(doc):
    if m.start() > cursor:
        spans.append((cursor, m.start()))
    cursor = m.end()
if cursor < len(doc):
    spans.append((cursor, len(doc)))

merged, cs, ce = [], None, 0
for ps, pe in spans:
    if cs is None:
        cs, ce = ps, pe
    elif pe - cs <= 50:
        ce = pe
    else:
        merged.append((cs, ce))
        cs, ce = ps, pe
if cs is not None:
    merged.append((cs, ce))
print("paragraphs:", len(spans), "merged:", merged)
print("chunk 0:", repr(doc[merged[0][0]:merged[0][1]]))`,
            output: `paragraphs: 4 merged: [(0, 32), (36, 67)]
chunk 0: '# Title\\r\\n\\r\\nFirst paragraph here.'`
          },
          officialDocs: [
            {
              label: "Python Docs — re.Pattern.finditer",
              url: "https://docs.python.org/3/library/re.html#re.Pattern.finditer"
            },
            {
              label: "Python Docs — Regex HOWTO",
              url: "https://docs.python.org/3/howto/regex.html"
            }
          ]
        },
        codePane: {
          filePath: "src/chunker.py",
          lines: "L22-L24, L79-L119",
          code: `BLANK_LINE_RE: Final[re.Pattern[str]] = re.compile(r"\\r?\\n\\s*\\r?\\n")


def chunk_doc_file(
    raw_text: str,
    max_chars: int = MAX_CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[tuple[int, int]]:
    """Chunk Markdown/text files on blank-line paragraph boundaries."""
    raw_spans: list[tuple[int, int]] = []
    cursor = 0
    for match in BLANK_LINE_RE.finditer(raw_text):
        if match.start() > cursor:
            raw_spans.append((cursor, match.start()))
        cursor = match.end()
    if cursor < len(raw_text):
        raw_spans.append((cursor, len(raw_text)))

    merged: list[tuple[int, int]] = []
    cur_start: int | None = None
    cur_end = 0
    for p_start, p_end in raw_spans:
        if p_end - p_start > max_chars:
            if cur_start is not None:
                merged.append((cur_start, cur_end))
                cur_start = None
            merged.extend(
                split_sliding_window(
                    raw_text[p_start:p_end], p_start, max_chars, overlap
                )
            )
            continue
        if cur_start is None:
            cur_start, cur_end = p_start, p_end
        elif p_end - cur_start <= max_chars:
            cur_end = p_end
        else:
            merged.append((cur_start, cur_end))
            cur_start, cur_end = p_start, p_end
    if cur_start is not None:
        merged.append((cur_start, cur_end))
    return merged`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Greedy merging avoids fragmenting short Markdown headings away from their body text while guaranteeing every merged span fits within max_chars."
            },
            {
              label: "WHAT BREAKS",
              text: "Splitting with '\\n\\n' fails on CRLF files, producing one giant paragraph that gets blindly sliced mid-sentence by the sliding window."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "r'\\r?\\n\\s*\\r?\\n' matches Windows \\r\\n\\r\\n, Linux \\n\\n, and mixed-ending files identically without mutating a single byte."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "BLANK_LINE_RE.finditer() tracks raw offsets across both LF and CRLF blank lines, greedily merges paragraphs up to max_chars, and falls back to sliding windows only for oversized blocks."
      },
      {
        id: "m2-l5",
        title: "Python AST Chunking, Decorators & Inter-Node Comments",
        subtitle: "Keeping functions/classes whole via ast.parse() with safe syntax fallbacks",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "ملفات .py ماشي بحال المقالات: إلا قطّعتي دالة فالنص كضيع السياق ديالها. ast.parse() كيقرأ الكود كـ شجرة ديال العُقد (functions و classes) وكيعطينا البداية والنهاية ديال كل وحدة، وكنبداو من أول decorator وكنلصقو التعليقات لي قبلها باش ما نضيعو والو.",
          analogy:
            "بحال ميكانيكي كيحيد الموتور كامل قطعة وحدة عوض ما يقطعو بالمنشار: كل دالة كتبقى كاملة مع العنوان والـ decorators ديالها."
        },
        firstPrinciples: [
          {
            heading: "From source text to AST nodes",
            paragraphs: [
              "Python compiles code in stages: lexer (characters -> tokens), parser (tokens -> Abstract Syntax Tree), then bytecode. ast.parse(raw_text) stops right at the tree and returns an ast.Module whose .body holds every top-level statement.",
              "Inspecting (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef) lets chunk_python_file() emit complete definitions instead of slicing across indentation levels."
            ],
            diagram: `raw_text --> [Lexer] --> tokens --> [Parser] --> ast.Module.body
                                                   |-- ast.Import
                                                   |-- ast.ClassDef (decorators + body)
                                                   '-- ast.FunctionDef (lineno..end_lineno)`
          },
          {
            heading: "Decorators, gap comments, and defensive fallbacks",
            paragraphs: [
              "For decorated definitions, node.lineno points at the def/class line, omitting @dataclass or @staticmethod above it. Starting from node.decorator_list[0].lineno captures the full signature.",
              "AST nodes discard comments between statements. Tracking prev_end (gap_start) attaches preceding header/section comments (~2.29% of the corpus) to the next chunk when it fits. Any SyntaxError, ValueError (NUL byte in 3.10/3.11), or RecursionError falls back cleanly to split_sliding_window()."
            ]
          }
        ],
        docPane: {
          apiTitle: "ast.parse() & FunctionDef / AsyncFunctionDef / ClassDef",
          signature: "ast.parse(source, filename='<unknown>', mode='exec') -> ast.Module",
          params: [
            { name: "node.decorator_list[0].lineno", desc: "First line of the outermost decorator above def/class." },
            { name: "node.end_lineno", desc: "Inclusive 1-based last line of the statement; maps cleanly to starts[end_line]." },
            { name: "(SyntaxError, ValueError, RecursionError)", desc: "Caught exceptions triggering clean sliding-window fallback." }
          ],
          verifiedSnippet: {
            code: `import ast

src = "# Helper comment\\n@staticmethod\\ndef add(a: int, b: int) -> int:\\n    return a + b\\n"
tree = ast.parse(src)
fn = tree.body[0]
print("node type:", type(fn).__name__)
print("def lineno:", fn.lineno, "decorator lineno:", fn.decorator_list[0].lineno)
print("end_lineno:", fn.end_lineno)

try:
    ast.parse("def broken(:")
except (SyntaxError, ValueError, RecursionError) as exc:
    print("fallback caught:", type(exc).__name__)`,
            output: `node type: FunctionDef
def lineno: 3 decorator lineno: 2
end_lineno: 4
fallback caught: SyntaxError`
          },
          officialDocs: [
            {
              label: "Python Docs — ast.parse",
              url: "https://docs.python.org/3/library/ast.html#ast.parse"
            },
            {
              label: "Python Docs — ast.FunctionDef",
              url: "https://docs.python.org/3/library/ast.html#ast.FunctionDef"
            },
            {
              label: "Python Docs — SyntaxError",
              url: "https://docs.python.org/3/library/exceptions.html#SyntaxError"
            }
          ]
        },
        codePane: {
          filePath: "src/chunker.py",
          lines: "L122-L176",
          code: `def chunk_python_file(
    raw_text: str,
    max_chars: int = MAX_CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[tuple[int, int]]:
    """Chunk Python files by top-level AST nodes with sliding fallback."""
    try:
        tree = ast.parse(raw_text)
    except (SyntaxError, ValueError, RecursionError):
        # WHY: Real repos can contain broken syntax, NUL bytes (3.10/3.11),
        # or deeply nested ASTs; fall back cleanly instead of crashing.
        return split_sliding_window(raw_text, 0, max_chars, overlap)
    if not tree.body:
        return split_sliding_window(raw_text, 0, max_chars, overlap)

    starts = get_line_starts(raw_text)
    spans: list[tuple[int, int]] = []
    grp_start: int | None = None
    grp_end = 0
    prev_end = 0
    def_types = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)

    def _emit_span(s: int, e: int) -> None:
        if e - s <= max_chars:
            spans.append((s, e))
        else:
            spans.extend(
                split_sliding_window(raw_text[s:e], s, max_chars, overlap)
            )

    for node in tree.body:
        # WHY: Include decorators (e.g. \`@dataclass\`, \`@pytest.fixture\`) so
        # retrieval sees the full definition signature.
        first_line = (
            node.decorator_list[0].lineno
            if isinstance(node, def_types) and node.decorator_list
            else node.lineno
        )
        end_line = node.end_lineno if node.end_lineno is not None else first_line  # noqa: E501
        n_start, n_end = starts[first_line - 1], starts[end_line]
        gap_start = prev_end

        if isinstance(node, def_types) or n_end - n_start > max_chars:
            if grp_start is not None:
                spans.append((grp_start, grp_end))
                grp_start = None
            # WHY: Attach preceding comments/headers to this node when it fits
            # so module/section comments are never dropped (~2.29% of corpus).
            if gap_start < n_start and n_end - gap_start <= max_chars:
                _emit_span(gap_start, n_end)
            else:
                if gap_start < n_start:
                    _emit_span(gap_start, n_start)
                _emit_span(n_start, n_end)`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Using decorator_list[0].lineno preserves @dataclass and @staticmethod headers, and attaching gap_start (prev_end) keeps module comments (~2.29% of the corpus) searchable."
            },
            {
              label: "WHAT BREAKS",
              text: "Skipping gap_start silently drops standalone comment blocks, and ignoring SyntaxError/ValueError/RecursionError aborts indexing on a single broken fixture file."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "ast.parse() reads normalized line endings internally, while get_line_starts() maps those line numbers directly onto raw CRLF or LF text."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "chunk_python_file() uses AST top-level defs starting at decorator_list[0].lineno, preserves inter-node comments via prev_end, and falls back to sliding windows on SyntaxError, ValueError, or RecursionError."
      }
    ]
  });
})();
