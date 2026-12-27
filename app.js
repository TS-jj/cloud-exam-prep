/* 云计算备考室 · 主逻辑 */
(function () {
  "use strict";
  const BANK = window.__BANK__;
  const TYPE_ORDER = ["single", "judge", "short", "draw", "entry"];
  const TYPE_LABEL = BANK.meta.typeLabels;
  const STORE_KEY = "cloud_exam_prep_v1";
  const SELF_TYPES = ["short", "draw", "entry"];
  const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥"];

  // ---------- 基础工具 ----------
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function nl2br(s) { return esc(s).replace(/\r?\n/g, "<br>"); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function tsStr(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function durStr(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  function typeTag(type) {
    return `<span class="tag tag-${type}">${TYPE_LABEL[type] || type}</span>`;
  }
  function sourceTag(q) {
    return `${esc(q.source)}${q.num ? " · 第" + q.num + "题" : ""}${q.sourceFile ? " · " + esc(q.sourceFile) : ""}`;
  }
  function isSelf(q) { return SELF_TYPES.indexOf(q.type) >= 0; }

  // ---------- 状态 ----------
  function defaultState() {
    return {
      customQuestions: [], deletedIds: [], favorites: [], wrongIds: [], wrongCounts: {},
      progress: {}, sessions: [], activeSession: null, themePref: "auto",
    };
  }
  function loadState() {
    let s = defaultState();
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        for (const k of Object.keys(s)) if (p[k] !== undefined) s[k] = p[k];
      }
    } catch (e) { console.warn("读取本地进度失败", e); }
    return s;
  }
  let state = loadState();
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      const el = $("#save-status");
      if (el) el.textContent = "已保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch (e) { toast("本地存储写入失败，进度可能未保存", "err"); }
  }
  function toast(msg, kind) {
    const stack = $("#toast-stack");
    if (!stack) return;
    const d = document.createElement("div");
    d.className = "toast" + (kind === "err" ? " toast-err" : "");
    d.textContent = msg;
    stack.appendChild(d);
    setTimeout(() => { d.style.opacity = "0"; setTimeout(() => d.remove(), 260); }, 2600);
  }

  function allQuestions() {
    const override = {};
    for (const q of state.customQuestions) override[q.id] = q;
    const list = BANK.questions.filter((q) => state.deletedIds.indexOf(q.id) < 0).map((q) => override[q.id] || q);
    const seen = new Set(list.map((q) => q.id));
    for (const q of state.customQuestions) if (!seen.has(q.id)) list.push(q);
    return list;
  }
  function getQ(id) { return allQuestions().find((q) => q.id === id) || null; }
  function isFav(id) { return state.favorites.indexOf(id) >= 0; }
  function isWrong(id) { return state.wrongIds.indexOf(id) >= 0; }
  function prog(id) { return state.progress[id] || null; }
  function statOverview() {
    const qs = allQuestions();
    let answered = 0, autoAttempts = 0, autoCorrect = 0, selfAttempts = 0, selfCorrect = 0;
    for (const q of qs) {
      const p = prog(q.id);
      if (!p || !p.attempts) continue;
      answered++;
      if (isSelf(q)) {
        selfAttempts += p.attempts;
        if (p.lastLevel === "correct") selfCorrect++;
      } else {
        autoAttempts += p.attempts;
        autoCorrect += p.correct || 0;
      }
    }
    return {
      total: qs.length, answered: answered,
      accuracy: autoAttempts ? Math.round(autoCorrect / autoAttempts * 100) : null,
      autoAttempts, autoCorrect, selfAttempts,
      wrong: state.wrongIds.filter((id) => getQ(id)).length,
      fav: state.favorites.filter((id) => getQ(id)).length,
    };
  }
  function hasAnswer(q, ans) {
    if (ans == null) return false;
    if (typeof ans === "string") return ans.trim().length > 0;
    if (Array.isArray(ans)) return ans.some((x) => String(x == null ? "" : x).trim().length > 0);
    if (typeof ans === "object") return !!(ans.text && String(ans.text).trim()) || !!ans.image;
    return false;
  }
  function answerText(q, ans) {
    if (!hasAnswer(q, ans)) return "未作答";
    if (q.type === "single" || q.type === "judge") return String(ans);
    if (Array.isArray(ans)) return ans.map((x, i) => `(${CIRCLED[i] || i + 1}) ${String(x || "—")}`).join("\n");
    if (typeof ans === "object") {
      const parts = [];
      if (ans.text && ans.text.trim()) parts.push(ans.text.trim());
      if (ans.image) parts.push("[手绘图 / 上传图片]");
      return parts.join("\n") || "未作答";
    }
    return String(ans);
  }
  function gradeAuto(q, ans) {
    if (isSelf(q)) return null;
    if (!hasAnswer(q, ans)) return false;
    return String(ans).trim() === String(q.answer || "").trim();
  }
  function outcomeOf(q, sess) {
    if (isSelf(q)) return sess.selfEval[q.id] || null;
    if (sess.scored[q.id]) return gradeAuto(q, sess.answers[q.id]) ? "correct" : "wrong";
    return null;
  }
  function recordOutcome(qid, level) {
    if (!level) return;
    const p = state.progress[qid] || { attempts: 0, correct: 0, lastLevel: null, lastAt: 0 };
    p.attempts++;
    if (level === "correct") p.correct++;
    p.lastLevel = level;
    p.lastAt = Date.now();
    state.progress[qid] = p;
    if (level === "correct") {
      state.wrongIds = state.wrongIds.filter((x) => x !== qid);
    } else {
      if (!state.wrongIds.includes(qid)) state.wrongIds.push(qid);
      state.wrongCounts[qid] = (state.wrongCounts[qid] || 0) + 1;
    }
    save();
  }

  // ---------- 视图导航 ----------
  const ui = {
    view: "home",
    practiceCfg: { types: TYPE_ORDER.slice(), count: 10, onlyUnseen: true },
    examCfg: { types: TYPE_ORDER.slice(), count: 20, onlyUnseen: false, limitMin: 30 },
    bankFilter: { q: "", type: "", source: "", status: "", limit: 60 },
    reportTab: "wrong",
    drawerOpen: false,
  };
  const TITLES = {
    home: ["总览", "四份单元测试 · 离线可用"],
    practice: ["练习", "按题型抽题 · 逐题核对答案与解析"],
    exam: ["考试", "限时模考 · 交卷后统一判分"],
    bank: ["题库", "浏览、检索与维护全部题目"],
    wrong: ["错题本", "答错或自评未完全掌握的题目"],
    fav: ["收藏", "标记用于考前回看的题目"],
    history: ["作答记录", "练习与考试历史"],
    session: ["作答中", ""],
    report: ["考试报告", "交卷后的判分与解析"],
  };

  function switchView(view) {
    ui.view = view;
    render();
    window.scrollTo({ top: 0, behavior: "auto" });
    $("#sidebar").classList.remove("open");
    $("#drawer-backdrop").hidden = true;
    ui.drawerOpen = false;
  }
  function isNightTime() { const h = new Date().getHours(); return h >= 18 || h < 6; }
  function resolveTheme() { return state.themePref === "auto" ? (isNightTime() ? "dark" : "light") : state.themePref; }
  function applyTheme() {
    const resolved = resolveTheme();
    if (document.documentElement.dataset.theme !== resolved) document.documentElement.dataset.theme = resolved;
    $$(".theme-opt").forEach((btn) => {
      const on = btn.dataset.pref === state.themePref;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const autoBtn = $('.theme-opt[data-pref="auto"]');
    if (autoBtn) autoBtn.title = `按本地时间 18:00—06:00 自动切换（当前${isNightTime() ? "夜间" : "日间"}）`;
  }
  function setThemePref(pref) {
    if (!["auto", "light", "dark"].includes(pref)) return;
    state.themePref = pref;
    save();
    applyTheme();
    if (pref === "auto") toast(`已恢复自动切换，当前为${isNightTime() ? "夜间" : "日间"}模式`);
    else toast(pref === "dark" ? "已切换为夜间模式" : "已切换为日间模式");
  }
  setInterval(() => {
    if (state.themePref === "auto" && document.documentElement.dataset.theme !== resolveTheme()) applyTheme();
  }, 30000);

  function updateChrome() {
    applyTheme();
    let info = TITLES[ui.view] || ["", ""];
    if (ui.view === "report") {
      const isExam = !ui.reportSession || ui.reportSession.mode === "exam";
      info = isExam ? ["考试报告", "交卷后的判分与解析"] : ["练习报告", "本轮已提交作答的判分与解析"];
    }
    $("#topbar-title").textContent = info[0];
    $("#topbar-crumb").textContent = ui.view === "session" && state.activeSession
      ? (state.activeSession.mode === "exam" ? "考试进行中 · 作答自动保存" : "练习进行中 · 作答自动保存")
      : info[1];
    const activeNav = ui.view === "session"
      ? (state.activeSession && state.activeSession.mode === "practice" ? "practice" : "exam")
      : ui.view === "report"
        ? ((ui.reportSession || state.sessions[0] || {}).mode === "practice" ? "practice" : "exam")
        : ui.view;
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === activeNav));
    $("#nav-bank-count").textContent = allQuestions().length;
    $("#nav-wrong-count").textContent = state.wrongIds.filter((id) => getQ(id)).length;
    $("#nav-fav-count").textContent = state.favorites.filter((id) => getQ(id)).length;
    const st = statOverview();
    $("#nav-practice-count").textContent = Math.max(0, st.total - st.answered);
  }
  function render() {
    updateChrome();
    const root = $("#view-root");
    if (ui.view === "home") root.innerHTML = viewHome();
    else if (ui.view === "practice") root.innerHTML = viewConfig("practice");
    else if (ui.view === "exam") root.innerHTML = viewConfig("exam");
    else if (ui.view === "session") { root.innerHTML = viewSession(); if (state.activeSession) initSessionDynamic(); }
    else if (ui.view === "report") root.innerHTML = viewReport();
    else if (ui.view === "bank" || ui.view === "wrong" || ui.view === "fav") root.innerHTML = window.App.renderBank ? window.App.renderBank() : "";
    else if (ui.view === "history") root.innerHTML = window.App.renderHistory ? window.App.renderHistory() : "";
  }

  // ---------- 首页 ----------
  function viewHome() {
    const qs = allQuestions();
    const st = statOverview();
    const sess = state.activeSession;
    let html = "";
    if (sess) {
      html += `<div class="notice notice-warn" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <span>有一轮${sess.mode === "exam" ? "考试" : "练习"}尚未结束，已作答 ${Object.keys(sess.answers).filter((k) => hasAnswer(getQ(k) || { type: "single" }, sess.answers[k])).length} / ${sess.questionIds.length} 题。</span>
        <button class="btn btn-sm btn-primary" data-act="resume-session" type="button">继续作答</button>
      </div>`;
    }
    html += `<div class="page-head"><h2>四份单元测试，按卷复习</h2>
      <p class="page-desc">题目、选项、参考答案与原卷解析均来自「单元测试.pdf」至「单元测试4.pdf」。原卷未写解析的题目标注为「暂无解析」，不做补写。</p></div>`;

    html += `<div class="arch-grid">`;
    for (const key of ["u1", "u2", "u3", "u4"]) {
      const m = BANK.meta.sources[key];
      const sub = qs.filter((q) => q.source === m.label);
      const done = sub.filter((q) => prog(q.id) && prog(q.id).attempts > 0).length;
      const pct = sub.length ? Math.round(done / sub.length * 100) : 0;
      const cnt = {};
      for (const q of sub) cnt[q.type] = (cnt[q.type] || 0) + 1;
      const typeSummary = TYPE_ORDER.filter((t) => cnt[t]).map((t) => `${TYPE_LABEL[t]} ${cnt[t]}`).join(" · ");
      html += `<div class="arch-card">
        <div class="arch-code">${esc(m.label)} · ${esc(m.range)}</div>
        <h3 class="arch-title">${esc(m.title)}</h3>
        <p class="arch-meta">${esc(m.file)}<br>${esc(typeSummary)}</p>
        <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
        <div class="arch-foot"><span class="mono">${done} / ${sub.length} 已作答</span><span class="mono">${pct}%</span></div>
        <div><button class="btn btn-sm" data-act="filter-source" data-source="${esc(m.label)}" type="button">查看本卷</button></div>
      </div>`;
    }
    html += `</div>`;

    html += `<h3 class="section-title">复习进度</h3>
      <div class="stat-row">
        <div class="stat-box"><div class="stat-num mono">${st.answered} / ${st.total}</div><div class="stat-label">已作答题数</div></div>
        <div class="stat-box"><div class="stat-num mono">${st.accuracy == null ? "—" : st.accuracy + "%"}</div><div class="stat-label">客观题正确率${st.autoAttempts ? "（" + st.autoCorrect + "/" + st.autoAttempts + " 次）" : ""}</div></div>
        <div class="stat-box"><div class="stat-num mono">${st.wrong}</div><div class="stat-label">错题本</div></div>
        <div class="stat-box"><div class="stat-num mono">${st.fav}</div><div class="stat-label">收藏</div></div>
      </div>`;

    html += `<h3 class="section-title">开始复习</h3>
      <div class="quick-grid">
        <div class="quick-card"><h3>按题型练习</h3><p>挑题型、定题量，先练单选和判断，再啃简答与代码补全。提交即看答案和原卷解析。</p><div class="quick-actions"><button class="btn btn-primary btn-sm" data-act="go" data-view="practice" type="button">进入练习</button></div></div>
        <div class="quick-card"><h3>限时模考</h3><p>从全部题型抽卷，可选 10—60 分钟倒计时。交卷后统一判分，集中回看错题与解析。</p><div class="quick-actions"><button class="btn btn-sm" data-act="go" data-view="exam" type="button">进入考试</button></div></div>
        <div class="quick-card"><h3>翻看错题</h3><p>客观题答错、主观题自评「部分掌握」或「未掌握」都会进入错题本，随时重练。</p><div class="quick-actions"><button class="btn btn-sm" data-act="go" data-view="wrong" type="button">打开错题本</button></div></div>
      </div>`;

    if (state.sessions.length) {
      html += `<h3 class="section-title">最近作答</h3><div class="card" style="padding:6px 18px"><table class="history-table"><thead><tr><th>时间</th><th>方式</th><th>题量</th><th>客观题正确</th><th>用时</th></tr></thead><tbody>`;
      for (const s of state.sessions.slice(0, 4)) {
        html += `<tr><td class="mono">${tsStr(s.finishedAt || s.startedAt)}</td><td>${s.mode === "exam" ? "考试" : "练习"}</td><td class="mono">${s.total}</td><td class="mono">${s.autoCorrect} / ${s.autoTotal}${s.autoTotal ? "（" + Math.round(s.autoCorrect / s.autoTotal * 100) + "%）" : ""}</td><td class="mono">${durStr(s.durationSec || 0)}</td></tr>`;
      }
      html += `</tbody></table></div>`;
    }
    return html;
  }

  // ---------- 抽题配置 ----------
  function configPool(mode) {
    const cfg = mode === "practice" ? ui.practiceCfg : ui.examCfg;
    return allQuestions().filter((q) => cfg.types.includes(q.type) && (!cfg.onlyUnseen || !prog(q.id) || !prog(q.id).attempts));
  }
  function configDynamicHtml(mode) {
    const cfg = mode === "practice" ? ui.practiceCfg : ui.examCfg;
    const qs = allQuestions();
    const pool = configPool(mode);
    const noteHtml = `<div class="form-hint">已选择了 ${cfg.types.length} 种题型，共 ${qs.filter((q) => cfg.types.includes(q.type)).length} 道可用题目；当前条件下最多可抽 ${pool.length} 道。</div>`;
    let notices = "";
    if (pool.length === 0 && cfg.types.length) {
      notices += `<div class="notice notice-warn">当前筛选条件下没有可抽的题目。请勾选更多题型，或关闭「只抽尚未作答过的题」。</div>`;
    } else if (pool.length < cfg.count && cfg.types.length) {
      notices += `<div class="notice notice-warn">可抽题目只有 ${pool.length} 道，少于设置的 ${cfg.count} 道。可以调小数量、调整筛选条件，或重置作答进度后重新抽题。
        <div style="margin-top:10px"><button class="btn btn-sm" data-act="reset-progress" type="button">重置作答进度</button></div></div>`;
    }
    if (cfg.types.length === 0) notices += `<div class="notice notice-err">请至少选择题型。</div>`;
    return `<div id="cfg-hint-wrap">${noteHtml}</div><div id="cfg-notices">${notices}</div>
      <div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap">
      <button class="btn btn-primary btn-lg" data-act="start-session" data-mode="${mode}" type="button" ${pool.length === 0 || cfg.types.length === 0 ? "disabled" : ""}>${mode === "practice" ? "开始练习" : "开始考试"}</button>
      <span class="form-hint" style="align-self:center">抽题不重复，作答即时保存在本机</span>
    </div>`;
  }
  function viewConfig(mode) {
    const cfg = mode === "practice" ? ui.practiceCfg : ui.examCfg;
    const qs = allQuestions();
    const avail = {};
    for (const t of TYPE_ORDER) avail[t] = qs.filter((q) => q.type === t).length;
    const unseenTotal = qs.filter((q) => !prog(q.id) || !prog(q.id).attempts).length;

    let html = `<div class="page-head"><h2>${mode === "practice" ? "练习 · 抽题设置" : "考试 · 组卷设置"}</h2>
      <p class="page-desc">${mode === "practice" ? "按题型随机抽题，同一轮内不重复；提交每题后即可查看参考答案与原卷解析。" : "交卷前不显示答案，交卷后统一判分并汇总错题；主观题需自行对照参考答案评分。"}</p></div>`;
    html += `<div class="card" style="max-width:780px"><div class="form-grid">
      <div class="form-field full"><div class="form-label">选择题型</div>
        <div class="chip-group">`;
    for (const t of TYPE_ORDER) {
      html += `<label class="chip-check"><input type="checkbox" data-cfg-type="${t}" ${cfg.types.includes(t) ? "checked" : ""}><span>${TYPE_LABEL[t]} <i class="sub-n">${avail[t]}</i></span></label>`;
    }
    html += `</div></div>`;

    html += `<div class="form-field"><label class="form-label" for="cfg-count">抽题数量</label>
      <input class="input mono" id="cfg-count" type="number" min="1" max="300" value="${cfg.count}"></div>`;

    if (mode === "exam") {
      html += `<div class="form-field"><label class="form-label" for="cfg-limit">考试限时</label>
        <select class="select" id="cfg-limit">
          <option value="0" ${cfg.limitMin === 0 ? "selected" : ""}>不限时</option>
          ${[10, 20, 30, 45, 60].map((m) => `<option value="${m}" ${cfg.limitMin === m ? "selected" : ""}>${m} 分钟</option>`).join("")}
        </select><div class="form-hint">到时自动交卷并判分</div></div>`;
    }

    html += `<div class="form-field full"><label class="chip-check"><input type="checkbox" id="cfg-only-unseen" ${cfg.onlyUnseen ? "checked" : ""}>
      <span>只抽尚未作答过的题</span></label>
      <div class="form-hint">全部题库中还有 ${unseenTotal} 道没做过；关闭后可重复练习真题。</div></div>`;
    html += `</div><div id="cfg-dynamic">${configDynamicHtml(mode)}</div></div>`;
    return html;
  }

  // ---------- 会话 ----------
  function startSession(mode) {
    const cfg = mode === "practice" ? ui.practiceCfg : ui.examCfg;
    if (!cfg.types.length) { toast("请至少选择一种题型"); return; }
    const qs = allQuestions().filter((q) => cfg.types.includes(q.type) && (!cfg.onlyUnseen || !prog(q.id) || !prog(q.id).attempts));
    if (!qs.length) { toast("没有符合条件的题目"); return; }
    const picked = shuffle(qs).slice(0, Math.min(cfg.count, qs.length)).map((q) => q.id);
    state.activeSession = {
      id: "s-" + Date.now(), mode: mode, questionIds: picked,
      answers: {}, selfEval: {}, scored: {}, revealed: {}, current: 0,
      startedAt: Date.now(), finishedAt: null,
      limitSec: mode === "exam" ? (cfg.limitMin || 0) * 60 : 0,
      submitted: false,
      configSnapshot: { types: cfg.types.slice(), count: cfg.count, onlyUnseen: cfg.onlyUnseen },
    };
    save(true);
    ui.view = "session";
    render();
    window.scrollTo({ top: 0 });
  }
  function resumeSession() {
    if (!state.activeSession) return;
    ui.view = state.activeSession.submitted ? "report" : "session";
    render();
    window.scrollTo({ top: 0 });
  }
  function finishSession(reason) {
    const sess = state.activeSession;
    if (!sess || sess.finishedAt) return;
    const now = Date.now();
    // 考试交卷时统一判分；练习中已逐题计分，仅补齐已作答但未提交的题
    let autoTotal = 0, autoCorrect = 0, selfTotal = 0, selfCorrect = 0;
    for (const qid of sess.questionIds) {
      const q = getQ(qid);
      if (!q) continue;
      if (isSelf(q)) {
        // 主观题仅统计已自评的题；未自评不进统计也不进错题本
        if (sess.selfEval[qid]) {
          selfTotal++;
          if (sess.selfEval[qid] === "correct") selfCorrect++;
          if (!sess.scored[qid]) {
            recordOutcome(qid, sess.selfEval[qid]);
            sess.scored[qid] = true;
          }
        }
      } else {
        const ans = sess.answers[qid];
        if (hasAnswer(q, ans) && !sess.scored[qid]) {
          const ok = gradeAuto(q, ans);
          recordOutcome(qid, ok ? "correct" : "wrong");
          sess.scored[qid] = true;
        }
        // 考试按全部客观题判分（未作答计错）；练习只统计已提交作答的题
        if (sess.mode === "exam" || sess.scored[qid]) {
          autoTotal++;
          if (sess.scored[qid] && gradeAuto(q, ans)) autoCorrect++;
        }
      }
    }
    sess.finishedAt = now;
    sess.submitted = true;
    sess.autoTotal = autoTotal;
    sess.autoCorrect = autoCorrect;
    sess.selfTotal = selfTotal;
    sess.selfCorrect = selfCorrect;
    sess.score = autoCorrect + selfCorrect;
    sess.endReason = reason || "manual";
    const summary = {
      id: sess.id, mode: sess.mode, startedAt: sess.startedAt, finishedAt: sess.finishedAt,
      total: sess.questionIds.length, autoTotal, autoCorrect, selfTotal, selfCorrect,
      score: sess.score, durationSec: Math.round((now - sess.startedAt) / 1000),
      endReason: sess.endReason, questionIds: sess.questionIds.slice(),
      answers: JSON.parse(JSON.stringify(sess.answers)),
      selfEval: JSON.parse(JSON.stringify(sess.selfEval)),
    };
    state.sessions.unshift(summary);
    if (state.sessions.length > 60) state.sessions.length = 60;
    state.activeSession = null;
    save(true);
    ui.view = "report";
    ui.reportSession = summary;
    ui.reportTab = "wrong";
    render();
    window.scrollTo({ top: 0 });
  }
  function abandonSession() {
    if (!state.activeSession) return;
    state.activeSession = null;
    save(true);
    switchView("home");
    toast("已退出本轮，已提交的作答仍保留在进度中");
  }

  function viewSession() {
    const sess = state.activeSession;
    if (!sess) return `<div class="empty-state"><h3>没有进行中的作答</h3><p>先到练习或考试页抽题开始。</p><div class="empty-actions"><button class="btn btn-primary" data-act="go" data-view="practice" type="button">去练习</button></div></div>`;
    const idx = Math.min(sess.current, sess.questionIds.length - 1);
    const q = getQ(sess.questionIds[idx]);
    if (!q) return `<div class="empty-state"><h3>本题已不在题库中</h3><p>可能已被删除，请退出本轮。</p></div>`;
    const unanswered = sess.questionIds.filter((qid) => !hasAnswer(q, sess.answers[qid])).length;
    const answered = sess.questionIds.length - unanswered;
    const limit = sess.limitSec > 0 ? `<span class="timer-box" id="timer-box">${durStr(Math.max(0, sess.limitSec - Math.floor((Date.now() - sess.startedAt) / 1000)))}</span>` : "";
    let html = `<div class="session-bar">
      <div class="session-bar-left">
        <span class="tag tag-accent">${sess.mode === "exam" ? "考试" : "练习"}</span>
        <span class="mono" style="font-size:13px;color:var(--ink-2)">已答 ${answered} / ${sess.questionIds.length}</span>
        ${limit}
      </div>
      <div class="session-bar-right">
        <button class="btn btn-sm" data-act="toggle-sheet" type="button">答题卡</button>
        ${sess.mode === "exam"
          ? `<button class="btn btn-sm btn-primary" data-act="confirm-submit" type="button">交卷并判分</button>`
          : `<button class="btn btn-sm" data-act="finish-practice" type="button">结束本轮</button>`}
        <button class="btn btn-sm btn-danger-ghost" data-act="abandon" type="button">退出</button>
      </div>
    </div>`;
    html += `<div class="session-layout"><div>
      ${renderQuestionCard(q, sess, idx)}
      <div class="q-nav-bar">
        <button class="btn btn-sm" data-act="prev" type="button" ${idx === 0 ? "disabled" : ""}>上一题</button>
        <span class="q-nav-center">第 ${idx + 1} / ${sess.questionIds.length} 题</span>
        <button class="btn btn-sm" data-act="next" type="button" ${idx === sess.questionIds.length - 1 ? "disabled" : ""}>下一题</button>
      </div>
    </div>
    <aside class="answer-sheet" id="answer-sheet"><div class="sheet-body">
      <h4 class="sheet-title"><span>答题卡</span><span class="mono" style="font-size:12px;color:var(--ink-3)">${answered}/${sess.questionIds.length}</span></h4>
      <div class="sheet-legend">
        <span class="legend-item"><i class="swatch done"></i>已答</span>
        ${sess.mode === "exam" ? "" : `<span class="legend-item"><i class="swatch ok"></i>正确</span><span class="legend-item"><i class="swatch wrong"></i>错误</span><span class="legend-item"><i class="swatch partial"></i>部分</span>`}
      </div>
      <div class="sheet-grid">${sess.questionIds.map((qid, i) => {
        const qq = getQ(qid);
        const answeredQ = hasAnswer(qq, sess.answers[qid]);
        const out = outcomeOf(qq, sess);
        let cls = "";
        if (out === "correct") cls = "st-ok";
        else if (out === "wrong") cls = "st-wrong";
        else if (out === "partial") cls = "st-partial";
        else if (answeredQ) cls = "st-done";
        return `<button class="sheet-cell ${cls} ${i === idx ? "current" : ""}" data-act="jump" data-idx="${i}" type="button">${i + 1}</button>`;
      }).join("")}</div>
      <div class="sheet-summary" style="margin-top:14px">${sess.mode === "exam" ? "交卷前可自由修改答案，交卷后统一判分。" : "提交后即显示参考答案与解析，并记录进度。"}</div>
    </div></aside></div>`;
    return html;
  }

  function renderQuestionCard(q, sess, idx) {
    const ans = sess.answers[q.id];
    const revealed = sess.mode === "practice" && !!sess.revealed[q.id];
    const out = outcomeOf(q, sess);
    let html = `<article class="q-card" id="q-card">
      <div class="q-meta-row">
        <div class="q-source-tag">${sourceTag(q)} ${typeTag(q.type)}</div>
        <div class="q-actions">
          <button class="icon-btn ${isFav(q.id) ? "active" : ""}" data-act="fav" data-id="${esc(q.id)}" type="button" title="${isFav(q.id) ? "取消收藏" : "收藏本题"}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3z"/></svg>
          </button>
        </div>
      </div>
      <div class="q-stem">${nl2br(q.stem)}</div>`;

    if (q.code) html += `<pre class="code-pre">${esc(q.code)}</pre>`;

    if (q.type === "single") {
      html += `<div class="options-list">${q.options.map((opt, i) => {
        const k = "ABCD"[i] || String(i + 1);
        const picked = ans === k;
        let cls = "opt-row" + (picked ? " selected" : "");
        let flag = "";
        if (revealed) {
          cls = "opt-row" + (q.answer === k ? " correct" : (picked && q.answer !== k ? " wrong-pick" : ""));
          if (q.answer === k) flag = `<span class="opt-flag">正确答案</span>`;
          else if (picked) flag = `<span class="opt-flag">你的选择</span>`;
        }
        return `<button class="${cls}" data-act="pick" data-val="${k}" type="button" ${revealed ? "disabled" : ""}>
          <span class="opt-key">${k}</span><span class="opt-text">${esc(opt)}</span>${flag}</button>`;
      }).join("")}</div>`;
    } else if (q.type === "judge") {
      html += `<div class="judge-grid">${["对", "错"].map((k) => {
        const picked = ans === k;
        let cls = "opt-row" + (picked ? " selected" : "");
        let flag = "";
        if (revealed) {
          cls = "opt-row" + (q.answer === k ? " correct" : (picked && q.answer !== k ? " wrong-pick" : ""));
          if (q.answer === k) flag = `<span class="opt-flag">正确答案</span>`;
          else if (picked) flag = `<span class="opt-flag">你的选择</span>`;
        }
        return `<button class="${cls}" data-act="pick" data-val="${k}" type="button" ${revealed ? "disabled" : ""}>
          <span class="opt-key">${k}</span><span class="opt-text">${k === "对" ? "表述正确" : "表述错误"}</span>${flag}</button>`;
      }).join("")}</div>`;
    } else if (q.type === "entry" && Array.isArray(q.blanks)) {
      const vals = Array.isArray(ans) ? ans : [];
      html += `<div class="answer-box"><div class="form-label" style="margin-bottom:8px">按编号填写空缺内容</div><div class="entry-inputs">`;
      q.blanks.forEach((_, i) => {
        let cls = "entry-field";
        if (revealed) cls += vals[i] && vals[i].trim() === q.blanks[i] ? " match-ok" : " match-no";
        html += `<div class="${cls}"><label class="entry-label">${CIRCLED[i] || "(" + (i + 1) + ")"}</label>
          <input class="input mono entry-ans" data-blank="${i}" value="${esc(vals[i] || "")}" placeholder="填写第 ${i + 1} 空" ${revealed ? "disabled" : ""}></div>`;
      });
      html += `</div></div>`;
    } else if (q.type === "draw" || q.type === "short" || q.type === "entry") {
      const obj = (ans && typeof ans === "object") ? ans : { text: typeof ans === "string" ? ans : "", image: "" };
      html += `<div class="answer-box"><div class="form-label" style="margin-bottom:8px">${q.type === "draw" ? "作图作答（可手绘或上传图片，也可附文字说明）" : "写出你的答案"}</div>`;
      if (q.type === "draw") {
        html += `<div class="draw-pad">
          <div class="draw-toolbar">
            <button class="btn btn-sm" data-act="draw-tool" data-tool="pen" type="button">画笔</button>
            <button class="btn btn-sm" data-act="draw-tool" data-tool="erase" type="button">橡皮</button>
            <span class="sep"></span>
            ${["#1f1c18", "#b23a2c", "#237a52", "#927078"].map((c, i) => `<button class="color-dot ${i === 0 ? "active" : ""}" data-act="draw-color" data-color="${c}" type="button" title="笔色"><i style="background:${c}"></i></button>`).join("")}
            <span class="sep"></span>
            <label class="btn btn-sm" style="cursor:pointer">上传图片<input type="file" accept="image/*" id="draw-upload" hidden ${revealed ? "disabled" : ""}></label>
            <button class="btn btn-sm" data-act="draw-clear" type="button">清空画布</button>
          </div>
          <div class="canvas-wrap"><canvas id="draw-canvas" width="960" height="460"></canvas></div>
          ${obj.image ? `<div class="uploaded-preview"><img src="${esc(obj.image)}" alt="已上传的作图"><button class="btn btn-sm" data-act="draw-remove-img" type="button" style="margin-top:8px">移除上传图片</button></div>` : ""}
        </div>`;
      }
      html += `<textarea class="textarea ${q.type === "entry" ? "code-area" : ""}" id="essay-ans" placeholder="${q.type === "draw" ? "可选：补充文字说明" : "写下作答要点"}" ${revealed ? "disabled" : ""}>${esc(obj.text || "")}</textarea>
        <div class="answer-count" id="essay-count">${(obj.text || "").length} 字</div></div>`;
    }

    // 提交按钮 / 结果区
    if (sess.mode === "practice") {
      if (!revealed) {
        html += `<div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-primary" data-act="submit-one" type="button" ${!hasAnswer(q, ans) ? "disabled" : ""}>提交并查看答案</button>
          <span class="form-hint">提交后锁定本题并记录一次作答</span></div>`;
      } else {
        html += renderRevealBlock(q, sess, out);
      }
    } else {
      html += `<div class="form-hint" style="margin-top:16px">考试作答期间不显示答案，交卷后统一查看判分与解析。</div>`;
    }
    html += `</article>`;
    return html;
  }

  function renderRevealBlock(q, sess, out) {
    let html = "";
    if (!isSelf(q)) {
      html += `<div class="result-banner ${out === "correct" ? "result-ok" : "result-wrong"}">${out === "correct" ? "回答正确" : "回答有误"} · 正确答案：${esc(q.answer)}</div>`;
    } else {
      html += `<div class="result-banner result-warn">主观题请对照参考答案自行评定掌握程度</div>`;
    }
    const drawByImage = q.type === "draw" && !!q.refImage;
    if (drawByImage) {
      html += `<div class="info-block"><div class="info-title">参考答案（原卷手绘图）</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷手写参考答案图"></div></div>`;
    } else {
      html += `<div class="info-block"><div class="info-title">参考答案</div><div class="info-body">`;
      if (!isSelf(q)) html += `<span class="ref-answer-text">${esc(q.answer)}${q.type === "judge" ? "" : ""}</span>`;
      else if (q.refAnswer) html += `<span class="ref-answer-text">${nl2br(q.refAnswer)}</span>`;
      else html += `<span class="info-exp-missing">暂无参考答案</span>`;
      html += `</div></div>`;
      if (q.refImage) html += `<div class="info-block"><div class="info-title">原卷参考图</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷参考答案图"></div></div>`;
    }
    html += `<div class="info-block"><div class="info-title">答案解析</div><div class="info-body">${q.explanation ? nl2br(q.explanation) : `<span class="info-exp-missing">暂无解析</span>`}</div></div>`;
    if (q.rubric) html += `<div class="info-block"><div class="info-title">原卷教师批语（复习参考）</div><div class="info-body" style="color:var(--ink-2);font-size:14px">${nl2br(q.rubric)}</div></div>`;
    if (isSelf(q)) {
      html += `<div class="self-eval-bar"><div class="self-eval-title">自评本题</div><div class="self-eval-btns">
        <button class="se-btn ${sess.selfEval[q.id] === "correct" ? "active" : ""}" data-act="self-eval" data-level="correct" type="button">完全掌握</button>
        <button class="se-btn ${sess.selfEval[q.id] === "partial" ? "active" : ""}" data-act="self-eval" data-level="partial" type="button">部分掌握</button>
        <button class="se-btn ${sess.selfEval[q.id] === "wrong" ? "active" : ""}" data-act="self-eval" data-level="wrong" type="button">未掌握</button>
      </div></div>`;
    }
    return html;
  }

  // ---------- 画板与动态行为 ----------
  let drawState = { tool: "pen", color: "#1f1c18", drawing: false, ctx: null, canvas: null };
  function syncDrawToolbar() {
    $$('[data-act="draw-tool"]').forEach((b) => b.classList.toggle("btn-primary", b.dataset.tool === drawState.tool));
    $$('[data-act="draw-color"]').forEach((b) => b.classList.toggle("active", b.dataset.color === drawState.color));
  }
  function initSessionDynamic() {
    const sess = state.activeSession;
    if (!sess) return;
    const q = getQ(sess.questionIds[Math.min(sess.current, sess.questionIds.length - 1)]);
    if (!q) return;
    if (q.type === "draw") {
      const canvas = $("#draw-canvas");
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const saved = sess.answers[q.id];
        if (saved && saved.image) {
          const img = new Image();
          img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          img.src = saved.image;
        }
        drawState.canvas = canvas; drawState.ctx = ctx;
        syncDrawToolbar();
      }
    } else {
      drawState.canvas = null; drawState.ctx = null;
    }
    startTimer();
  }
  function isBlankCanvas(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return false;
    }
    return true;
  }
  function persistDraw() {
    const sess = state.activeSession;
    if (!sess || !drawState.canvas) return;
    const q = getQ(sess.questionIds[sess.current]);
    if (!q || q.type !== "draw") return;
    const prev = (sess.answers[q.id] && typeof sess.answers[q.id] === "object") ? sess.answers[q.id] : { text: "", image: "" };
    const image = isBlankCanvas(drawState.canvas) ? "" : drawState.canvas.toDataURL("image/png");
    const text = $("#essay-ans") ? $("#essay-ans").value : (prev.text || "");
    const next = { text: text, image: image };
    if (hasAnswer(q, next)) sess.answers[q.id] = next;
    else delete sess.answers[q.id];
    save();
    const btn = $('[data-act="submit-one"]');
    if (btn) btn.disabled = !hasAnswer(q, sess.answers[q.id]);
  }
  function captureEssay() {
    const sess = state.activeSession;
    if (!sess) return;
    const q = getQ(sess.questionIds[sess.current]);
    if (!q || sess.revealed[q.id]) return;
    const prev = sess.answers[q.id];
    if (q.type === "entry" && Array.isArray(q.blanks)) {
      const vals = $$(".entry-ans").map((el) => el.value);
      if (vals.some((v) => v.trim())) sess.answers[q.id] = vals;
      else delete sess.answers[q.id];
    } else if (q.type === "draw" || q.type === "short" || q.type === "entry") {
      const ta = $("#essay-ans");
      const text = ta ? ta.value : "";
      const obj = (prev && typeof prev === "object") ? prev : { text: "", image: "" };
      const next = { text: text, image: obj.image || "" };
      if (hasAnswer(q, next)) sess.answers[q.id] = next;
      else delete sess.answers[q.id];
    }
    if (JSON.stringify(prev || null) !== JSON.stringify(sess.answers[q.id] || null)) save();
    const btn = $('[data-act="submit-one"]');
    if (btn) btn.disabled = !hasAnswer(q, sess.answers[q.id]);
  }
  let timerHandle = null;
  function startTimer() {
    clearInterval(timerHandle);
    const sess = state.activeSession;
    if (!sess || sess.limitSec <= 0 || sess.submitted) return;
    const tick = () => {
      const box = $("#timer-box");
      if (!box || !state.activeSession) { clearInterval(timerHandle); return; }
      const left = sess.limitSec - Math.floor((Date.now() - sess.startedAt) / 1000);
      box.textContent = durStr(left);
      box.classList.toggle("danger", left <= 120);
      if (left <= 0) { clearInterval(timerHandle); toast("考试时间到，已自动交卷"); finishSession("timeout"); }
    };
    tick();
    timerHandle = setInterval(tick, 1000);
  }
  function setSessionAnswer(val) {
    const sess = state.activeSession;
    if (!sess) return;
    const q = getQ(sess.questionIds[sess.current]);
    if (!q || sess.revealed[q.id]) return;
    sess.answers[q.id] = val;
    save();
    const btn = $('[data-act="submit-one"]');
    if (btn) btn.disabled = !hasAnswer(q, val);
    render();
  }
  function submitOne() {
    const sess = state.activeSession;
    if (!sess || sess.mode !== "practice") return;
    captureEssay();
    const q = getQ(sess.questionIds[sess.current]);
    if (!q || sess.revealed[q.id]) return;
    if (!hasAnswer(q, sess.answers[q.id])) { toast("请先作答再提交"); return; }
    sess.revealed[q.id] = true;
    if (!isSelf(q)) {
      const ok = gradeAuto(q, sess.answers[q.id]);
      recordOutcome(q.id, ok ? "correct" : "wrong");
      sess.scored[q.id] = true;
    }
    save();
    render();
  }
  function selfEval(level) {
    const sess = state.activeSession;
    if (!sess) return;
    const q = getQ(sess.questionIds[sess.current]);
    if (!q || !isSelf(q) || sess.selfEval[q.id] === level) return;
    // 允许改评：若之前已计分则先回滚一次，再由 recordOutcome 统一写入新结果
    if (sess.scored[q.id]) {
      const p = state.progress[q.id];
      if (p) {
        p.attempts = Math.max(0, p.attempts - 1);
        if (sess.selfEval[q.id] === "correct") p.correct = Math.max(0, (p.correct || 0) - 1);
      }
    }
    sess.selfEval[q.id] = level;
    recordOutcome(q.id, level);
    sess.scored[q.id] = true;
    save();
    render();
  }
  function jumpTo(idx) {
    const sess = state.activeSession;
    if (!sess) return;
    captureEssay();
    persistDraw();
    sess.current = Math.max(0, Math.min(sess.questionIds.length - 1, idx));
    save();
    render();
    window.scrollTo({ top: 0 });
  }

  // ---------- 考试报告 ----------
  function viewReport() {
    const s = ui.reportSession || state.sessions[0];
    if (!s) return `<div class="empty-state"><h3>暂无作答报告</h3><p>完成一次练习或考试交卷后，这里会显示判分结果与错题解析。</p><div class="empty-actions"><button class="btn btn-primary" data-act="go" data-view="practice" type="button">开始练习</button></div></div>`;
    const qs = s.questionIds.map(getQ).filter(Boolean);
    const outOf = s.autoTotal + s.selfTotal;
    const pct = outOf ? Math.round(s.score / outOf * 100) : 0;
    const wrongList = qs.filter((q) => {
      if (isSelf(q)) return !s.selfEval[q.id] || s.selfEval[q.id] !== "correct";
      return s.answers[q.id] !== q.answer;
    });
    const list = ui.reportTab === "wrong" ? wrongList : qs;
    let html = `<div class="report-hero">
      <div class="report-score"><div class="big mono">${s.score} <span style="font-size:20px;color:var(--ink-3)">/ ${outOf}</span></div>
        <div class="unit">${s.mode === "exam" ? "考试成绩" : "本轮练习"} · ${pct}% ${s.endReason === "timeout" ? "（到时自动交卷）" : ""}</div></div>
      <div class="report-metrics">
        <div class="metric-cell"><b class="mono">${s.autoCorrect} / ${s.autoTotal}</b><span>单选与判断自动判分</span></div>
        <div class="metric-cell"><b class="mono">${s.selfCorrect} / ${s.selfTotal}</b><span>自评「完全掌握」</span></div>
        <div class="metric-cell"><b class="mono">${durStr(s.durationSec || 0)}</b><span>用时 · ${tsStr(s.finishedAt)}</span></div>
      </div>
    </div>`;
    html += `<div class="tab-bar">
      <button class="tab-btn ${ui.reportTab === "wrong" ? "active" : ""}" data-act="report-tab" data-tab="wrong" type="button">错题与解析（${wrongList.length}）</button>
      <button class="tab-btn ${ui.reportTab === "all" ? "active" : ""}" data-act="report-tab" data-tab="all" type="button">全部题目（${qs.length}）</button>
      <button class="btn btn-sm" data-act="go" data-view="home" type="button" style="margin-left:auto">返回总览</button>
    </div>`;
    if (!list.length) {
      html += `<div class="empty-state"><h3>没有需要回看的错题</h3><p>本轮客观题全部答对，主观题也都自评为完全掌握。</p></div>`;
      return html;
    }
    for (const q of list) {
      const ans = s.answers[q.id];
      const self = s.selfEval[q.id];
      const ok = isSelf(q) ? self === "correct" : ans === q.answer;
      const bannerCls = isSelf(q) ? (self ? (self === "correct" ? "result-ok" : "result-warn") : "result-warn") : (ok ? "result-ok" : "result-wrong");
      let banner = isSelf(q)
        ? (self ? ({ correct: "自评：完全掌握", partial: "自评：部分掌握", wrong: "自评：未掌握" })[self] : "主观题待自评")
        : (ok ? "回答正确" : "回答有误");
      html += `<div class="card" style="padding:20px 22px">
        <div class="q-meta-row"><div class="q-source-tag">${sourceTag(q)} ${typeTag(q.type)}</div>
          <button class="icon-btn ${isFav(q.id) ? "active" : ""}" data-act="fav" data-id="${esc(q.id)}" type="button" title="收藏">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3z"/></svg>
          </button></div>
        <div class="q-stem" style="font-size:16px">${nl2br(q.stem)}</div>
        ${q.code ? `<pre class="code-pre">${esc(q.code)}</pre>` : ""}
        <div class="result-banner ${bannerCls}" style="margin-top:14px">${banner}</div>
        <div class="info-block"><div class="info-title">你的作答</div><div class="info-body">${nl2br(answerText(q, ans))}</div></div>
        ${q.type === "draw" && q.refImage
          ? `<div class="info-block"><div class="info-title">参考答案（原卷手绘图）</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷手写参考答案图"></div></div>`
          : `<div class="info-block"><div class="info-title">参考答案</div><div class="info-body">${q.refAnswer ? nl2br(q.refAnswer) : (isSelf(q) ? `<span class="info-exp-missing">暂无参考答案</span>` : `<span class="ref-answer-text">${esc(q.answer)}</span>`)}</div></div>
             ${q.refImage ? `<div class="info-block"><div class="info-title">原卷参考图</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷参考答案图"></div></div>` : ""}`}
        <div class="info-block"><div class="info-title">答案解析</div><div class="info-body">${q.explanation ? nl2br(q.explanation) : `<span class="info-exp-missing">暂无解析</span>`}</div></div>
        ${isSelf(q) ? `<div class="self-eval-bar"><div class="self-eval-title">补评 / 修改自评</div><div class="self-eval-btns">
          ${[["correct", "完全掌握"], ["partial", "部分掌握"], ["wrong", "未掌握"]].map(([lv, label]) =>
            `<button class="se-btn ${self === lv ? "active" : ""}" data-act="report-self-eval" data-qid="${esc(q.id)}" data-level="${lv}" type="button">${label}</button>`).join("")}
        </div></div>` : ""}
      </div>`;
    }
    return html;
  }

  window.App = {
    BANK, TYPE_ORDER, TYPE_LABEL, SELF_TYPES, CIRCLED,
    esc, nl2br, $, $$, shuffle, tsStr, durStr, typeTag, sourceTag, isSelf,
    allQuestions, getQ, isFav, isWrong, prog, statOverview, hasAnswer, answerText,
    gradeAuto, outcomeOf, recordOutcome,
    get state() { return state; }, get ui() { return ui; },
    save, toast, switchView, render, updateChrome,
    configDynamicHtml, isNightTime, resolveTheme, applyTheme, setThemePref,
    startSession, resumeSession, finishSession, abandonSession,
    captureEssay, persistDraw, drawState, syncDrawToolbar,
    setPick: setSessionAnswer, submitOne, selfEval, jumpTo,
  };
})();
