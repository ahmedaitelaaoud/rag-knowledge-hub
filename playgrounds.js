(function () {
  "use strict";

  const encoder = new TextEncoder();

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatVisibleChar(ch) {
    if (ch === "\r") return "\\r";
    if (ch === "\n") return "\\n";
    if (ch === "\t") return "\\t";
    if (ch === " ") return "·";
    if (ch === "\x0c") return "\\x0c";
    if (ch === "\v") return "\\v";
    if (ch === "\u2028") return "\\u2028";
    if (ch === "\u2029") return "\\u2029";
    return ch;
  }

  function formatVisibleString(str) {
    return Array.from(str)
      .map((ch) => {
        if (ch === "\r") return "\\r";
        if (ch === "\n") return "\\n";
        if (ch === "\t") return "\\t";
        if (ch === "\x0c") return "\\x0c";
        if (ch === "\u2028") return "\\u2028";
        return ch;
      })
      .join("");
  }

  // Exact Python-parity reference helpers (mirrored in verify_parity.mjs)
  const TOKEN_RE = /[A-Za-z0-9_]+/g;
  const CAMEL_RE = /[A-Z]+(?=[A-Z][a-z]|\d|\b)|[A-Z]?[a-z]+|\d+/g;
  const STOP_WORDS = new Set([
    "the", "and", "for", "that", "this", "with", "from", "are",
    "was", "were", "have", "has", "had", "not", "but", "what",
    "how", "why", "can", "will", "into", "when", "does", "use",
    "is", "it", "in", "of", "to", "on", "as", "at", "by", "be",
    "or", "an"
  ]);

  function tokenizeDetailed(text) {
    const emitted = [];
    const events = [];
    const rawMatches = text.match(TOKEN_RE) || [];
    for (const raw of rawMatches) {
      const whole = raw.toLowerCase();
      if (whole.length <= 1) {
        events.push({ token: whole, kind: "short", note: "len <= 1 dropped", source: raw });
      } else if (STOP_WORDS.has(whole)) {
        events.push({ token: whole, kind: "stop", note: "stop-word dropped", source: raw });
      } else {
        emitted.push(whole);
        events.push({ token: whole, kind: "whole", note: "whole token", source: raw });
      }
      for (const piece of raw.split("_")) {
        const parts = piece.match(CAMEL_RE) || [];
        for (const part of parts) {
          const sub = part.toLowerCase();
          if (sub.length <= 1) {
            if (sub !== whole) {
              events.push({ token: sub, kind: "short", note: "sub len <= 1", source: raw });
            }
          } else if (STOP_WORDS.has(sub)) {
            if (sub !== whole) {
              events.push({ token: sub, kind: "stop", note: "sub stop-word", source: raw });
            }
          } else if (sub === whole) {
            events.push({ token: sub, kind: "dedup", note: "sub == whole (no double TF)", source: raw });
          } else {
            emitted.push(sub);
            events.push({ token: sub, kind: "sub", note: "split sub-token", source: raw });
          }
        }
      }
    }
    return { emitted, events };
  }

  function tokenize(text) {
    return tokenizeDetailed(text).emitted;
  }

  function getLineStartsFixed(text) {
    const starts = [0];
    const re = /\r\n|\r|\n/g;
    let match;
    while ((match = re.exec(text)) !== null) {
      starts.push(match.index + match[0].length);
    }
    if (starts[starts.length - 1] !== text.length) {
      starts.push(text.length);
    }
    return starts;
  }

  function getLineStartsSplitlinesBug(text) {
    const starts = [0];
    // Python str.splitlines() treats these as line breaks (unlike ast.parse)
    const re = /\r\n|\r|\n|\v|\x0c|\x1c|\x1d|\x1e|\x85|\u2028|\u2029/g;
    let match;
    while ((match = re.exec(text)) !== null) {
      starts.push(match.index + match[0].length);
    }
    if (starts[starts.length - 1] !== text.length) {
      starts.push(text.length);
    }
    return starts;
  }

  function splitSlidingWindow(text, baseOffset, maxChars, overlap) {
    const spans = [];
    const effOverlap = maxChars >= 10 ? Math.min(overlap, Math.floor(maxChars / 10)) : 0;
    let start = 0;
    const length = text.length;
    while (start < length) {
      let end = Math.min(start + maxChars, length);
      if (end < length) {
        const half = start + Math.floor((end - start) / 2);
        const nl = text.lastIndexOf("\n", end - 1);
        if (nl !== -1 && nl >= half) {
          end = nl + 1;
        }
      }
      spans.push([baseOffset + start, baseOffset + end]);
      if (end >= length) break;
      start = Math.max(start + 1, end - effOverlap);
    }
    return { spans, effOverlap };
  }

  function computeBm25(params) {
    const { N, df, tf, k1, b, dl, avgdl } = params;
    const safeAvgdl = avgdl > 0 ? avgdl : 1.0;
    const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1.0);
    const norm = 1.0 - b + b * (dl / safeAvgdl);
    const denom = tf + k1 * norm;
    const tfWeight = denom > 0 ? (tf * (k1 + 1.0)) / denom : 0.0;
    const score = idf * tfWeight;
    return { idf, norm, denom, tfWeight, score };
  }

  function computeIoU(a1, a2, b1, b2, sameFile) {
    if (!sameFile) {
      return { iou: 0, intersection: 0, union: 0, interStart: 0, interEnd: 0 };
    }
    const interStart = Math.max(a1, b1);
    const interEnd = Math.min(a2, b2);
    const intersection = Math.max(0, interEnd - interStart);
    const goldLen = Math.max(0, a2 - a1);
    const predLen = Math.max(0, b2 - b1);
    const union = goldLen + predLen - intersection;
    const iou = intersection > 0 && union > 0 ? intersection / union : 0;
    return { iou, intersection, union, interStart, interEnd };
  }

  const PLAYGROUND_META = [
    {
      id: "pg-crlf",
      module: "M0 / M1",
      title: "Byte vs. Char & CRLF Offset Inspector",
      description:
        "Type or pick a preset with \\r\\n and emoji. Compare raw newline='' indexing against default Universal Newlines translation and inspect exact UTF-8 byte widths."
    },
    {
      id: "pg-chunker",
      module: "M2",
      title: "Chunking & Sliding Window Sandbox",
      description:
        "Adjust max_chars and overlap to inspect live [first:last] slices, eff_overlap clamping, Golden Invariant checks, and the splitlines() vs ast \\x0c bug."
    },
    {
      id: "pg-bm25",
      module: "M3 / M4",
      title: "Tokenizer + Interactive Okapi BM25 Lab",
      description:
        "Inspect live camelCase/snake_case splitting and stop-word filtering, then move BM25 sliders (k1, b, tf, df, doc_len, avgdl) to watch the formula and saturation curve update."
    },
    {
      id: "pg-iou",
      module: "M5",
      title: "Span IoU & Recall@k Visualizer",
      description:
        "Drag or adjust Gold [a1, a2] and Pred [b1, b2] spans to inspect Intersection, Union, IoU >= 0.05 threshold, and the 93-char gold span ceiling."
    }
  ];

  // =========================================================================
  // Playground 1: Byte vs. Char & CRLF Offset Inspector
  // =========================================================================
  function mountCrlfPlayground(container) {
    const presets = {
      crlfEmoji: "Line 1 🚀\r\nLine 2\r\nEnd!",
      pureLf: "def f():\n    return 42\n",
      vllmDoc: "LoRA\r\n\r\n--enable-lora\r\n🚀 ready"
    };

    let currentText = presets.crlfEmoji;
    let sliceStart = 10;
    let sliceEnd = 16;

    container.innerHTML = `
      <div class="lab-card" data-lab="pg-crlf">
        <div class="lab-header">
          <div>
            <span class="lab-badge">Playground 1 · M0 / M1</span>
            <h3>Byte vs. Char &amp; CRLF Offset Inspector</h3>
          </div>
          <div class="lab-presets">
            <button type="button" class="btn-chip" data-preset="crlfEmoji">Windows CRLF + Emoji</button>
            <button type="button" class="btn-chip" data-preset="pureLf">Pure LF Linux</button>
            <button type="button" class="btn-chip" data-preset="vllmDoc">vLLM Doc Excerpt</button>
            <button type="button" class="btn-chip btn-chip-accent" data-action="insert-crlf">Insert \\r\\n</button>
          </div>
        </div>

        <div class="lab-controls-grid">
          <div class="lab-field lab-span-2">
            <label for="crlf-input-${Date.now()}">Editable text (literal <code>\\r\\n</code> shown via toggle buttons)</label>
            <textarea class="lab-textarea" rows="3" spellcheck="false" data-role="input"></textarea>
          </div>
          <div class="lab-field">
            <label>Slice <code>first</code> <span class="mono-val" data-role="first-val">10</span></label>
            <input type="range" min="0" max="40" value="10" data-role="slice-first">
          </div>
          <div class="lab-field">
            <label>Slice <code>last</code> <span class="mono-val" data-role="last-val">16</span></label>
            <input type="range" min="1" max="40" value="16" data-role="slice-last">
          </div>
        </div>

        <div class="lab-stats" data-role="stats"></div>

        <div class="lab-compare-grid">
          <div class="lab-pane">
            <div class="lab-pane-title">Raw mode (<code>newline=""</code>) <span class="pill-ok">EXACT DISK</span></div>
            <div class="slice-preview" data-role="raw-slice"></div>
            <div class="char-grid" data-role="raw-grid"></div>
          </div>
          <div class="lab-pane">
            <div class="lab-pane-title">Default (<code>newline=None</code>) <span class="pill-fail" data-role="drift-pill">DRIFT</span></div>
            <div class="slice-preview" data-role="def-slice"></div>
            <div class="char-grid" data-role="def-grid"></div>
          </div>
        </div>
      </div>
    `;

    const textarea = container.querySelector('[data-role="input"]');
    const firstSlider = container.querySelector('[data-role="slice-first"]');
    const lastSlider = container.querySelector('[data-role="slice-last"]');
    const firstVal = container.querySelector('[data-role="first-val"]');
    const lastVal = container.querySelector('[data-role="last-val"]');
    const statsEl = container.querySelector('[data-role="stats"]');
    const rawSliceEl = container.querySelector('[data-role="raw-slice"]');
    const defSliceEl = container.querySelector('[data-role="def-slice"]');
    const rawGridEl = container.querySelector('[data-role="raw-grid"]');
    const defGridEl = container.querySelector('[data-role="def-grid"]');
    const driftPill = container.querySelector('[data-role="drift-pill"]');

    // Show literal \r so users can see/edit CRLF inside HTML textarea (which normalizes raw \r\n to \n)
    function encodeVisible(str) {
      return str.replace(/\r\n/g, "\\r\\n\n").replace(/\r/g, "\\r");
    }

    function decodeVisible(val) {
      return val.replace(/\\r\\n\n/g, "\r\n").replace(/\\r\\n/g, "\r\n").replace(/\\r/g, "\r");
    }

    function render() {
      const rawCodePoints = Array.from(currentText);
      const translatedText = currentText.replace(/\r\n|\r/g, "\n");
      const defCodePoints = Array.from(translatedText);
      const utf8Bytes = encoder.encode(currentText).length;
      const drift = rawCodePoints.length - defCodePoints.length;

      const maxLen = Math.max(1, rawCodePoints.length);
      firstSlider.max = String(Math.max(0, maxLen - 1));
      lastSlider.max = String(maxLen);
      sliceStart = Math.min(sliceStart, Math.max(0, maxLen - 1));
      sliceEnd = Math.max(sliceStart + 1, Math.min(sliceEnd, maxLen));
      firstSlider.value = String(sliceStart);
      lastSlider.value = String(sliceEnd);
      firstVal.textContent = String(sliceStart);
      lastVal.textContent = String(sliceEnd);

      const rawSlice = rawCodePoints.slice(sliceStart, sliceEnd).join("");
      const defSlice = defCodePoints.slice(sliceStart, sliceEnd).join("");
      const sliceMismatch = rawSlice !== defSlice;

      statsEl.innerHTML = `
        <div class="stat-box"><span class="stat-label">Python len(raw)</span><span class="stat-val">${rawCodePoints.length}</span></div>
        <div class="stat-box"><span class="stat-label">UTF-8 bytes</span><span class="stat-val">${utf8Bytes} B</span></div>
        <div class="stat-box"><span class="stat-label">JS UTF-16 .length</span><span class="stat-val">${currentText.length}</span></div>
        <div class="stat-box"><span class="stat-label">len(default)</span><span class="stat-val ${drift > 0 ? "val-fail" : "val-ok"}">${defCodePoints.length} (${drift > 0 ? "-" + drift : "0"})</span></div>
      `;

      driftPill.textContent = drift > 0 ? `-${drift} CHAR DRIFT` : "NO DRIFT (LF)";
      driftPill.className = drift > 0 ? "pill-fail" : "pill-ok";

      rawSliceEl.innerHTML = `raw[${sliceStart}:${sliceEnd}] = <code>${escapeHtml(JSON.stringify(rawSlice))}</code>`;
      defSliceEl.innerHTML = `def[${sliceStart}:${sliceEnd}] = <code class="${sliceMismatch ? "val-fail" : "val-ok"}">${escapeHtml(JSON.stringify(defSlice))}</code> ${sliceMismatch ? '<span class="pill-fail">MISMATCH</span>' : ""}`;

      // Track cumulative drift at each index in translated vs raw
      let rawCursor = 0;
      const defOriginMap = [];
      while (rawCursor < rawCodePoints.length) {
        if (rawCodePoints[rawCursor] === "\r" && rawCodePoints[rawCursor + 1] === "\n") {
          defOriginMap.push(rawCursor + 1);
          rawCursor += 2;
        } else {
          defOriginMap.push(rawCursor);
          rawCursor += 1;
        }
      }

      rawGridEl.innerHTML = rawCodePoints
        .map((ch, idx) => {
          const byteLen = encoder.encode(ch).length;
          const inSlice = idx >= sliceStart && idx < sliceEnd;
          const isCr = ch === "\r";
          const isMulti = byteLen > 1;
          const cls = ["char-cell"];
          if (inSlice) cls.push("is-slice");
          if (isCr) cls.push("is-cr");
          if (isMulti) cls.push("is-multi");
          return `<div class="${cls.join(" ")}" title="Code point index ${idx}, ${byteLen} UTF-8 byte(s)">
            <span class="cc-idx">${idx}</span>
            <span class="cc-ch">${escapeHtml(formatVisibleChar(ch))}</span>
            <span class="cc-b">${byteLen}B</span>
          </div>`;
        })
        .join("");

      defGridEl.innerHTML = defCodePoints
        .map((ch, idx) => {
          const shiftedBy = (defOriginMap[idx] ?? idx) - idx;
          const inSlice = idx >= sliceStart && idx < sliceEnd;
          const cls = ["char-cell"];
          if (inSlice) cls.push("is-slice");
          if (shiftedBy > 0) cls.push("is-shifted");
          return `<div class="${cls.join(" ")}" title="Shifted by -${shiftedBy} vs raw">
            <span class="cc-idx">${idx}</span>
            <span class="cc-ch">${escapeHtml(formatVisibleChar(ch))}</span>
            <span class="cc-b">${shiftedBy > 0 ? "-" + shiftedBy : "0"}</span>
          </div>`;
        })
        .join("");
    }

    textarea.value = encodeVisible(currentText);
    textarea.addEventListener("input", () => {
      currentText = decodeVisible(textarea.value);
      render();
    });

    firstSlider.addEventListener("input", () => {
      sliceStart = Number(firstSlider.value);
      if (sliceEnd <= sliceStart) sliceEnd = sliceStart + 1;
      render();
    });

    lastSlider.addEventListener("input", () => {
      sliceEnd = Number(lastSlider.value);
      if (sliceEnd <= sliceStart) sliceStart = Math.max(0, sliceEnd - 1);
      render();
    });

    container.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentText = presets[btn.dataset.preset];
        textarea.value = encodeVisible(currentText);
        if (btn.dataset.preset === "crlfEmoji") {
          sliceStart = 10;
          sliceEnd = 16;
        } else if (btn.dataset.preset === "pureLf") {
          sliceStart = 13;
          sliceEnd = 22;
        } else {
          sliceStart = 8;
          sliceEnd = 21;
        }
        render();
      });
    });

    container.querySelector('[data-action="insert-crlf"]').addEventListener("click", () => {
      currentText = currentText + "\r\nNew";
      textarea.value = encodeVisible(currentText);
      render();
    });

    render();
  }

  // =========================================================================
  // Playground 2: Chunking & Sliding Window Sandbox
  // =========================================================================
  function mountChunkerPlayground(container) {
    const samples = {
      md: {
        label: "Markdown doc (CRLF)",
        text:
          "# PagedAttention\r\n\r\n" +
          "PagedAttention manages KV cache memory blocks efficiently across batched requests.\n" +
          "By splitting keys and values into non-contiguous pages, memory waste drops sharply.\n" +
          "Each sequence keeps a logical-to-physical block table for fast GPU lookup during decoding.\n" +
          "When requests share a system prompt prefix, copy-on-write avoids duplicating KV tensors."
      },
      py: {
        label: "Python w/ \\x0c & \\u2028",
        text:
          "# Top license header\n" +
          "s = 'a\x0cb\u2028c'\n\n" +
          "@staticmethod\n" +
          "def f() -> int:\n" +
          "    return 42\n" +
          "# Trailing footer comment\n"
      }
    };

    let mode = "md";
    let maxChars = 120;
    let overlap = 30;
    let useSplitlinesBug = false;

    container.innerHTML = `
      <div class="lab-card" data-lab="pg-chunker">
        <div class="lab-header">
          <div>
            <span class="lab-badge">Playground 2 · M2</span>
            <h3>Chunking &amp; Sliding Window Sandbox</h3>
          </div>
          <div class="lab-presets">
            <button type="button" class="btn-chip active" data-sample="md">Markdown Sample</button>
            <button type="button" class="btn-chip" data-sample="py">Python (\\x0c / \\u2028)</button>
          </div>
        </div>

        <div class="lab-controls-grid">
          <div class="lab-field">
            <label><code>max_chars</code> <span class="mono-val" data-role="max-val">120</span></label>
            <input type="range" min="20" max="400" step="5" value="120" data-role="max-slider">
          </div>
          <div class="lab-field">
            <label><code>overlap</code> <span class="mono-val" data-role="ov-val">30</span></label>
            <input type="range" min="0" max="150" step="5" value="30" data-role="ov-slider">
          </div>
          <div class="lab-field lab-span-2">
            <label class="toggle-row">
              <input type="checkbox" data-role="bug-toggle">
              <span>Simulate <code>splitlines(keepends=True)</code> bug vs AST-aligned <code>re.finditer(r"\\r\\n|\\r|\\n")</code></span>
            </label>
          </div>
        </div>

        <div class="lab-stats" data-role="stats"></div>
        <div class="lab-invariant" data-role="invariant"></div>
        <div class="chunk-list" data-role="chunks"></div>
        <div class="line-table-wrap" data-role="line-table"></div>
      </div>
    `;

    const maxSlider = container.querySelector('[data-role="max-slider"]');
    const ovSlider = container.querySelector('[data-role="ov-slider"]');
    const maxVal = container.querySelector('[data-role="max-val"]');
    const ovVal = container.querySelector('[data-role="ov-val"]');
    const bugToggle = container.querySelector('[data-role="bug-toggle"]');
    const statsEl = container.querySelector('[data-role="stats"]');
    const invEl = container.querySelector('[data-role="invariant"]');
    const chunksEl = container.querySelector('[data-role="chunks"]');
    const lineTableEl = container.querySelector('[data-role="line-table"]');

    function render() {
      const text = samples[mode].text;
      maxVal.textContent = String(maxChars);
      ovVal.textContent = String(overlap);

      const { spans, effOverlap } = splitSlidingWindow(text, 0, maxChars, overlap);
      const invariantOk = spans.every(
        ([s, e]) => 0 <= s && s < e && e <= text.length && e - s <= maxChars && text.slice(s, e).length === e - s
      );

      statsEl.innerHTML = `
        <div class="stat-box"><span class="stat-label">Raw len</span><span class="stat-val">${text.length}</span></div>
        <div class="stat-box"><span class="stat-label">eff_overlap</span><span class="stat-val">${effOverlap}</span></div>
        <div class="stat-box"><span class="stat-label">Chunk count</span><span class="stat-val">${spans.length}</span></div>
        <div class="stat-box"><span class="stat-label">Progress rule</span><span class="stat-val">max(s+1, e-${effOverlap})</span></div>
      `;

      invEl.innerHTML = `<span class="${invariantOk ? "pill-ok" : "pill-fail"}">${invariantOk ? "GOLDEN INVARIANT PASS" : "INVARIANT FAIL"}</span>
        <span class="muted-note">0 &lt;= first &lt; last &lt;= ${text.length} · last - first &lt;= ${maxChars} · eff_overlap = min(${overlap}, floor(${maxChars}/10))</span>`;

      chunksEl.innerHTML = spans
        .map(([s, e], i) => {
          const slice = text.slice(s, e);
          const ovChars = i > 0 ? Math.max(0, spans[i - 1][1] - s) : 0;
          return `<div class="chunk-card chunk-color-${i % 4}">
            <div class="chunk-meta">
              <strong>Chunk ${i}</strong>
              <span class="mono-val">[${s}:${e}]</span>
              <span class="muted-note">${e - s} chars${ovChars > 0 ? " · overlap " + ovChars : ""}</span>
            </div>
            <pre class="chunk-pre"><code>${escapeHtml(formatVisibleString(slice))}</code></pre>
          </div>`;
        })
        .join("");

      // Line-starts comparison (always highlight on Python sample, show status on MD)
      const pyText = samples.py.text;
      const fixedStarts = getLineStartsFixed(pyText);
      const bugStarts = getLineStartsSplitlinesBug(pyText);
      const activeStarts = useSplitlinesBug ? bugStarts : fixedStarts;
      const astDefLineno = 5; // `@staticmethod` is line 4, `def f()` is line 5 in ast.parse()
      const indexedSlice = pyText.slice(activeStarts[astDefLineno - 1] ?? 0, activeStarts[astDefLineno] ?? pyText.length);
      const lineMismatch = activeStarts.length !== fixedStarts.length;

      lineTableEl.innerHTML = `
        <div class="lab-pane-title">
          Line-start offset table on Python snippet containing <code>'a\\x0cb\\u2028c'</code>
          <span class="${lineMismatch ? "pill-fail" : "pill-ok"}">${useSplitlinesBug ? "BUG: splitlines()" : "FIXED: re.finditer"}</span>
        </div>
        <div class="slice-preview">
          <code>starts</code> = <code>[${activeStarts.join(", ")}]</code>
          · AST line 5 (<code>def f() -&gt; int:</code>) resolves to:
          <code class="${lineMismatch ? "val-fail" : "val-ok"}">${escapeHtml(JSON.stringify(formatVisibleString(indexedSlice)))}</code>
          ${lineMismatch ? `<span class="pill-fail">+${bugStarts.length - fixedStarts.length} EXTRA LINE BREAKS</span>` : ""}
        </div>
      `;
    }

    container.querySelectorAll("[data-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.sample;
        container.querySelectorAll("[data-sample]").forEach((b) => b.classList.toggle("active", b === btn));
        if (mode === "py") {
          bugToggle.checked = true;
          useSplitlinesBug = true;
        }
        render();
      });
    });

    maxSlider.addEventListener("input", () => {
      maxChars = Number(maxSlider.value);
      render();
    });
    ovSlider.addEventListener("input", () => {
      overlap = Number(ovSlider.value);
      render();
    });
    bugToggle.addEventListener("change", () => {
      useSplitlinesBug = bugToggle.checked;
      render();
    });

    render();
  }

  // =========================================================================
  // Playground 3: Tokenizer + Interactive Okapi BM25 Lab
  // =========================================================================
  function mountBm25Playground(container, focusSection) {
    const initialText = "PagedAttention get_kv_cache HTTPServer2 cache the a";
    const state = { k1: 1.2, b: 0.75, tf: 4, df: 25, N: 1000, dl: 180, avgdl: 200 };

    container.innerHTML = `
      <div class="lab-card" data-lab="pg-bm25">
        <div class="lab-header">
          <div>
            <span class="lab-badge">Playground 3 · M3 / M4</span>
            <h3>Tokenizer + Interactive Okapi BM25 Lab</h3>
          </div>
          <div class="lab-presets">
            <button type="button" class="btn-chip" data-tok-preset="PagedAttention get_kv_cache HTTPServer2 cache the a">Default</button>
            <button type="button" class="btn-chip" data-tok-preset="BM25Retriever heapq.nlargest __init__">Code Symbols</button>
          </div>
        </div>

        <section class="lab-subsection ${focusSection === "tokenizer" ? "lab-focus-ring" : ""}">
          <h4 class="lab-subhead">A. Live Technical Tokenizer (<code>src/tokenizer.py</code>)</h4>
          <input type="text" class="lab-text-input" data-role="tok-input" value="${escapeHtml(initialText)}" spellcheck="false" aria-label="Tokenizer input text">
          <div class="tok-output" data-role="tok-output"></div>
          <div class="tok-trace" data-role="tok-trace"></div>
        </section>

        <section class="lab-subsection ${focusSection === "bm25" ? "lab-focus-ring" : ""}">
          <h4 class="lab-subhead">B. Interactive Okapi BM25 Formula Lab (<code>src/indexer.py</code> + <code>src/retriever.py</code>)</h4>
          <div class="bm25-grid">
            <div class="bm25-sliders">
              <div class="lab-field"><label><code>k1</code> (TF saturation) <span class="mono-val" data-v="k1">1.20</span></label><input type="range" min="0" max="3" step="0.1" value="1.2" data-p="k1"></div>
              <div class="lab-field"><label><code>b</code> (length norm) <span class="mono-val" data-v="b">0.75</span></label><input type="range" min="0" max="1" step="0.05" value="0.75" data-p="b"></div>
              <div class="lab-field"><label><code>tf</code> (term freq in chunk) <span class="mono-val" data-v="tf">4</span></label><input type="range" min="0" max="30" step="1" value="4" data-p="tf"></div>
              <div class="lab-field"><label><code>df</code> (chunks with term) <span class="mono-val" data-v="df">25</span></label><input type="range" min="1" max="1000" step="1" value="25" data-p="df"></div>
              <div class="lab-field"><label><code>N</code> (total chunks) <span class="mono-val" data-v="N">1000</span></label><input type="range" min="10" max="5000" step="10" value="1000" data-p="N"></div>
              <div class="lab-field"><label><code>doc_len</code> (chunk tokens) <span class="mono-val" data-v="dl">180</span></label><input type="range" min="10" max="1000" step="10" value="180" data-p="dl"></div>
              <div class="lab-field"><label><code>avgdl</code> (avg chunk tokens) <span class="mono-val" data-v="avgdl">200</span></label><input type="range" min="50" max="500" step="10" value="200" data-p="avgdl"></div>
            </div>
            <div class="bm25-output">
              <div class="lab-stats" data-role="bm25-stats"></div>
              <div class="formula-box" data-role="bm25-formula"></div>
              <div class="svg-chart-wrap" data-role="bm25-chart"></div>
            </div>
          </div>
        </section>
      </div>
    `;

    const tokInput = container.querySelector('[data-role="tok-input"]');
    const tokOut = container.querySelector('[data-role="tok-output"]');
    const tokTrace = container.querySelector('[data-role="tok-trace"]');
    const bm25Stats = container.querySelector('[data-role="bm25-stats"]');
    const bm25Formula = container.querySelector('[data-role="bm25-formula"]');
    const bm25Chart = container.querySelector('[data-role="bm25-chart"]');
    const dfSlider = container.querySelector('[data-p="df"]');

    function renderTokenizer() {
      const { emitted, events } = tokenizeDetailed(tokInput.value);
      tokOut.innerHTML = `<span class="stat-label">Emitted (${emitted.length}):</span> ` +
        (emitted.length
          ? emitted.map((t) => `<code class="tok-pill tok-emitted">${escapeHtml(t)}</code>`).join(" ")
          : `<span class="muted-note">[] (empty)</span>`);

      tokTrace.innerHTML = events
        .map((ev) => `<span class="tok-event tok-${ev.kind}" title="${escapeHtml(ev.source)}: ${escapeHtml(ev.note)}">
          <strong>${escapeHtml(ev.token)}</strong> <small>${escapeHtml(ev.note)}</small>
        </span>`)
        .join("");
    }

    function renderChart(res) {
      const w = 360;
      const h = 150;
      const padL = 34;
      const padB = 24;
      const padT = 12;
      const padR = 14;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const maxTf = 25;
      const maxY = Math.max(state.k1 + 1.0, 1.5);

      const pts = [];
      for (let t = 0; t <= maxTf; t++) {
        const yVal = computeBm25({ ...state, tf: t }).tfWeight;
        const x = padL + (t / maxTf) * plotW;
        const y = padT + plotH - (yVal / maxY) * plotH;
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      const asymY = padT + plotH - ((state.k1 + 1.0) / maxY) * plotH;
      const curTf = Math.min(state.tf, maxTf);
      const curX = padL + (curTf / maxTf) * plotW;
      const curY = padT + plotH - (res.tfWeight / maxY) * plotH;

      bm25Chart.innerHTML = `
        <div class="chart-caption">TF Saturation curve (<code>k1=${state.k1.toFixed(1)}</code>, asymptote = <code>k1+1=${(state.k1 + 1).toFixed(1)}</code>)</div>
        <svg viewBox="0 0 ${w} ${h}" class="bm25-svg" role="img" aria-label="BM25 term frequency saturation curve">
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#334155" stroke-width="1"/>
          <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#334155" stroke-width="1"/>
          <line x1="${padL}" y1="${asymY.toFixed(1)}" x2="${padL + plotW}" y2="${asymY.toFixed(1)}" stroke="#94A3B8" stroke-dasharray="4 4" stroke-width="1"/>
          <polyline fill="none" stroke="#38BDF8" stroke-width="2.2" points="${pts.join(" ")}"/>
          <circle cx="${curX.toFixed(1)}" cy="${curY.toFixed(1)}" r="4.5" fill="#F59E0B" stroke="#0B1120" stroke-width="1.5"/>
          <text x="${padL + 4}" y="${Math.max(11, asymY - 4).toFixed(1)}" fill="#94A3B8" font-size="10">max ${(state.k1 + 1).toFixed(1)}</text>
          <text x="${padL + plotW / 2}" y="${h - 4}" fill="#94A3B8" font-size="10" text-anchor="middle">tf (0 → 25)</text>
          <text x="${curX.toFixed(1)}" y="${Math.max(12, curY - 8).toFixed(1)}" fill="#F59E0B" font-size="10" text-anchor="middle">${res.tfWeight.toFixed(2)}</text>
        </svg>
      `;
    }

    function renderBm25() {
      dfSlider.max = String(state.N);
      if (state.df > state.N) {
        state.df = state.N;
        dfSlider.value = String(state.N);
      }
      container.querySelectorAll("[data-v]").forEach((el) => {
        const key = el.dataset.v;
        el.textContent = key === "k1" || key === "b" ? state[key].toFixed(2) : String(state[key]);
      });

      const res = computeBm25(state);
      bm25Stats.innerHTML = `
        <div class="stat-box"><span class="stat-label">Lucene-Style IDF</span><span class="stat-val">${res.idf.toFixed(4)}</span></div>
        <div class="stat-box"><span class="stat-label">Length norm</span><span class="stat-val">${res.norm.toFixed(4)}</span></div>
        <div class="stat-box"><span class="stat-label">TF weight</span><span class="stat-val">${res.tfWeight.toFixed(4)}</span></div>
        <div class="stat-box"><span class="stat-label">BM25 Score</span><span class="stat-val val-accent">${res.score.toFixed(4)}</span></div>
      `;

      bm25Formula.innerHTML = `
        <div><code>IDF = ln((${state.N} - ${state.df} + 0.5) / (${state.df} + 0.5) + 1.0) = ${res.idf.toFixed(4)}</code></div>
        <div><code>norm = 1 - ${state.b.toFixed(2)} + ${state.b.toFixed(2)} × (${state.dl} / ${state.avgdl}) = ${res.norm.toFixed(4)}</code></div>
        <div><code>tf_weight = (${state.tf} × (${state.k1.toFixed(2)} + 1)) / (${state.tf} + ${state.k1.toFixed(2)} × ${res.norm.toFixed(4)}) = ${res.tfWeight.toFixed(4)}</code></div>
        <div><strong><code>score = ${res.idf.toFixed(4)} × ${res.tfWeight.toFixed(4)} = ${res.score.toFixed(4)}</code></strong></div>
      `;
      renderChart(res);
    }

    tokInput.addEventListener("input", renderTokenizer);
    container.querySelectorAll("[data-tok-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tokInput.value = btn.dataset.tokPreset;
        renderTokenizer();
      });
    });

    container.querySelectorAll("[data-p]").forEach((slider) => {
      slider.addEventListener("input", () => {
        state[slider.dataset.p] = Number(slider.value);
        renderBm25();
      });
    });

    renderTokenizer();
    renderBm25();
  }

  // =========================================================================
  // Playground 4: Interactive Span IoU & Recall@k Visualizer
  // =========================================================================
  function mountIouPlayground(container) {
    const MAX_POS = 2500;
    const THRESHOLD = 0.05;
    let state = { a1: 500, a2: 593, b1: 0, b2: 2000, sameFile: true, rank: 1 };

    container.innerHTML = `
      <div class="lab-card" data-lab="pg-iou">
        <div class="lab-header">
          <div>
            <span class="lab-badge">Playground 4 · M5</span>
            <h3>Span IoU &amp; Recall@k Visualizer</h3>
          </div>
          <div class="lab-presets">
            <button type="button" class="btn-chip btn-chip-warn" data-iou-preset="ceiling">93-Char Ceiling (FAIL)</button>
            <button type="button" class="btn-chip" data-iou-preset="ceilingFix">Shrink to 1860 (PASS)</button>
            <button type="button" class="btn-chip" data-iou-preset="partial">Partial (0.33)</button>
            <button type="button" class="btn-chip" data-iou-preset="exact">Exact (1.00)</button>
            <button type="button" class="btn-chip" data-iou-preset="disjoint">Disjoint (0.00)</button>
          </div>
        </div>

        <div class="iou-track-panel">
          <div class="iou-ruler"><span>0</span><span>500</span><span>1000</span><span>1500</span><span>2000</span><span>2500</span></div>
          <div class="iou-track-row">
            <span class="track-label">Gold</span>
            <div class="iou-track" data-track="gold">
              <div class="iou-bar iou-bar-gold" data-bar="gold"></div>
            </div>
          </div>
          <div class="iou-track-row">
            <span class="track-label">Pred</span>
            <div class="iou-track" data-track="pred">
              <div class="iou-bar iou-bar-pred" data-bar="pred"></div>
            </div>
          </div>
          <div class="iou-track-row">
            <span class="track-label">Overlap</span>
            <div class="iou-track">
              <div class="iou-bar iou-bar-union" data-bar="union"></div>
              <div class="iou-bar iou-bar-inter" data-bar="inter"></div>
            </div>
          </div>
          <p class="muted-note">Tip: drag the Gold or Pred bars horizontally, or fine-tune endpoints below.</p>
        </div>

        <div class="lab-controls-grid">
          <div class="lab-field"><label>Gold <code>a1</code> <span class="mono-val" data-iv="a1">500</span></label><input type="range" min="0" max="2490" value="500" data-ip="a1"></div>
          <div class="lab-field"><label>Gold <code>a2</code> <span class="mono-val" data-iv="a2">593</span></label><input type="range" min="10" max="2500" value="593" data-ip="a2"></div>
          <div class="lab-field"><label>Pred <code>b1</code> <span class="mono-val" data-iv="b1">0</span></label><input type="range" min="0" max="2490" value="0" data-ip="b1"></div>
          <div class="lab-field"><label>Pred <code>b2</code> <span class="mono-val" data-iv="b2">2000</span></label><input type="range" min="10" max="2500" value="2000" data-ip="b2"></div>
          <div class="lab-field lab-span-2">
            <label class="toggle-row">
              <input type="checkbox" data-role="diff-file">
              <span>Simulate different <code>file_path</code> (forces IoU = 0.0000 even when offsets overlap)</span>
            </label>
          </div>
        </div>

        <div class="lab-stats" data-role="iou-stats"></div>
        <div class="recall-panel" data-role="recall-panel"></div>
      </div>
    `;

    const goldBar = container.querySelector('[data-bar="gold"]');
    const predBar = container.querySelector('[data-bar="pred"]');
    const interBar = container.querySelector('[data-bar="inter"]');
    const unionBar = container.querySelector('[data-bar="union"]');
    const statsEl = container.querySelector('[data-role="iou-stats"]');
    const recallEl = container.querySelector('[data-role="recall-panel"]');
    const diffFileChk = container.querySelector('[data-role="diff-file"]');

    function setBar(el, start, end) {
      const left = Math.max(0, Math.min(100, (start / MAX_POS) * 100));
      const width = Math.max(0, Math.min(100 - left, ((end - start) / MAX_POS) * 100));
      el.style.left = left.toFixed(2) + "%";
      el.style.width = width.toFixed(2) + "%";
    }

    function render() {
      container.querySelectorAll("[data-ip]").forEach((s) => {
        s.value = String(state[s.dataset.ip]);
      });
      container.querySelectorAll("[data-iv]").forEach((el) => {
        el.textContent = String(state[el.dataset.iv]);
      });
      diffFileChk.checked = !state.sameFile;

      const res = computeIoU(state.a1, state.a2, state.b1, state.b2, state.sameFile);
      const pass = res.iou >= THRESHOLD;
      setBar(goldBar, state.a1, state.a2);
      setBar(predBar, state.b1, state.b2);
      if (res.intersection > 0) {
        setBar(unionBar, Math.min(state.a1, state.b1), Math.max(state.a2, state.b2));
        setBar(interBar, res.interStart, res.interEnd);
        unionBar.style.display = "block";
        interBar.style.display = "block";
      } else {
        unionBar.style.display = "none";
        interBar.style.display = "none";
      }

      statsEl.innerHTML = `
        <div class="stat-box"><span class="stat-label">Intersection</span><span class="stat-val">${res.intersection} chars</span></div>
        <div class="stat-box"><span class="stat-label">Union</span><span class="stat-val">${res.union} chars</span></div>
        <div class="stat-box"><span class="stat-label">Span IoU</span><span class="stat-val ${pass ? "val-ok" : "val-fail"}">${res.iou.toFixed(4)}</span></div>
        <div class="stat-box"><span class="stat-label">Threshold (>= 0.05)</span><span class="stat-val"><span class="${pass ? "pill-ok" : "pill-fail"}">${pass ? "PASS HIT" : "FAIL MISS"}</span></span></div>
      `;

      // Mini Recall@k simulator (3 fixed questions + this interactive question)
      const otherRanks = [1, 3, 7]; // q2@1, q3@3, q4@7
      const curRank = pass ? state.rank : Infinity;
      const allRanks = [curRank, ...otherRanks];
      const ks = [1, 3, 5, 10];
      const recallCards = ks
        .map((k) => {
          const hits = allRanks.filter((r) => r <= k).length;
          const pct = (hits / allRanks.length) * 100;
          return `<div class="stat-box"><span class="stat-label">Recall@${k}</span><span class="stat-val">${pct.toFixed(0)}% <small>(${hits}/4)</small></span></div>`;
        })
        .join("");

      recallEl.innerHTML = `
        <div class="lab-pane-title">
          Mini Recall@k simulator (3 fixed questions hit at ranks 1, 3, 7 + this span)
          <label class="rank-picker">Rank:
            <select data-role="rank-select">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => `<option value="${r}" ${state.rank === r ? "selected" : ""}>#${r}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="lab-stats">${recallCards}</div>
      `;

      recallEl.querySelector('[data-role="rank-select"]').addEventListener("change", (ev) => {
        state.rank = Number(ev.target.value);
        render();
      });
    }

    // Dragging support on Gold & Pred bars
    function bindDrag(barEl, startKey, endKey) {
      let dragging = false;
      let startX = 0;
      let initStart = 0;
      let initEnd = 0;
      let trackWidth = 1;

      barEl.addEventListener("pointerdown", (ev) => {
        dragging = true;
        startX = ev.clientX;
        initStart = state[startKey];
        initEnd = state[endKey];
        trackWidth = barEl.parentElement.getBoundingClientRect().width || 1;
        barEl.setPointerCapture(ev.pointerId);
      });

      barEl.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        const deltaChars = Math.round(((ev.clientX - startX) / trackWidth) * MAX_POS);
        const spanLen = initEnd - initStart;
        const nextStart = Math.max(0, Math.min(MAX_POS - spanLen, initStart + deltaChars));
        state[startKey] = nextStart;
        state[endKey] = nextStart + spanLen;
        render();
      });

      barEl.addEventListener("pointerup", () => {
        dragging = false;
      });
    }

    bindDrag(goldBar, "a1", "a2");
    bindDrag(predBar, "b1", "b2");

    container.querySelectorAll("[data-ip]").forEach((slider) => {
      slider.addEventListener("input", () => {
        const key = slider.dataset.ip;
        const val = Number(slider.value);
        if (key === "a1") state.a1 = Math.min(val, state.a2 - 1);
        else if (key === "a2") state.a2 = Math.max(val, state.a1 + 1);
        else if (key === "b1") state.b1 = Math.min(val, state.b2 - 1);
        else if (key === "b2") state.b2 = Math.max(val, state.b1 + 1);
        render();
      });
    });

    diffFileChk.addEventListener("change", () => {
      state.sameFile = !diffFileChk.checked;
      render();
    });

    const presets = {
      ceiling: { a1: 500, a2: 593, b1: 0, b2: 2000, sameFile: true },
      ceilingFix: { a1: 500, a2: 593, b1: 0, b2: 1860, sameFile: true },
      partial: { a1: 200, a2: 700, b1: 450, b2: 950, sameFile: true },
      exact: { a1: 400, a2: 900, b1: 400, b2: 900, sameFile: true },
      disjoint: { a1: 100, a2: 400, b1: 900, b2: 1400, sameFile: true }
    };

    container.querySelectorAll("[data-iou-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state = { ...state, ...presets[btn.dataset.iouPreset] };
        render();
      });
    });

    render();
  }

  function mount(id, container, options) {
    if (!container) return;
    const opts = options || {};
    container.innerHTML = "";
    if (id === "pg-crlf") mountCrlfPlayground(container);
    else if (id === "pg-chunker") mountChunkerPlayground(container);
    else if (id === "pg-bm25") mountBm25Playground(container, opts.focus);
    else if (id === "pg-iou") mountIouPlayground(container);
  }

  window.RAG_PLAYGROUNDS = {
    list: PLAYGROUND_META,
    mount,
    helpers: {
      escapeHtml,
      tokenize,
      getLineStartsFixed,
      getLineStartsSplitlinesBug,
      splitSlidingWindow,
      computeBm25,
      computeIoU
    }
  };
})();
