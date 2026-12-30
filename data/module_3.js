(function () {
  window.RAG_MODULES = window.RAG_MODULES || [];
  window.RAG_MODULES.push({
    id: "m3",
    number: 3,
    title: "Technical Tokenizer",
    sourceFile: "src/tokenizer.py",
    status: "complete",
    summary:
      "Regex-based normalization shared identically between offline indexing and online querying so code identifiers and natural-language prose match cleanly.",
    playgroundId: "pg-bm25",
    playgroundFocus: "tokenizer",
    lessons: [
      {
        id: "m3-l1",
        title: "Regex Character Classes & Compiled Patterns",
        subtitle: "How re.compile(r'[A-Za-z0-9_]+') scans code from left to right",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "الـ regex بحال كورسور كيمشي حرف بـ حرف من اليسار لليمين. ملي كنعطيوه [A-Za-z0-9_]+ كيجمع الحروف والأرقام و _ ملاصقين فـ كلمة وحدة، وكيوقف غير فاش كيلقى شي علامة بحال القوس أو النقطة. وكنستعملو re.compile() مرة وحدة باش يتعقل على النمط وما يعاودش يحللو فـ كل chunk.",
          analogy:
            "بحال شي ماركور كيدوز فوق جملة وكيلوّن غير الحروف والأرقام و _، وأي فاصلة ولا قوس كيحسبها فراغ."
        },
        firstPrinciples: [
          {
            heading: "Character classes and the greedy + quantifier",
            paragraphs: [
              "Inside square brackets, [A-Za-z0-9_] defines a set of allowed characters: uppercase ASCII letters, lowercase letters, digits, and underscore. The trailing + matches one or more consecutive allowed characters as greedily as possible.",
              "Every character outside the set—spaces, parentheses, colons, dots, operators—acts as a hard token boundary and is discarded."
            ],
            table: {
              headers: ["Regex piece", "Matches", "Role in tokenizer"],
              rows: [
                ["A-Za-z", "ASCII letters", "Words and identifiers"],
                ["0-9", "Digits", "Versions and sizes like 256 or HTTPServer2"],
                ["_", "Underscore", "Keeps snake_case intact as a whole token"],
                ["+", "1 or more", "Greedy run until punctuation or whitespace"]
              ]
            }
          },
          {
            heading: "Why keep underscore and compile once",
            paragraphs: [
              "Dropping underscore from TOKEN_RE would immediately destroy exact symbol names like get_kv_cache or max_num_seqs. Keeping it lets us emit the whole identifier first and split on '_' in the next step.",
              "CPython's re module is a backtracking engine that compiles patterns into SRE bytecode and caches them internally; calling re.compile() at module import stores a typing.Final pattern for clarity and a small lookup speedup."
            ]
          }
        ],
        docPane: {
          apiTitle: "re.compile(pattern) & Character Classes",
          signature: "TOKEN_RE: Final[re.Pattern[str]] = re.compile(r\"[A-Za-z0-9_]+\")",
          params: [
            { name: "r\"...\"", desc: "Raw string literal keeps backslashes untouched by Python string escaping." },
            { name: "TOKEN_RE.findall(text)", desc: "Returns a list of all non-overlapping matches from left to right." },
            { name: "Final[re.Pattern[str]]", desc: "Signals to mypy that the compiled pattern is constant." }
          ],
          verifiedSnippet: {
            code: `import re

line = "def get_kv_cache(max_num_seqs: int = 256):"
with_underscore = re.compile(r"[A-Za-z0-9_]+").findall(line)
no_underscore = re.compile(r"[A-Za-z0-9]+").findall(line)
print("with _:   ", with_underscore)
print("without _:", no_underscore)`,
            output: `with _:    ['def', 'get_kv_cache', 'max_num_seqs', 'int', '256']
without _: ['def', 'get', 'kv', 'cache', 'max', 'num', 'seqs', 'int', '256']`
          },
          officialDocs: [
            {
              label: "Python Docs — re.compile",
              url: "https://docs.python.org/3/library/re.html#re.compile"
            },
            {
              label: "Python Docs — Regex Syntax",
              url: "https://docs.python.org/3/library/re.html#regular-expression-syntax"
            }
          ]
        },
        codePane: {
          filePath: "src/tokenizer.py",
          lines: "L15-L21",
          code: `import re
from typing import Final


# WHY: Keeps underscores intact so snake_case identifiers can be matched as
# a whole token AND split into parts.
TOKEN_RE: Final[re.Pattern[str]] = re.compile(r"[A-Za-z0-9_]+")`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Preserving '_' inside TOKEN_RE keeps exact identifiers like max_num_seqs searchable alongside their sub-words."
            },
            {
              label: "WHAT BREAKS",
              text: "Using [A-Za-z0-9]+ loses exact snake_case matching, hurting precision when a query names a specific config flag or function."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "ASCII character ranges [A-Za-z0-9_] behave identically across Python versions and OS locales, avoiding subtle locale-dependent word boundaries."
            }
          ]
        },
        playgroundId: null,
        defenseTip:
          "TOKEN_RE keeps underscores so snake_case identifiers match both exactly as a whole token and as individual sub-words."
      },
      {
        id: "m3-l2",
        title: "The Code Vocabulary Gap: Whole + Split Tokenization",
        subtitle: "Acronym-safe CAMEL_RE, snake_case splitting, and the sub != whole TF guard",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "فـ الكود، المبرمجين كيكتبو سميات ملاصقين بحال PagedAttention و max_num_seqs و HTTPServer2، ولكن المستعمل كيسول بـ كلمات مفروقين بحال 'paged attention'. التوكنايزر كيرمي الكلمة كاملة + الطراف ديالها، ولكن كيزيد شرط sub != whole باش كلمة عادية بحال 'cache' ما تحسبش جوج مرات فـ BM25.",
          analogy:
            "بحال شي أستاذ كيكتب السمية الكاملة ديال الطالب والكنية ديالو بجوج فـ اللائحة باش يلقاه سواء عيط عليه كامل ولا غير بالكنية."
        },
        firstPrinciples: [
          {
            heading: "Dissecting CAMEL_RE piece by piece",
            paragraphs: [
              "Naive camelCase regexes shatter acronyms like HTTPServer2 into ['H', 'T', 'T', 'P', 'Server', '2']. CAMEL_RE uses three ordered alternatives plus a positive lookahead to keep acronyms intact."
            ],
            table: {
              headers: ["Branch", "Matches", "Example"],
              rows: [
                ["[A-Z]+(?=[A-Z][a-z]|\\d|\\b)", "Uppercase acronym before TitleCase, digit, or end", "HTTP in HTTPServer2"],
                ["[A-Z]?[a-z]+", "Optional capital + lowercase run", "Paged, Attention, Server"],
                ["\\d+", "Digit run", "2 in HTTPServer2"]
              ]
            }
          },
          {
            heading: "Why sub != whole matters for BM25 TF",
            paragraphs: [
              "For 'PagedAttention', whole is 'pagedattention' and sub-tokens are 'paged' and 'attention'. All three are distinct, so exact queries and prose queries both hit.",
              "For a plain word like 'cache', whole is 'cache' and CAMEL_RE yields 'cache'. Without the guard sub != whole, 'cache' would appear twice in the token list and artificially double its term frequency."
            ]
          }
        ],
        docPane: {
          apiTitle: "Positive Lookahead (?=...) & str.split('_')",
          signature: "CAMEL_RE = re.compile(r\"[A-Z]+(?=[A-Z][a-z]|\\d|\\b)|[A-Z]?[a-z]+|\\d+\")",
          params: [
            { name: "(?=...)", desc: "Asserts what follows without consuming characters, stopping HTTP before Server." },
            { name: "raw.split('_')", desc: "Splits snake_case first so mixed tokens like get_HTTPServer2 split cleanly." },
            { name: "sub != whole", desc: "Prevents double-counting plain single words inside BM25 TF." }
          ],
          verifiedSnippet: {
            code: `import re

TOKEN_RE = re.compile(r"[A-Za-z0-9_]+")
CAMEL_RE = re.compile(r"[A-Z]+(?=[A-Z][a-z]|\\d|\\b)|[A-Z]?[a-z]+|\\d+")

def demo_tokenize(text):
    out = []
    for raw in TOKEN_RE.findall(text):
        whole = raw.lower()
        if len(whole) > 1:
            out.append(whole)
        for piece in raw.split("_"):
            for part in CAMEL_RE.findall(piece):
                sub = part.lower()
                if len(sub) > 1 and sub != whole:
                    out.append(sub)
    return out

print(demo_tokenize("PagedAttention max_num_seqs HTTPServer2 cache"))`,
            output: `['pagedattention', 'paged', 'attention', 'max_num_seqs', 'max', 'num', 'seqs', 'httpserver2', 'http', 'server', 'cache']`
          },
          officialDocs: [
            {
              label: "Python Docs — re.Pattern.findall",
              url: "https://docs.python.org/3/library/re.html#re.Pattern.findall"
            },
            {
              label: "Python Docs — Lookahead Assertions",
              url: "https://docs.python.org/3/howto/regex.html#lookahead-assertions"
            }
          ]
        },
        codePane: {
          filePath: "src/tokenizer.py",
          lines: "L23-L27, L42-L57",
          code: `# WHY: Handles acronyms + words + digits cleanly (e.g. \`HTTPServer2\` ->
# \`HTTP\`, \`Server\`, \`2\`; \`PagedAttention\` -> \`Paged\`, \`Attention\`).
CAMEL_RE: Final[re.Pattern[str]] = re.compile(
    r"[A-Z]+(?=[A-Z][a-z]|\\d|\\b)|[A-Z]?[a-z]+|\\d+"
)


# WHY: Emitting whole + sub-tokens improves both exact symbol and prose recall;
# skipping \`sub == whole\` prevents double-counting plain words in BM25 TF.
def tokenize(text: str) -> list[str]:
    """Tokenize text into lowercase whole tokens plus snake/camel parts."""
    tokens: list[str] = []
    for raw in TOKEN_RE.findall(text):
        whole = raw.lower()
        if len(whole) > 1 and whole not in STOP_WORDS:
            tokens.append(whole)
        # WHY: Split snake_case first, then camelCase inside each piece.
        for piece in raw.split("_"):
            for part in CAMEL_RE.findall(piece):
                sub = part.lower()
                if len(sub) > 1 and sub not in STOP_WORDS and sub != whole:
                    tokens.append(sub)
    return tokens`,
          whyCallouts: [
            {
              label: "WHY",
              text: "Emitting both whole identifiers and sub-tokens bridges exact code lookup and natural-language queries without external NLP libraries."
            },
            {
              label: "WHAT BREAKS",
              text: "Omitting sub != whole duplicates every plain word like 'cache' -> ['cache', 'cache'], distorting BM25 term frequencies and document lengths."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Notice '2' from HTTPServer2 is dropped by len(sub) > 1, while 'httpserver2', 'http', and 'server' are kept deterministically on every OS."
            }
          ]
        },
        playgroundId: "pg-bm25",
        playgroundFocus: "tokenizer",
        defenseTip:
          "Keeping whole + sub-tokens lets exact symbols and prose both match; checking sub != whole ensures plain words are counted only once in BM25 TF."
      },
      {
        id: "m3-l3",
        title: "Noise Filtering, Stop-Words & Query Deduplication",
        subtitle: "36-word frozenset STOP_WORDS, len > 1, and dict.fromkeys() in retrieval",
        darija: {
          title: "الفكرة بالدارجة (Intuition)",
          body:
            "كلمات صغار بحال 'is', 'of', 'the', 'a' كيتكررو فـ كل سطر وما كيفرّقوش بين موضوع وموضوع. كنحيدوهم بـ frozenset ديال 36 كلمة خفيفة بلا ما نجيبو NLTK ولا spaCy. وحتى فـ السؤال ديال المستعمل، كنستعملو dict.fromkeys() باش إلا عاود نفس الكلمة 5 مرات ما يخسرش الترتيب.",
          analogy:
            "بحال شي مصفاة ديال القهوة: كتشد غير التفل الخاوي (stop-words) وكتخلي النكهة الحقيقية ديال الكود تدوز."
        },
        firstPrinciples: [
          {
            heading: "Why drop 1-char tokens and 36 glue words",
            paragraphs: [
              "Single characters (a, i, x, 2) appear in almost every Python file and bloat inverted-index postings lists while contributing near-zero signal.",
              "A 36-word frozenset gives O(1) hash lookup for high-frequency English glue words ('the', 'and', 'is', 'it', 'in', 'of', 'to', ...). Because frozenset is immutable, nothing can mutate it at runtime."
            ]
          },
          {
            heading: "Query deduplication via dict.fromkeys()",
            paragraphs: [
              "In src/retriever.py, iterating over dict.fromkeys(query_tokens) deduplicates the query while preserving first-seen order (unlike set(), whose iteration order varies across runs).",
              "Without deduplication, a repetitive query like 'cache cache cache' multiplies the BM25 score of the word 'cache' by 3x."
            ]
          }
        ],
        docPane: {
          apiTitle: "frozenset & dict.fromkeys(iterable)",
          signature: "for term in dict.fromkeys(query_tokens): ...",
          params: [
            { name: "frozenset({...})", desc: "Immutable hash set providing O(1) membership checks with zero external deps." },
            { name: "len(token) > 1", desc: "Drops single-letter variables and isolated digits." },
            { name: "dict.fromkeys(tokens)", desc: "Order-preserving deduplication, equivalent to an ordered set." }
          ],
          verifiedSnippet: {
            code: `STOP_WORDS = frozenset({
    "the", "and", "for", "of", "to", "in", "is", "it", "on", "as",
})
raw_tokens = ["cache", "cache", "of", "the", "a", "kv", "cache"]
filtered = [t for t in raw_tokens if len(t) > 1 and t not in STOP_WORDS]
deduped = list(dict.fromkeys(filtered))
print("filtered:", filtered)
print("deduped: ", deduped)`,
            output: `filtered: ['cache', 'cache', 'kv', 'cache']
deduped:  ['cache', 'kv']`
          },
          officialDocs: [
            {
              label: "Python Docs — frozenset",
              url: "https://docs.python.org/3/library/stdtypes.html#frozenset"
            },
            {
              label: "Python Docs — dict.fromkeys",
              url: "https://docs.python.org/3/library/stdtypes.html#dict.fromkeys"
            }
          ]
        },
        codePane: {
          filePath: "src/tokenizer.py & src/retriever.py",
          lines: "L29-L39, L69-L73",
          code: `# src/tokenizer.py
# WHY: Compact stop-word set drops ultra-common 2-3 letter glue words that
# bloat postings lists and add BM25 noise without needing NLTK or spaCy.
STOP_WORDS: Final[frozenset[str]] = frozenset(
    {
        "the", "and", "for", "that", "this", "with", "from", "are",
        "was", "were", "have", "has", "had", "not", "but", "what",
        "how", "why", "can", "will", "into", "when", "does", "use",
        "is", "it", "in", "of", "to", "on", "as", "at", "by", "be",
        "or", "an",
    }
)

# src/retriever.py
        # WHY: Deduplicate query tokens so repeated words in a user question
        # do not linearly inflate BM25 scores.
        for term in dict.fromkeys(query_tokens):
            posting_list = self.postings.get(term)`,
          whyCallouts: [
            {
              label: "WHY",
              text: "STOP_WORDS cuts posting-list bloat in pure Python, and dict.fromkeys() prevents repeated query words from skewing BM25 scores while preserving order."
            },
            {
              label: "WHAT BREAKS",
              text: "Iterating raw query_tokens lets 'cache cache cache' triple a single term's contribution, overpowering rarer terms in multi-word questions."
            },
            {
              label: "WINDOWS vs. LINUX",
              text: "Both indexing and querying import the exact same tokenize() function, preventing train/serve skew across platforms."
            }
          ]
        },
        playgroundId: "pg-bm25",
        playgroundFocus: "tokenizer",
        defenseTip:
          "A 36-word frozenset removes glue words in O(1) without NLTK/spaCy, and dict.fromkeys(query_tokens) stops repeated query terms from distorting BM25."
      }
    ]
  });
})();
