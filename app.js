(function () {
  "use strict";

  const STORAGE_KEY = "rag_hub_progress_v1";
  const modules = (window.RAG_MODULES || []).slice().sort((a, b) => a.number - b.number);
  const defenseData = window.RAG_DEFENSE || { cards: [], checklist: [] };
  const playgrounds = window.RAG_PLAYGROUNDS;

  const mainEl = document.getElementById("main-content");
  const sidebarEl = document.getElementById("sidebar");
  const sidebarNavEl = document.getElementById("sidebar-nav");
  const sidebarToggle = document.getElementById("sidebar-toggle");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const crumbEl = document.getElementById("topbar-crumb");
  const progressCountEl = document.getElementById("progress-count");
  const progressFillEl = document.getElementById("progress-fill");
  const progressWrapEl = document.getElementById("progress-bar-wrap");
  const progressSubEl = document.getElementById("progress-sub");
  const searchModal = document.getElementById("search-modal");
  const searchInput = document.getElementById("search-input");
  const searchResultsEl = document.getElementById("search-results");
  const toastRegion = document.getElementById("toast-region");

  // Strict HTML escaper used everywhere
  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Safe Python syntax highlighter: escapes HTML FIRST, then highlights single tokens
  function highlightPython(code) {
    const escaped = escapeHtml(code);
    const pattern =
      /(#[^\n]*|&quot;&quot;&quot;[\s\S]*?&quot;&quot;&quot;|&#39;&#39;&#39;[\s\S]*?&#39;&#39;&#39;|&quot;(?:\\.|[^&\\]|&(?!quot;))*?&quot;|&#39;(?:\\.|[^&\\]|&(?!#39;))*?&#39;|\b(?:def|class|return|import|from|as|if|elif|else|for|in|try|except|with|continue|break|pass|not|and|or|is|None|True|False|lambda|raise|any)\b|\b\d+(?:\.\d+)?\b)/g;

    return escaped.replace(pattern, (tok) => {
      if (tok.startsWith("#")) return `<span class="tok-com">${tok}</span>`;
      if (tok.startsWith("&quot;") || tok.startsWith("&#39;")) return `<span class="tok-str">${tok}</span>`;
      if (/^\d/.test(tok)) return `<span class="tok-num">${tok}</span>`;
      return `<span class="tok-kw">${tok}</span>`;
    });
  }

  function renderCodeBlock(title, code, copyId) {
    const lines = highlightPython(code).split("\n");
    const lineHtml = lines
      .map(
        (line, idx) =>
          `<div class="code-line"><span class="line-num">${idx + 1}</span><span class="line-text">${line || " "}</span></div>`
      )
      .join("");
    return `
      <div class="code-block-wrap">
        <div class="code-toolbar">
          <span>${escapeHtml(title)}</span>
          <button type="button" class="btn-copy" data-copy-target="${escapeHtml(copyId)}">Copy</button>
        </div>
        <div class="code-scroll"><pre class="code-pre" id="${escapeHtml(copyId)}">${lineHtml}</pre></div>
      </div>
    `;
  }

  // Persistence (localStorage with safe fallback)
  function defaultState() {
    return {
      masteredLessons: [],
      masteredCards: [],
      checklistDone: [],
      lastRoute: "overview"
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        masteredLessons: Array.isArray(parsed.masteredLessons) ? parsed.masteredLessons : [],
        masteredCards: Array.isArray(parsed.masteredCards) ? parsed.masteredCards : [],
        checklistDone: Array.isArray(parsed.checklistDone) ? parsed.checklistDone : [],
        lastRoute: typeof parsed.lastRoute === "string" ? parsed.lastRoute : "overview"
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota/restriction errors gracefully
    }
  }

  let state = loadState();
  let expandedModules = new Set(["m0", "m1"]);
  let timerInterval = null;
  let timerSeconds = 300;
  let arenaTab = "cards";
  let cardFilter = "all";
  let cardOrder = defenseData.cards.map((c) => c.id);
  let cardIdx = 0;
  let searchItems = [];
  let searchActiveIdx = 0;

  // Flat list of active lessons (auto-expands when M2-M6 become "complete")
  function getActiveLessons() {
    const out = [];
    for (const mod of modules) {
      if (mod.status === "complete") {
        for (const lesson of mod.lessons) {
          out.push({ mod, lesson });
        }
      }
    }
    return out;
  }

  function findLesson(lessonId) {
    const active = getActiveLessons();
    const idx = active.findIndex((item) => item.lesson.id === lessonId);
    if (idx === -1) return null;
    return {
      ...active[idx],
      prev: idx > 0 ? active[idx - 1] : null,
      next: idx < active.length - 1 ? active[idx + 1] : null
    };
  }

  function showToast(msg) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    toastRegion.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }

  function closeSidebar() {
    sidebarEl.classList.remove("open");
    sidebarBackdrop.hidden = true;
    sidebarToggle.setAttribute("aria-expanded", "false");
  }

  function toggleSidebar() {
    const isOpen = sidebarEl.classList.toggle("open");
    sidebarBackdrop.hidden = !isOpen;
    sidebarToggle.setAttribute("aria-expanded", String(isOpen));
  }

  // Update progress bar & sidebar navigation
  function renderSidebar(currentRoute) {
    const activeLessons = getActiveLessons();
    const masteredSet = new Set(state.masteredLessons);
    const doneCount = activeLessons.filter((x) => masteredSet.has(x.lesson.id)).length;
    const total = activeLessons.length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    progressCountEl.textContent = `${doneCount} / ${total}`;
    progressFillEl.style.width = `${pct}%`;
    progressWrapEl.setAttribute("aria-valuenow", String(pct));
    progressSubEl.textContent = `${pct}% mastered across active lessons`;

    const html = modules
      .map((mod) => {
        const isComplete = mod.status === "complete";
        const isOpen = expandedModules.has(mod.id);
        const modRouteActive = currentRoute === `module/${mod.id}`;

        if (!isComplete) {
          return `
            <div class="nav-module">
              <a href="#module/${escapeHtml(mod.id)}" class="nav-module-btn ${modRouteActive ? "active-stub" : ""}">
                <span class="nav-mod-left">
                  <span class="nav-mod-num">M${mod.number}</span>
                  <span class="nav-mod-title">${escapeHtml(mod.title)}</span>
                </span>
                <span class="nav-stub-pill">${mod.playgroundId ? "LAB" : "STUB"}</span>
              </a>
            </div>
          `;
        }

        const modDone = mod.lessons.filter((l) => masteredSet.has(l.id)).length;
        const lessonItems = mod.lessons
          .map((l) => {
            const done = masteredSet.has(l.id);
            const active = currentRoute === `lesson/${l.id}`;
            return `
              <li>
                <a href="#lesson/${escapeHtml(l.id)}" class="nav-lesson-link ${active ? "active" : ""}">
                  <span class="nav-check ${done ? "done" : ""}" aria-hidden="true">${done ? "✓" : ""}</span>
                  <span>${escapeHtml(l.title)}</span>
                </a>
              </li>
            `;
          })
          .join("");

        return `
          <div class="nav-module">
            <button type="button" class="nav-module-btn" data-toggle-mod="${escapeHtml(mod.id)}" aria-expanded="${isOpen}">
              <span class="nav-mod-left">
                <span class="nav-mod-num">M${mod.number}</span>
                <span class="nav-mod-title">${escapeHtml(mod.title)}</span>
              </span>
              <span class="nav-stub-pill">${modDone}/${mod.lessons.length}</span>
            </button>
            ${isOpen ? `<ul class="nav-lessons">${lessonItems}</ul>` : ""}
          </div>
        `;
      })
      .join("");

    sidebarNavEl.innerHTML = html;

    sidebarNavEl.querySelectorAll("[data-toggle-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleMod;
        if (expandedModules.has(id)) expandedModules.delete(id);
        else expandedModules.add(id);
        renderSidebar(currentRoute);
      });
    });

    sidebarNavEl.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => closeSidebar());
    });

    document.getElementById("nav-labs").classList.toggle("active", currentRoute.startsWith("labs"));
    document.getElementById("nav-defense").classList.toggle("active", currentRoute === "defense");
  }

  function renderDarijaBox(darija) {
    if (!darija) return "";
    return `
      <aside class="darija-box" dir="rtl" lang="ary" aria-label="Darija intuition">
        <p class="darija-title">${escapeHtml(darija.title || "الفكرة بالدارجة (Intuition)")}</p>
        <p class="darija-body">${escapeHtml(darija.body)}</p>
        ${darija.analogy ? `<p class="darija-analogy"><strong>تشبيه من الواقع:</strong> ${escapeHtml(darija.analogy)}</p>` : ""}
      </aside>
    `;
  }

  function renderFirstPrinciples(sections) {
    if (!sections || !sections.length) return "";
    return sections
      .map((sec) => {
        const paras = (sec.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join("");
        let tableHtml = "";
        if (sec.table) {
          const ths = sec.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
          const trs = sec.table.rows
            .map((r) => `<tr>${r.map((c) => `<td><code>${escapeHtml(c)}</code></td>`).join("")}</tr>`)
            .join("");
          tableHtml = `<div class="table-scroll"><table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
        }
        const diagHtml = sec.diagram
          ? `<pre class="pipeline-ascii"><code>${escapeHtml(sec.diagram)}</code></pre>`
          : "";
        return `<section class="fp-section"><h2>${escapeHtml(sec.heading)}</h2>${paras}${tableHtml}${diagHtml}</section>`;
      })
      .join("");
  }

  // Copy button binding
  function bindCopyButtons(root) {
    root.querySelectorAll("[data-copy-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.copyTarget);
        if (!target) return;
        const lines = Array.from(target.querySelectorAll(".line-text")).map((n) => n.textContent);
        const text = lines.join("\n");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            () => showToast("Code copied to clipboard"),
            () => fallbackCopy(text)
          );
        } else {
          fallbackCopy(text);
        }
      });
    });
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("Code copied to clipboard");
    } catch {
      showToast("Copy blocked by browser");
    }
    ta.remove();
  }

  // =========================================================================
  // Views
  // =========================================================================
  function renderOverview() {
    crumbEl.textContent = "Overview";
    const activeCount = getActiveLessons().length;
    const modCards = modules
      .map((mod) => {
        const target = mod.status === "complete" ? `#lesson/${mod.lessons[0].id}` : `#module/${mod.id}`;
        const badge =
          mod.status === "complete"
            ? `<span class="meta-chip meta-chip-ok">${mod.lessons.length} lessons · Complete</span>`
            : `<span class="meta-chip">${mod.playgroundId ? "Stub + Live Lab" : "Phase 2 Stub"}</span>`;
        return `
          <a href="${escapeHtml(target)}" class="module-row-card">
            <div class="module-row-top">
              <span class="meta-chip meta-chip-accent">M${mod.number} · ${escapeHtml(mod.sourceFile)}</span>
              ${badge}
            </div>
            <h3>${escapeHtml(mod.title)}</h3>
            <p>${escapeHtml(mod.summary)}</p>
          </a>
        `;
      })
      .join("");

    mainEl.innerHTML = `
      <header class="page-header">
        <div class="page-meta-row">
          <span class="meta-chip meta-chip-accent">42 / 1337 Pure-Python RAG</span>
          <span class="meta-chip">Zero-Build · Works on file://</span>
          <span class="meta-chip">${activeCount} Lessons · ${modules.length} Modules</span>
        </div>
        <h1 class="page-title">RAG Against the Machine</h1>
        <p class="page-subtitle">
          Every line of your reference codebase explained from absolute zero, backed by official Python and Pydantic v2 documentation, Moroccan Darija intuition boxes, four Python-parity interactive playgrounds, and a peer-defense trainer.
        </p>
        <div class="overview-actions">
          <a href="#lesson/m0-l1" class="btn-primary">Start Module 0</a>
          <a href="#labs" class="btn-ghost" style="height:38px;padding:0 14px;font-size:14px;">Open Interactive Labs</a>
          <a href="#defense" class="btn-ghost" style="height:38px;padding:0 14px;font-size:14px;">Enter Defense Arena</a>
        </div>
      </header>

      <h2 class="section-heading">Full Pipeline Map</h2>
      <pre class="pipeline-ascii"><code>OFFLINE:  data/raw/ (.py, .md, .txt)
            --&gt; [M1] src/scanner.py    (sorted rglob, relative EXCLUDED_DIRS, .as_posix, newline="")
            --&gt; [M2] src/chunker.py    (ast.parse, blank-line merge, sliding window, Golden Invariant)
            --&gt; [M3] src/tokenizer.py  (whole + snake/camel split, 36 stop-words, sub != whole)
            --&gt; [M4] src/indexer.py    (inverted index, FILENAME_BOOST=2, Lucene-style IDF -&gt; JSON)

ONLINE:   User query / RagDataset JSON
            --&gt; [M4] src/retriever.py  (Okapi BM25 k1=1.2 b=0.75, heapq.nlargest tie-break)
            --&gt; [M5] src/evaluator.py  (Span IoU &gt;= 0.05, Recall@1/3/5/10)
            --&gt; [M6] src/generator.py  (lazy torch/transformers, disk slice &lt;=6000, Qwen3 greedy)</code></pre>

      <h2 class="section-heading">Curriculum Modules</h2>
      <div class="module-list-grid">${modCards}</div>
    `;
  }

  function renderLesson(lessonId) {
    const found = findLesson(lessonId);
    if (!found) {
      renderOverview();
      return;
    }
    const { mod, lesson, prev, next } = found;
    expandedModules.add(mod.id);
    crumbEl.textContent = `M${mod.number} / ${lesson.title}`;
    const mastered = state.masteredLessons.includes(lesson.id);

    const paramsHtml = (lesson.docPane.params || [])
      .map((p) => `<li><code>${escapeHtml(p.name)}</code> — ${escapeHtml(p.desc)}</li>`)
      .join("");
    const docLinksHtml = (lesson.docPane.officialDocs || [])
      .map(
        (d) =>
          `<a class="doc-link-badge" href="${escapeHtml(d.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.label)} ↗</a>`
      )
      .join("");
    const whyHtml = (lesson.codePane.whyCallouts || [])
      .map((w) => {
        const cls =
          w.label === "WHAT BREAKS" ? "why-breaks" : w.label.startsWith("WINDOWS") ? "why-os" : "";
        return `<div class="why-item ${cls}"><span class="why-label">${escapeHtml(w.label)}:</span>${escapeHtml(w.text)}</div>`;
      })
      .join("");

    mainEl.innerHTML = `
      <header class="page-header">
        <div class="page-meta-row">
          <span class="meta-chip meta-chip-accent">Module ${mod.number} · ${escapeHtml(mod.title)}</span>
          <span class="meta-chip">${escapeHtml(lesson.codePane.filePath)} (${escapeHtml(lesson.codePane.lines)})</span>
        </div>
        <h1 class="page-title">${escapeHtml(lesson.title)}</h1>
        <p class="page-subtitle">${escapeHtml(lesson.subtitle)}</p>
      </header>

      ${renderDarijaBox(lesson.darija)}
      ${renderFirstPrinciples(lesson.firstPrinciples)}

      <div class="split-jump-tabs" role="tablist" aria-label="Split view pane switch">
        <button type="button" class="split-tab-btn active" data-pane-tab="doc">Official Docs</button>
        <button type="button" class="split-tab-btn" data-pane-tab="code">Reference Code</button>
      </div>

      <section class="split-view" id="split-view" data-active-pane="doc">
        <div class="pane-card pane-doc">
          <div class="pane-header">
            <span class="pane-header-label">Official Docs · <code>${escapeHtml(lesson.docPane.apiTitle)}</code></span>
          </div>
          <div class="pane-body">
            <div class="api-sig">${escapeHtml(lesson.docPane.signature)}</div>
            <ul class="param-list">${paramsHtml}</ul>
            ${renderCodeBlock("Python 3.12 Verified Mini Example", lesson.docPane.verifiedSnippet.code, "doc-snippet-code")}
            <pre class="terminal-out"><span class="terminal-label">Verified stdout (reference .venv Python 3.12.16)</span>${escapeHtml(lesson.docPane.verifiedSnippet.output)}</pre>
            <div class="doc-links">${docLinksHtml}</div>
          </div>
        </div>

        <div class="pane-card pane-code">
          <div class="pane-header">
            <span class="pane-header-label">Reference Code · <code>${escapeHtml(lesson.codePane.filePath)}</code></span>
            <span class="meta-chip">${escapeHtml(lesson.codePane.lines)}</span>
          </div>
          <div class="pane-body">
            ${renderCodeBlock(lesson.codePane.filePath, lesson.codePane.code, "ref-snippet-code")}
            <div class="why-list">${whyHtml}</div>
          </div>
        </div>
      </section>

      ${lesson.playgroundId ? `<div class="playground-mount" id="lesson-playground"></div>` : ""}

      <div class="defense-tip-bar">
        <strong>1337 Defense Takeaway:</strong> ${escapeHtml(lesson.defenseTip)}
      </div>

      <footer class="lesson-footer">
        <label class="mastery-toggle ${mastered ? "done" : ""}" id="mastery-label">
          <input type="checkbox" id="mastery-check" ${mastered ? "checked" : ""}>
          <span>${mastered ? "Lesson Mastered" : "Mark Lesson Mastered"}</span>
        </label>
        <div class="pager-row">
          ${prev ? `<a href="#lesson/${escapeHtml(prev.lesson.id)}" class="pager-btn"><span class="pager-dir">← Previous</span><span class="pager-title">${escapeHtml(prev.lesson.title)}</span></a>` : `<span></span>`}
          ${next ? `<a href="#lesson/${escapeHtml(next.lesson.id)}" class="pager-btn" style="text-align:right;margin-left:auto;"><span class="pager-dir">Next →</span><span class="pager-title">${escapeHtml(next.lesson.title)}</span></a>` : `<a href="#defense" class="pager-btn" style="text-align:right;margin-left:auto;"><span class="pager-dir">Next →</span><span class="pager-title">Practice Defense Arena</span></a>`}
        </div>
      </footer>
    `;

    bindCopyButtons(mainEl);

    // Mobile split tabs
    const splitEl = document.getElementById("split-view");
    mainEl.querySelectorAll("[data-pane-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        splitEl.dataset.activePane = btn.dataset.paneTab;
        mainEl.querySelectorAll("[data-pane-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    // Mount lesson playground if present
    if (lesson.playgroundId && playgrounds) {
      playgrounds.mount(lesson.playgroundId, document.getElementById("lesson-playground"), {
        focus: lesson.playgroundFocus || mod.playgroundFocus || null
      });
    }

    // Mastery checkbox
    const chk = document.getElementById("mastery-check");
    const lbl = document.getElementById("mastery-label");
    chk.addEventListener("change", () => {
      const idx = state.masteredLessons.indexOf(lesson.id);
      if (chk.checked && idx === -1) state.masteredLessons.push(lesson.id);
      else if (!chk.checked && idx !== -1) state.masteredLessons.splice(idx, 1);
      saveState();
      lbl.classList.toggle("done", chk.checked);
      lbl.querySelector("span").textContent = chk.checked ? "Lesson Mastered" : "Mark Lesson Mastered";
      renderSidebar(`lesson/${lesson.id}`);
      showToast(chk.checked ? "Marked mastered" : "Removed from mastered");
    });
  }

  function renderStubModule(modId) {
    const mod = modules.find((m) => m.id === modId);
    if (!mod) {
      renderOverview();
      return;
    }
    if (mod.status === "complete" && mod.lessons.length > 0) {
      renderLesson(mod.lessons[0].id);
      return;
    }
    crumbEl.textContent = `M${mod.number} / ${mod.title} (Stub)`;

    const roadmapHtml = (mod.stubRoadmap || [])
      .map(
        (item) => `
          <div class="roadmap-item">
            <h4>${escapeHtml(item.title)}</h4>
            <span class="meta-chip">${escapeHtml(item.file)}</span>
            <p>${escapeHtml(item.covers)}</p>
          </div>
        `
      )
      .join("");

    const docsHtml = (mod.stubDocs || [])
      .map(
        (d) =>
          `<a class="doc-link-badge" href="${escapeHtml(d.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.label)} ↗</a>`
      )
      .join("");

    mainEl.innerHTML = `
      <header class="page-header">
        <div class="page-meta-row">
          <span class="meta-chip meta-chip-accent">Module ${mod.number} · Phase 2 Stub</span>
          <span class="meta-chip">${escapeHtml(mod.sourceFile)}</span>
        </div>
        <h1 class="page-title">${escapeHtml(mod.title)}</h1>
        <p class="page-subtitle">${escapeHtml(mod.summary)}</p>
      </header>

      ${renderDarijaBox(mod.stubDarija)}

      ${mod.playgroundId ? `<h2 class="section-heading">Live Interactive Lab (Available Now)</h2><div class="playground-mount" id="stub-playground"></div>` : ""}

      <h2 class="section-heading">Phase 2 Lesson Roadmap</h2>
      <div class="roadmap-list">${roadmapHtml}</div>

      <h2 class="section-heading">Official References</h2>
      <div class="doc-links">${docsHtml}</div>
    `;

    if (mod.playgroundId && playgrounds) {
      playgrounds.mount(mod.playgroundId, document.getElementById("stub-playground"), {
        focus: mod.playgroundFocus || null
      });
    }
  }

  function renderLabs(selectedId) {
    crumbEl.textContent = "Interactive Labs";
    const list = playgrounds.list || [];
    const activeId = list.some((p) => p.id === selectedId) ? selectedId : list[0].id;

    const tabsHtml = list
      .map(
        (p) =>
          `<a href="#labs/${escapeHtml(p.id)}" class="btn-chip ${p.id === activeId ? "active" : ""}">${escapeHtml(p.module)}: ${escapeHtml(p.title)}</a>`
      )
      .join("");

    mainEl.innerHTML = `
      <header class="page-header">
        <div class="page-meta-row">
          <span class="meta-chip meta-chip-accent">4 Pure-JS Python-Parity Labs</span>
          <span class="meta-chip">Live updates · Offline</span>
        </div>
        <h1 class="page-title">Interactive Labs</h1>
        <p class="page-subtitle">Experiment directly with the exact indexing, chunking, tokenization, Okapi BM25, and Span IoU algorithms from the reference codebase.</p>
      </header>
      <div class="filter-row">${tabsHtml}</div>
      <div class="playground-mount" id="labs-mount"></div>
    `;

    playgrounds.mount(activeId, document.getElementById("labs-mount"));
  }

  function formatTimer(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function renderDefenseArena() {
    crumbEl.textContent = "Defense Arena";
    const cardsMastered = new Set(state.masteredCards);

    function getFilteredCards() {
      const byId = new Map(defenseData.cards.map((c) => [c.id, c]));
      return cardOrder
        .map((id) => byId.get(id))
        .filter((c) => {
          if (!c) return false;
          if (cardFilter === "all") return true;
          if (cardFilter === "unmastered") return !cardsMastered.has(c.id);
          if (cardFilter === "m2-6") return ["m2", "m3", "m4", "m5", "m6"].includes(c.module);
          return c.module === cardFilter;
        });
    }

    const filtered = getFilteredCards();
    if (cardIdx >= filtered.length) cardIdx = 0;
    const activeCard = filtered[cardIdx] || null;

    let tabBody = "";
    if (arenaTab === "cards") {
      const filters = [
        ["all", "All"],
        ["m0", "M0"],
        ["m1", "M1"],
        ["m2-6", "M2–M6"],
        ["unmastered", "Unmastered"]
      ];
      const filterHtml = filters
        .map(
          ([key, label]) =>
            `<button type="button" class="btn-chip ${cardFilter === key ? "active" : ""}" data-card-filter="${key}">${label}</button>`
        )
        .join("");

      if (!activeCard) {
        tabBody = `
          <div class="filter-row">${filterHtml}<button type="button" class="btn-chip" id="btn-shuffle">Shuffle</button></div>
          <div class="lab-card"><p style="margin:0;">Every card in this filter is mastered. Pick another filter or press All.</p></div>
        `;
      } else {
        const isDone = cardsMastered.has(activeCard.id);
        tabBody = `
          <div class="filter-row">
            ${filterHtml}
            <button type="button" class="btn-chip" id="btn-shuffle">Shuffle</button>
          </div>
          <div class="flashcard-stage">
            <div class="card-counter">
              <span>Card ${cardIdx + 1} / ${filtered.length} · ${escapeHtml(activeCard.module.toUpperCase())} (${escapeHtml(activeCard.tag)})</span>
              <span>Mastered: ${cardsMastered.size} / ${defenseData.cards.length}</span>
            </div>
            <div class="flip-scene">
              <div class="flip-card" id="flip-card" tabindex="0" role="button" aria-label="Flip flashcard">
                <div class="flip-face flip-front">
                  <span class="meta-chip meta-chip-accent" style="width:fit-content;">Question · Click or Space to flip</span>
                  <p class="flip-q">${escapeHtml(activeCard.question)}</p>
                  <span class="muted-note">Ref: <code>${escapeHtml(activeCard.ref)}</code></span>
                </div>
                <div class="flip-face flip-back">
                  <span class="meta-chip meta-chip-ok" style="width:fit-content;">Answer</span>
                  <p class="flip-a">${escapeHtml(activeCard.answer)}</p>
                  <span class="muted-note">Ref: <code>${escapeHtml(activeCard.ref)}</code></span>
                </div>
              </div>
            </div>
            <div class="flip-actions">
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn-ghost" id="btn-card-prev">← Prev</button>
                <button type="button" class="btn-ghost" id="btn-card-flip">Flip</button>
                <button type="button" class="btn-ghost" id="btn-card-next">Next →</button>
              </div>
              <button type="button" class="btn-primary" id="btn-card-master">
                ${isDone ? "✓ Got it (Review again)" : "Mark Got it"}
              </button>
            </div>
          </div>
        `;
      }
    } else {
      const doneSet = new Set(state.checklistDone);
      const timerClass = timerSeconds <= 30 ? "danger" : timerSeconds <= 60 ? "warn" : "";
      const listHtml = defenseData.checklist
        .map((item) => {
          const checked = doneSet.has(item.id);
          return `
            <label class="checklist-row ${checked ? "checked" : ""}">
              <input type="checkbox" data-check-id="${escapeHtml(item.id)}" ${checked ? "checked" : ""}>
              <div>
                <span class="checklist-time">${escapeHtml(item.time)}</span>
                <h4>${escapeHtml(item.title)}</h4>
                <p>${escapeHtml(item.detail)}</p>
              </div>
            </label>
          `;
        })
        .join("");

      tabBody = `
        <div class="timer-card">
          <div>
            <div class="stat-label">5-Minute Oral Defense Timer</div>
            <div class="timer-display ${timerClass}" id="timer-display">${formatTimer(timerSeconds)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-primary" id="timer-start">${timerInterval ? "Running..." : "Start"}</button>
            <button type="button" class="btn-ghost" id="timer-pause">Pause</button>
            <button type="button" class="btn-ghost" id="timer-reset">Reset 05:00</button>
          </div>
        </div>
        <div class="checklist-items">${listHtml}</div>
      `;
    }

    mainEl.innerHTML = `
      <header class="page-header">
        <div class="page-meta-row">
          <span class="meta-chip meta-chip-accent">1337 Peer Evaluation Prep</span>
          <span class="meta-chip">${defenseData.cards.length} Q&amp;A Cards</span>
        </div>
        <h1 class="page-title">Defense Arena</h1>
        <p class="page-subtitle">Drill the exact #1 defense questions from your codebase and rehearse the 5-minute oral walkthrough against a live timer.</p>
      </header>
      <div class="arena-tabs">
        <button type="button" class="btn-chip ${arenaTab === "cards" ? "active" : ""}" data-arena-tab="cards">Flip-Card Q&amp;A</button>
        <button type="button" class="btn-chip ${arenaTab === "checklist" ? "active" : ""}" data-arena-tab="checklist">5-Minute Walkthrough &amp; Timer</button>
      </div>
      ${tabBody}
    `;

    mainEl.querySelectorAll("[data-arena-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        arenaTab = btn.dataset.arenaTab;
        renderDefenseArena();
      });
    });

    if (arenaTab === "cards") {
      mainEl.querySelectorAll("[data-card-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          cardFilter = btn.dataset.cardFilter;
          cardIdx = 0;
          renderDefenseArena();
        });
      });

      const shuffleBtn = document.getElementById("btn-shuffle");
      if (shuffleBtn) {
        shuffleBtn.addEventListener("click", () => {
          for (let i = cardOrder.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cardOrder[i], cardOrder[j]] = [cardOrder[j], cardOrder[i]];
          }
          cardIdx = 0;
          renderDefenseArena();
          showToast("Cards shuffled");
        });
      }

      const flipCard = document.getElementById("flip-card");
      if (flipCard && activeCard) {
        const doFlip = () => flipCard.classList.toggle("is-flipped");
        flipCard.addEventListener("click", doFlip);
        flipCard.addEventListener("keydown", (ev) => {
          if (ev.key === " " || ev.key === "Enter") {
            ev.preventDefault();
            doFlip();
          }
        });
        document.getElementById("btn-card-flip").addEventListener("click", doFlip);
        document.getElementById("btn-card-prev").addEventListener("click", () => {
          cardIdx = (cardIdx - 1 + filtered.length) % filtered.length;
          renderDefenseArena();
        });
        document.getElementById("btn-card-next").addEventListener("click", () => {
          cardIdx = (cardIdx + 1) % filtered.length;
          renderDefenseArena();
        });
        document.getElementById("btn-card-master").addEventListener("click", () => {
          const idx = state.masteredCards.indexOf(activeCard.id);
          if (idx === -1) state.masteredCards.push(activeCard.id);
          else state.masteredCards.splice(idx, 1);
          saveState();
          renderDefenseArena();
        });
      }
    } else {
      const display = document.getElementById("timer-display");
      const syncTimerDisplay = () => {
        if (!display) return;
        display.textContent = formatTimer(timerSeconds);
        display.classList.toggle("warn", timerSeconds <= 60 && timerSeconds > 30);
        display.classList.toggle("danger", timerSeconds <= 30);
      };

      document.getElementById("timer-start").addEventListener("click", () => {
        if (timerInterval) return;
        timerInterval = window.setInterval(() => {
          if (timerSeconds > 0) {
            timerSeconds -= 1;
            syncTimerDisplay();
          } else {
            window.clearInterval(timerInterval);
            timerInterval = null;
            showToast("5:00 defense time reached!");
          }
        }, 1000);
        document.getElementById("timer-start").textContent = "Running...";
      });
      document.getElementById("timer-pause").addEventListener("click", () => {
        if (timerInterval) {
          window.clearInterval(timerInterval);
          timerInterval = null;
        }
        document.getElementById("timer-start").textContent = "Start";
      });
      document.getElementById("timer-reset").addEventListener("click", () => {
        if (timerInterval) {
          window.clearInterval(timerInterval);
          timerInterval = null;
        }
        timerSeconds = 300;
        syncTimerDisplay();
        document.getElementById("timer-start").textContent = "Start";
      });

      mainEl.querySelectorAll("[data-check-id]").forEach((chk) => {
        chk.addEventListener("change", () => {
          const id = chk.dataset.checkId;
          const idx = state.checklistDone.indexOf(id);
          if (chk.checked && idx === -1) state.checklistDone.push(id);
          else if (!chk.checked && idx !== -1) state.checklistDone.splice(idx, 1);
          saveState();
          chk.closest(".checklist-row").classList.toggle("checked", chk.checked);
        });
      });
    }
  }

  // =========================================================================
  // Instant Search (Ctrl+K)
  // =========================================================================
  function buildSearchIndex() {
    const entries = [];
    for (const mod of modules) {
      if (mod.status === "complete") {
        for (const l of mod.lessons) {
          entries.push({
            title: l.title,
            tag: `M${mod.number} Lesson`,
            snippet: l.subtitle,
            route: `lesson/${l.id}`,
            haystack: [
              l.title,
              l.subtitle,
              l.darija?.body || "",
              (l.firstPrinciples || [])
                .map((s) => [s.heading, ...(s.paragraphs || [])].join(" "))
                .join(" "),
              l.docPane?.apiTitle || "",
              l.codePane?.filePath || "",
              l.defenseTip || "",
              l.codePane?.code || ""
            ]
              .join(" ")
              .toLowerCase()
          });
        }
      } else {
        entries.push({
          title: `Module ${mod.number}: ${mod.title}`,
          tag: "Stub / Lab",
          snippet: mod.summary,
          route: `module/${mod.id}`,
          haystack: [mod.title, mod.sourceFile, mod.summary, mod.stubDarija?.body || ""]
            .join(" ")
            .toLowerCase()
        });
      }
    }
    for (const pg of playgrounds.list || []) {
      entries.push({
        title: pg.title,
        tag: `Lab · ${pg.module}`,
        snippet: pg.description,
        route: `labs/${pg.id}`,
        haystack: `${pg.title} ${pg.module} ${pg.description}`.toLowerCase()
      });
    }
    for (const card of defenseData.cards) {
      entries.push({
        title: card.question,
        tag: `Defense · ${card.module.toUpperCase()}`,
        snippet: card.answer,
        route: "defense",
        haystack: `${card.question} ${card.answer} ${card.tag} ${card.ref}`.toLowerCase()
      });
    }
    return entries;
  }

  const allSearchEntries = buildSearchIndex();

  function renderSearchResults(query) {
    const q = query.trim().toLowerCase();
    searchItems = q
      ? allSearchEntries.filter((e) => e.haystack.includes(q)).slice(0, 14)
      : allSearchEntries.slice(0, 10);
    searchActiveIdx = 0;

    if (!searchItems.length) {
      searchResultsEl.innerHTML = `<div class="search-empty">No matches for "${escapeHtml(query)}". Try: <code>newline</code>, <code>as_posix</code>, <code>BM25</code>, <code>IoU</code>.</div>`;
      return;
    }

    searchResultsEl.innerHTML = searchItems
      .map(
        (item, i) => `
          <button type="button" class="search-item ${i === searchActiveIdx ? "selected" : ""}" data-sidx="${i}" role="option">
            <div class="search-item-top">
              <span>${escapeHtml(item.title)}</span>
              <span class="search-item-tag">${escapeHtml(item.tag)}</span>
            </div>
            <div class="search-item-snippet">${escapeHtml(item.snippet)}</div>
          </button>
        `
      )
      .join("");

    searchResultsEl.querySelectorAll("[data-sidx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = searchItems[Number(btn.dataset.sidx)];
        closeSearch();
        if (chosen.route === "defense") arenaTab = "cards";
        window.location.hash = chosen.route;
      });
    });
  }

  function openSearch() {
    searchModal.hidden = false;
    searchInput.value = "";
    renderSearchResults("");
    searchInput.focus();
  }

  function closeSearch() {
    searchModal.hidden = true;
  }

  searchInput.addEventListener("input", () => renderSearchResults(searchInput.value));
  searchInput.addEventListener("keydown", (ev) => {
    if (!searchItems.length) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      searchActiveIdx = (searchActiveIdx + 1) % searchItems.length;
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      searchActiveIdx = (searchActiveIdx - 1 + searchItems.length) % searchItems.length;
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const chosen = searchItems[searchActiveIdx];
      closeSearch();
      if (chosen.route === "defense") arenaTab = "cards";
      window.location.hash = chosen.route;
      return;
    } else {
      return;
    }
    searchResultsEl.querySelectorAll(".search-item").forEach((el, i) => {
      el.classList.toggle("selected", i === searchActiveIdx);
    });
    const activeEl = searchResultsEl.querySelector(".search-item.selected");
    if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
  });

  document.getElementById("search-open").addEventListener("click", openSearch);
  document.getElementById("search-close").addEventListener("click", closeSearch);
  searchModal.addEventListener("click", (ev) => {
    if (ev.target === searchModal) closeSearch();
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      if (searchModal.hidden) openSearch();
      else closeSearch();
    } else if (ev.key === "Escape" && !searchModal.hidden) {
      closeSearch();
    }
  });

  // Export / Import JSON progress backup
  document.getElementById("btn-export").addEventListener("click", () => {
    const payload = {
      schema: STORAGE_KEY,
      exportedAt: new Date().toISOString(),
      ...state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `rag-hub-progress-${date}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Progress exported as JSON");
  });

  document.getElementById("input-import").addEventListener("change", (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!Array.isArray(data.masteredLessons)) {
          throw new Error("Missing masteredLessons array");
        }
        state = {
          masteredLessons: data.masteredLessons.filter((x) => typeof x === "string"),
          masteredCards: Array.isArray(data.masteredCards)
            ? data.masteredCards.filter((x) => typeof x === "string")
            : [],
          checklistDone: Array.isArray(data.checklistDone)
            ? data.checklistDone.filter((x) => typeof x === "string")
            : [],
          lastRoute: typeof data.lastRoute === "string" ? data.lastRoute : "overview"
        };
        saveState();
        route();
        showToast(`Imported ${state.masteredLessons.length} mastered lesson(s)`);
      } catch {
        showToast("Invalid progress JSON file");
      }
      ev.target.value = "";
    };
    reader.readAsText(file, "utf-8");
  });

  // Mobile sidebar toggles
  sidebarToggle.addEventListener("click", toggleSidebar);
  sidebarBackdrop.addEventListener("click", closeSidebar);

  // Hash Router
  function route() {
    const raw = (window.location.hash || "").replace(/^#/, "") || "overview";
    state.lastRoute = raw;
    saveState();

    if (raw.startsWith("lesson/")) {
      renderLesson(raw.slice("lesson/".length));
    } else if (raw.startsWith("module/")) {
      renderStubModule(raw.slice("module/".length));
    } else if (raw === "labs" || raw.startsWith("labs/")) {
      const pgId = raw.startsWith("labs/") ? raw.slice("labs/".length) : null;
      renderLabs(pgId);
    } else if (raw === "defense") {
      renderDefenseArena();
    } else {
      renderOverview();
    }

    renderSidebar(raw);
    window.scrollTo({ top: 0 });
  }

  window.addEventListener("hashchange", route);
  route();
})();
