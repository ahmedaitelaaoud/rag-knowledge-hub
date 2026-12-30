(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m6",
    number: 6,
    title: "Lazy Qwen3 Generator, Fire CLI & Makefile",
    sourceFile: "src/generator.py, src/cli.py & Makefile",
    status: "complete",
    summary:
      "Re-read retrieved spans fresh from disk, run Qwen/Qwen3-0.6B with greedy decoding and lazy ML imports, expose 6 Fire commands returning None, and keep Makefile targets cross-OS.",
    playgroundId: null,
    lessons: [
      {
        id: "m6-l1",
        title: "LLM Tokens, Qwen3 Chat Templates & Greedy Decoding",
        subtitle: "enable_thinking=False, torch.no_grad(), do_sample=False, and output slicing",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "الموديل Qwen3-0.6B كيعاود يولد token واحد مورا واحد. باش يجاوبنا دغيا وبلا ما يضيع الـ 256 token ديالو فـ التفكير الطويل (<think>)، كنعطيوه enable_thinking=False فـ chat template. ومن بعد كنطفيو العشوائية بـ do_sample=False باش نفس السؤال يعطينا ديما نفس الجواب فـ الدفاع.",
          analogy:
            "بحال إلى قلتي لشي تلميذ مجتهد: 'جاوب ديريكت بلا ما تكتب المسودة ديالك فـ الورقة، واستعمل غير المراجع لي عطيتك'."
        },
        firstPrinciples: [
          {
            heading: "How causal decoding and chat templates work",
            paragraphs: [
              "A causal language model takes token IDs [t_0, ..., t_n] and outputs a probability vector over the vocabulary for the next token t_{n+1}. Appending that token and repeating builds the reply.",
              "Instruction-tuned models expect structured role markers (system, user, assistant). tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False) formats those exact Qwen3 markers and disables long <think> reasoning blocks."
            ],
            table: {
              headers: ["Option", "Value", "Effect"],
              rows: [
                ["enable_thinking", "False", "Skips Qwen3 <think> scratchpad under max_new_tokens=256"],
                ["torch.no_grad()", "context", "Explicit defensive guard (HF generate() already uses @torch.no_grad())"],
                ["do_sample", "False", "Greedy argmax: deterministic output across runs"]
              ]
            }
          },
          {
            heading: "Slicing off the prompt tokens",
            paragraphs: [
              "model.generate() returns the full sequence: original prompt tokens followed by newly generated tokens. Slicing output_ids[0][input_len:] ensures decode() returns strictly the model's answer, not a repeat of the system prompt and retrieved context."
            ]
          }
        ],
        docPane: {
          apiTitle: "apply_chat_template() & model.generate(do_sample=False)",
          signature: "apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)",
          params: [
            { name: "messages", desc: "List of {role, content} dicts grounding the LLM in SYSTEM_PROMPT + context." },
            { name: "do_sample=False", desc: "Selects argmax token at every step (greedy decoding, reproducible for defense)." },
            { name: "output_ids[0][input_len:]", desc: "Strips the prompt prefix before decoding new tokens back to text." }
          ],
          verifiedSnippet: {
            code: `messages = [
    {"role": "system", "content": "Answer using ONLY the context."},
    {"role": "user", "content": "Context: a.py\\n\\nQuestion: What is BM25?"},
]
input_ids = [101, 202, 303]
input_len = len(input_ids)
# Simulated generate() output = prompt + new tokens
output_ids = [input_ids + [404, 505, 606]]
logits_step = [0.2, 4.1, 1.3]  # greedy picks argmax index
greedy_id = logits_step.index(max(logits_step))
print("roles:", [m["role"] for m in messages])
print("new_tokens:", output_ids[0][input_len:])
print("greedy_id:", greedy_id)`,
            output: `roles: ['system', 'user']
new_tokens: [404, 505, 606]
greedy_id: 1`
          },
          officialDocs: [
            {
              label: "Hugging Face — Qwen/Qwen3-0.6B",
              url: "https://huggingface.co/Qwen/Qwen3-0.6B"
            },
            {
              label: "Transformers — Chat Templates",
              url: "https://huggingface.co/docs/transformers/main/en/chat_templating"
            },
            {
              label: "Transformers — Greedy Search",
              url: "https://huggingface.co/docs/transformers/main/en/generation_strategies#greedy-search"
            }
          ]
        },
        codePane: {
          filePath: "src/generator.py",
          lines: "L28-L33, L111-L150",
          code: `SYSTEM_PROMPT: Final[str] = (
    "You are a precise technical assistant. Answer the user's question using "
    "ONLY the provided context snippets. Cite the relevant file paths when "
    "helpful. If the context does not contain the answer, say you do not have "
    "enough information."
)

    # WHY: \`enable_thinking=False\` disables Qwen3's long \`<think>\` scratchpad
    # so answers stay concise, direct, and fast under max_new_tokens=256.
    def generate(
        self,
        question: str,
        sources: list[MinimalSource],
        max_new_tokens: int = MAX_NEW_TOKENS,
        base_dir: Path | None = None,
    ) -> str:
        """Generate a grounded answer for question from retrieved sources."""
        context = build_context(sources, base_dir=base_dir)
        if not context:
            return "I do not have enough information in the provided context."

        user_prompt = f"Context:\\n{context}\\n\\nQuestion: {question}"
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]
        prompt: str = self.tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
            enable_thinking=False,
        )
        inputs = self.tokenizer(prompt, return_tensors="pt").to(self.device)
        input_len = int(inputs["input_ids"].shape[1])
        # WHY: \`no_grad()\` disables autograd buffers to cut RAM usage, and
        # \`do_sample=False\` ensures reproducible greedy answers for defense.
        with self._torch.no_grad():
            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=False,
            )
        new_tokens = output_ids[0][input_len:]
        answer: str = self.tokenizer.decode(
            new_tokens, skip_special_tokens=True
        )
        return answer.strip()`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Disabling thinking mode prevents Qwen3-0.6B from exhausting the 256-token cap inside <think> tags, while do_sample=False yields repeatable answers during live peer defense."
            },
            {
              label: "WHAT BREAKS",
              text: "Forgetting output_ids[0][input_len:] returns the entire prompt alongside the answer. Note: Hugging Face transformers' generate() is already wrapped in @torch.no_grad(), so the outer with torch.no_grad(): block is harmless defensive style rather than required to prevent gradient memory waste."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Greedy decoding runs cleanly on both CPU and GPU across OSes, though exact floating-point tie breaks can vary subtly between float16 and bfloat16."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "enable_thinking=False prevents Qwen3-0.6B from spending all 256 tokens in <think>, torch.no_grad() makes inference-only intent explicit (generate() already wraps it), and do_sample=False ensures deterministic greedy decoding."
      },
      {
        id: "m6-l2",
        title: "Context Budgeting, Lazy ML Imports & OOM Isolation",
        subtitle: "Fresh disk slicing <= 6000 chars, torch absent from sys.modules, and RuntimeError safety",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "مكتبة PyTorch ثقيلة وكتاخد ثواني غير باش دير import. داكشي علاش كنستوردو torch و transformers وسط AnswerGenerator.__init__() باش أوامر index و search يطيرو دغيا بلا ما يتشعلو حتى لـ GPU. وكنقراو غير أحسن 3 مقتطفات من الديسك نيشان بحد أقصى 6000 حرف، وكل سؤال محمي بـ try/except بوحدو.",
          analogy:
            "بحال إلى خليتي الطوموبيل مطفية فـ الكاراج حتى تقرر تسافر فعلاً، ماشي تشعلها غير باش تشوف الطريق فـ الخريطة."
        },
        firstPrinciples: [
          {
            heading: "Fresh disk slicing bounded at 6000 chars",
            paragraphs: [
              "Because chunks.json contains only offsets, read_snippet() calls read_file_raw() directly from disk (falling back to base_dir / source.file_path when needed) and warns on sys.stderr if a file vanished.",
              "build_context() formats at most TOP_K_CONTEXT_SNIPPETS = 3 slices and truncates cleanly at MAX_CONTEXT_CHARS = 6000 so Qwen3-0.6B stays fast on CPU and avoids diluted attention."
            ]
          },
          {
            heading: "Lazy imports, .to(device), and per-item OOM isolation",
            paragraphs: [
              "Placing import torch and from transformers import ... inside AnswerGenerator.__init__() guarantees 'torch' is never loaded into sys.modules during index, search, search_dataset, or evaluate.",
              "Calling .to(self.device) skips device_map='auto', removing any dependency on accelerate. In answer_dataset(), wrapping each generator.generate() in try/except RuntimeError isolates CUDA OOM errors so one hard prompt never wipes out the rest of the batch."
            ]
          }
        ],
        docPane: {
          apiTitle: "sys.modules, Lazy Imports & .to(device)",
          signature: "def __init__(self, model_name: str = DEFAULT_LLM_MODEL) -> None:",
          params: [
            { name: "sys.modules", desc: "Cache dict of imported modules; 'torch' stays absent until AnswerGenerator() runs." },
            { name: ".to(self.device)", desc: "Moves Qwen3 directly to cuda or cpu without requiring accelerate." },
            { name: "float16 vs bfloat16", desc: "float16 on Windows CUDA; bfloat16 preferred on 1337 Ampere+ Linux GPUs." }
          ],
          verifiedSnippet: {
            code: `import sys
import tempfile
from pathlib import Path
from src.generator import build_context
from src.models import MinimalSource
from src.retriever import BM25Retriever

print("torch loaded?", "torch" in sys.modules)
with tempfile.TemporaryDirectory() as tmp:
    fp = Path(tmp) / "note.md"
    fp.write_text("PagedAttention splits KV cache into blocks. " * 3, encoding="utf-8")
    src = MinimalSource(file_path="note.md", first_character_index=0, last_character_index=120)
    ctx = build_context([src], max_snippets=3, max_chars=60, base_dir=Path(tmp))
    print("ctx len:", len(ctx))`,
            output: `torch loaded? False
ctx len: 60`
          },
          officialDocs: [
            {
              label: "Python Docs — sys.modules",
              url: "https://docs.python.org/3/library/sys.html#sys.modules"
            },
            {
              label: "PyTorch Docs — torch.no_grad",
              url: "https://pytorch.org/docs/stable/generated/torch.no_grad.html"
            },
            {
              label: "Transformers — AutoModelForCausalLM",
              url: "https://huggingface.co/docs/transformers/main/en/model_doc/auto#transformers.AutoModelForCausalLM"
            }
          ]
        },
        codePane: {
          filePath: "src/generator.py & src/cli.py",
          lines: "L85-L109, L224-L246",
          code: `# src/generator.py
class AnswerGenerator:
    """Greedy-decoding Qwen generator with strictly lazy ML imports."""

    # WHY: Defer heavy imports until an \`answer\` command actually needs the
    # LLM, and avoid \`device_map="auto"\` so we never need \`accelerate\`.
    def __init__(self, model_name: str = DEFAULT_LLM_MODEL) -> None:
        """Lazy-import torch/transformers and load the causal LM."""
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        self._torch: Any = torch
        self.model_name = model_name
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.float16 if self.device == "cuda" else torch.float32
        # [LINUX 1337 CLUSTER VERSION]: On Ampere+ cluster GPUs, prefer
        # \`dtype = torch.bfloat16 if self.device == "cuda" else torch.float32\`.
        self.tokenizer: Any = AutoTokenizer.from_pretrained(model_name)
        self.model: Any = AutoModelForCausalLM.from_pretrained(
            model_name, dtype=dtype
        ).to(self.device)
        self.model.eval()

# src/cli.py
            # WHY: Isolate per-question RuntimeError (e.g. CUDA OOM) so one
            # hard prompt never discards the rest of the generated batch.
            try:
                text = generator.generate(
                    item.question, item.retrieved_sources, base_dir=root
                )
            except RuntimeError as exc:
                print(
                    f"Warning: failed on {item.question_id}: {exc}",
                    file=sys.stderr,
                )
                text = ""`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Keeping torch/transformers inside __init__ makes retrieval commands start instantly, and calling .to(self.device) avoids pulling in accelerate."
            },
            {
              label: "WHAT BREAKS",
              text: "Top-level torch imports slow down every CLI call and test run by seconds; uncaught RuntimeError inside answer_dataset() loses every earlier generated answer."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Use torch.float16 on typical Windows CUDA GPUs and torch.bfloat16 on 1337 Ampere+ Linux GPUs for wider dynamic range."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Lazy imports keep 'torch' out of sys.modules during index/search/evaluate; build_context caps fresh disk slices to 3 snippets / 6000 chars; answer_dataset isolates RuntimeError per item."
      },
      {
        id: "m6-l3",
        title: "Python Fire CLI Contract, Validation & Clean Errors",
        subtitle: "Returning None, sys.stderr _fail() -> NoReturn, and bool-vs-int guards",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "مكتبة Python Fire كتطبع تلقائيا أي قيمة كترجعها الدالة فـ stdout. داكشي علاش كاع الأوامر الـ 6 ديالنا كترجع None باش ما تخرّبش الـ JSON ديالنا. وزيد عليها فـ Python الـ bool هو subclass ديال int، يعني isinstance(True, int) كتعطي True! خاصنا نمنعو --k=True و --k=1.5 بـ فحص صريح.",
          analogy:
            "بحال موظف فـ الشباك: ملي كيدير خطأ كيقولك جملة واضحة بلا ما يرمي عليك دوسي ديال 100 ورقة (traceback)."
        },
        firstPrinciples: [
          {
            heading: "Why every RagCLI method returns None",
            paragraphs: [
              "src/__main__.py invokes fire.Fire(RagCLI), mapping subcommands directly to methods: index, search, search_dataset, answer, answer_dataset, and evaluate.",
              "Fire automatically prints any non-None return value to stdout. Returning None ensures only our explicit json.dumps(...) or Recall@k lines appear on stdout, while progress and errors go strictly to sys.stderr."
            ]
          },
          {
            heading: "The bool-is-an-int trap in Python Fire",
            paragraphs: [
              "Fire converts CLI flags dynamically: --k=abc becomes str, --k=1.5 becomes float, and --k=True becomes bool. Because bool inherits from int in Python, isinstance(True, int) evaluates to True.",
              "Checking isinstance(k, bool) or not isinstance(k, int) blocks every invalid flag cleanly via _fail(message) -> NoReturn, printing 'Error: ...' to sys.stderr and calling sys.exit(1) with zero raw tracebacks."
            ]
          }
        ],
        docPane: {
          apiTitle: "fire.Fire(RagCLI), typing.NoReturn & isinstance(x, bool)",
          signature: "def _fail(self, message: str) -> NoReturn:",
          params: [
            { name: "return None", desc: "Prevents Fire from pretty-printing extra text onto stdout." },
            { name: "typing.NoReturn", desc: "Informs mypy that _fail() never returns because it always calls sys.exit(1)." },
            { name: "isinstance(k, bool) or not isinstance(k, int)", desc: "Rejects True, False, 1.5, and 'abc' before running retrieval." }
          ],
          verifiedSnippet: {
            code: `print("isinstance(True, int):", isinstance(True, int))

def is_valid_int(val):
    return not isinstance(val, bool) and isinstance(val, int)

for sample in [5, 0, True, False, 1.5, "abc"]:
    print(f"{sample!r:>6} -> valid_int={is_valid_int(sample)}")`,
            output: `isinstance(True, int): True
     5 -> valid_int=True
     0 -> valid_int=True
  True -> valid_int=False
 False -> valid_int=False
   1.5 -> valid_int=False
 'abc' -> valid_int=False`
          },
          officialDocs: [
            {
              label: "Python Fire Guide",
              url: "https://github.com/google/python-fire/blob/master/docs/guide.md"
            },
            {
              label: "Python Docs — typing.NoReturn",
              url: "https://docs.python.org/3/library/typing.html#typing.NoReturn"
            },
            {
              label: "Python Docs — sys.stderr",
              url: "https://docs.python.org/3/library/sys.html#sys.stderr"
            }
          ]
        },
        codePane: {
          filePath: "src/__main__.py & src/cli.py",
          lines: "L1-L6, L43-L108",
          code: `# src/__main__.py
import fire
from src.cli import RagCLI

if __name__ == "__main__":
    fire.Fire(RagCLI)

# src/cli.py
class RagCLI:
    """CLI exposing the 6 mandatory RAG commands."""

    # WHY: Centralize clean stderr errors so users never see raw tracebacks.
    def _fail(self, message: str) -> NoReturn:
        print(f"Error: {message}", file=sys.stderr)
        sys.exit(1)

    def search(
        self,
        query: str,
        k: int = 5,
        processed_data_dir: str = str(PROCESSED_DATA_DIR),
    ) -> None:
        """Retrieve the top-k source spans for a single query."""
        if isinstance(k, bool) or not isinstance(k, int):
            self._fail("k must be an integer")
        if k < 0:
            self._fail("k must be >= 0")

        if k == 0 or not str(query).strip():
            print("[]")
            print("No results (empty query or k=0).", file=sys.stderr)
            return`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Returning None gives us full control over stdout JSON formatting, and _fail() turns every missing file, invalid flag, or malformed JSON into a clean 1-line stderr error."
            },
            {
              label: "WHAT BREAKS",
              text: "Without the bool check, `--k=True` silently runs as `k=1` because bool subclasses int in Python."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Exit code 1 and stderr messaging behave identically in PowerShell, cmd.exe, and bash."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Every Fire method returns None so Fire doesn't pollute stdout JSON, _fail() -> NoReturn emits clean stderr errors, and isinstance(k, bool) blocks --k=True."
      },
      {
        id: "m6-l4",
        title: "Cross-OS Makefile Engineering & uv run Workflows",
        subtitle: "Column-0 Linux comments, Python-native clean, and reproducible uv sync",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "فـ Windows، أمر make كيخدم cmd.exe (ولا sh.exe إلا كان فـ PATH) لي ما كيعرفش rm -rf ولا find، وكيحاول ينفّذ أي سطر كيبدا بـ Tab حتى إلى كان فيه # فالأول ويعطيك Error 2! الحل: نكتبو الأوامر بـ Python (shutil.rmtree) ونحطو تعليقات [LINUX 1337 CLUSTER VERSION] فـ العمود 0 بلا Tab.",
          analogy:
            "بحال ورقة تعليمات كيقراها مغربي وفرنسي: الأوامر المشتركة كتكتب بـ لغة مفهومة للطرفين (Python)، والملاحظة الخاصة بالكلوستر كتحطها فـ الهامش باش Windows ما يقراهاش كأمر."
        },
        firstPrinciples: [
          {
            heading: "Why tab-indented # comments break Windows Make",
            paragraphs: [
              "GNU Make treats any line starting with a TAB inside a recipe as a shell command passed to the OS shell. On Windows cmd.exe, `# comment` is not recognized as a comment and triggers `Error 2` (file not found).",
              "Placing `# [LINUX 1337 CLUSTER VERSION]: ...` at column 0 (no leading tab) tells Make itself to parse it as a Makefile comment, completely invisible to Windows cmd.exe while staying right next to the target."
            ],
            diagram: `WRONG (tab before #):  \\t# linux note   --> cmd.exe runs "#" --> Error 2!
RIGHT (column 0):      # [LINUX ...]   --> Make strips comment  --> OK!`
          },
          {
            heading: "Portable recipes with uv run and Python shutil",
            paragraphs: [
              "GNU Make on Windows runs recipes via sh.exe (if on PATH) or cmd.exe—never PowerShell—and both support &&. Splitting multi-step targets onto separate recipe lines simply gives clearer per-line error reporting.",
              "Using uv run python -c with pathlib.Path.rglob('__pycache__') and shutil.rmtree(..., ignore_errors=True) cleans artifacts identically on Windows and Linux without calling rm -rf."
            ]
          }
        ],
        docPane: {
          apiTitle: "GNU Make Recipe Syntax, shutil.rmtree & uv run",
          signature: "uv run python -c \"import pathlib, shutil; ...\"",
          params: [
            { name: "Column 0 #", desc: "Parsed by Make directly; safe on Windows cmd.exe and Linux /bin/sh." },
            { name: "uv sync --python 3.12", desc: "Pins Python 3.12 identically across local Windows and cluster environments." },
            { name: "shutil.rmtree(..., ignore_errors=True)", desc: "Cross-OS recursive directory deletion replacing rm -rf." }
          ],
          verifiedSnippet: {
            code: `import pathlib
import shutil
import tempfile

with tempfile.TemporaryDirectory() as tmp:
    cache = pathlib.Path(tmp) / "pkg" / "__pycache__"
    cache.mkdir(parents=True)
    (cache / "m.pyc").write_bytes(b"0")
    for p in pathlib.Path(tmp).rglob("__pycache__"):
        shutil.rmtree(p, ignore_errors=True)
    print("remaining __pycache__:", list(pathlib.Path(tmp).rglob("__pycache__")))

lines = ["\\tuv run pytest -v", "# [LINUX]: ok", "\\t# bad on win"]
print("tabbed_comments:", [ln for ln in lines if ln.startswith("\\t#")])`,
            output: `remaining __pycache__: []
tabbed_comments: ['\\t# bad on win']`
          },
          officialDocs: [
            {
              label: "GNU Make — Recipe Syntax",
              url: "https://www.gnu.org/software/make/manual/html_node/Recipe-Syntax.html"
            },
            {
              label: "uv Docs — Working on Projects",
              url: "https://docs.astral.sh/uv/guides/projects/"
            },
            {
              label: "Python Docs — shutil.rmtree",
              url: "https://docs.python.org/3/library/shutil.html#shutil.rmtree"
            }
          ]
        },
        codePane: {
          filePath: "Makefile",
          lines: "L1-L47",
          code: `install:
\tuv sync --python 3.12
# [LINUX 1337 CLUSTER VERSION]: uv sync

eval: search_dataset
\tuv run python -m src evaluate --student_search_results_path=data/output/search_results/dataset_docs_public.json --dataset_path=data/datasets/AnsweredQuestions/dataset_docs_public.json
# [LINUX 1337 CLUSTER VERSION]: ./moulinette evaluate --results data/output/search_results/dataset_docs_public.json --dataset data/datasets/AnsweredQuestions/dataset_docs_public.json

lint:
\tuv run flake8 src tests
\tuv run mypy src tests
# [LINUX 1337 CLUSTER VERSION]: uv run flake8 src tests && uv run mypy src tests

clean:
\tuv run python -c "import pathlib, shutil; targets=['data/processed','data/output','.pytest_cache','.mypy_cache']; [shutil.rmtree(t, ignore_errors=True) for t in targets]; [shutil.rmtree(p, ignore_errors=True) for p in pathlib.Path('.').rglob('__pycache__')]"
# [LINUX 1337 CLUSTER VERSION]: rm -rf data/processed data/output .pytest_cache .mypy_cache && find . -type d -name __pycache__ -exec rm -rf {} +`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Every active target runs cleanly via uv + Python on Windows 11, while column-0 comments document the exact 1337 Linux cluster commands right below each recipe."
            },
            {
              label: "WHAT BREAKS",
              text: "Indenting `# [LINUX ...]` with a tab causes Windows cmd.exe to attempt executing `#` as a command and abort with `Error 2`; raw `rm -rf` fails on Windows."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Windows uses separate recipe lines and Python `shutil.rmtree`; on the Linux cluster, `./moulinette` replaces `src evaluate` for official scoring."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "Place # [LINUX 1337 CLUSTER VERSION]: comments at column 0 so Windows Make never hands '#' to cmd.exe (Error 2), and use Python shutil.rmtree instead of rm -rf."
      }
    ]
  });
})();
