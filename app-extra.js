/* 题库、历史、弹窗与事件 */
(function () {
  "use strict";
  const A = window.App;
  const {
    BANK, TYPE_ORDER, TYPE_LABEL, CIRCLED, esc, nl2br, $, $$, typeTag, sourceTag,
    isSelf, allQuestions, getQ, isFav, isWrong, prog, statOverview, hasAnswer,
    answerText, gradeAuto, recordOutcome, save, toast, switchView, render,
    startSession, resumeSession, finishSession, abandonSession,
    captureEssay, persistDraw, drawState,
  } = A;
  const ui = A.ui;
  const state = A.state;

  // ---------- 题库视图 ----------
  function filteredQuestions(ignoreType) {
    const f = ui.bankFilter;
    let list = allQuestions();
    if (ui.view === "wrong") list = list.filter((q) => isWrong(q.id));
    if (ui.view === "fav") list = list.filter((q) => isFav(q.id));
    if (f.type && !ignoreType) list = list.filter((q) => q.type === f.type);
    if (f.source) list = list.filter((q) => q.source === f.source);
    if (f.status === "unseen") list = list.filter((q) => !prog(q.id) || !prog(q.id).attempts);
    if (f.status === "done") list = list.filter((q) => prog(q.id) && prog(q.id).attempts > 0);
    if (f.status === "wrong") list = list.filter((q) => isWrong(q.id));
    if (f.status === "fav") list = list.filter((q) => isFav(q.id));
    if (f.status === "noexp") list = list.filter((q) => !q.explanation);
    if (f.q) {
      const kw = f.q.trim().toLowerCase();
      list = list.filter((q) => {
        const hay = [q.id, q.stem, q.refAnswer, q.explanation, q.rubric, q.intro, q.code, q.source, (q.options || []).join(" ")].join(" ").toLowerCase();
        return hay.includes(kw);
      });
    }
    return list;
  }

  // 题库列表默认展示题干、选项、参考答案与解析，不必点开详情
  function bankQuestionBody(q) {
    let body = `<div class="bank-item-stem">${nl2br(q.stem)}</div>`;
    if (q.code) body += `<pre class="code-pre">${esc(q.code)}</pre>`;
    if ((q.type === "single" || q.type === "multi" || q.type === "judge") && q.options && q.options.length) {
      body += `<div class="bank-options${q.type === "judge" ? " bank-options-judge" : ""}">` + q.options.map((o, i) => {
        const k = q.type === "judge" ? (i === 0 ? "对" : "错") : ("ABCD"[i] || String(i + 1));
        const isAns = String(q.answer || "").includes(k);
        return `<div class="bank-opt ${isAns ? "correct" : ""}"><span class="bank-opt-key">${esc(k)}</span><span class="bank-opt-text">${esc(o)}</span>${isAns ? `<span class="bank-opt-flag">正确答案</span>` : ""}</div>`;
      }).join("") + `</div>`;
    }
    const drawByImage = q.type === "draw" && !!q.refImage;
    if (drawByImage) {
      body += `<div class="bank-ref"><div class="bank-answer-label">参考答案（原卷手绘图）</div><img class="bank-ref-img" src="${esc(q.refImage)}" alt="原卷手写参考答案图" loading="lazy"></div>`;
    } else {
      const ansHtml = isSelf(q)
        ? (q.refAnswer ? nl2br(q.refAnswer) : `<span class="info-exp-missing">暂无参考答案</span>`)
        : `<span class="ref-answer-text mono">${esc(q.answer || "—")}</span>`;
      body += `<div class="bank-answer"><div class="bank-answer-label">参考答案</div><div class="bank-answer-body">${ansHtml}</div></div>`;
      if (q.refImage) body += `<div class="bank-ref"><div class="bank-answer-label">原卷参考图</div><img class="bank-ref-img" src="${esc(q.refImage)}" alt="原卷参考答案图" loading="lazy"></div>`;
    }
    body += `<div class="bank-exp"><div class="bank-answer-label">答案解析</div><div class="bank-exp-body">${q.explanation ? nl2br(q.explanation) : `<span class="info-exp-missing">暂无解析</span>`}</div></div>`;
    if (q.rubric) body += `<details class="bank-rubric"><summary>原卷教师批语</summary><div>${nl2br(q.rubric)}</div></details>`;
    return body;
  }

  function viewBank() {
    const all = allQuestions();
    const list = filteredQuestions();
    const f = ui.bankFilter;
    const shown = list.slice(0, f.limit);
    const sources = Array.from(new Set(all.map((q) => q.source)));
    const base = filteredQuestions(true);
    let html = `<div class="page-head"><h2>${ui.view === "wrong" ? "错题本" : ui.view === "fav" ? "收藏题目" : "题库"}</h2>
      <p class="page-desc">${ui.view === "wrong"
        ? "客观题答错、或主观题自评为「部分掌握 / 未掌握」的题目都收在这里；答对后自动移出。"
        : ui.view === "fav" ? "点题号旁的星标即可收藏，考前按题型集中回看。"
        : "支持按题型、出处、作答状态和关键词检索；默认直接展示题干、选项、参考答案与解析，也能录入或编辑题目。"}</p></div>`;

    html += `<div class="card" style="padding:16px 18px;margin-bottom:16px"><div class="bank-toolbar">
      <div class="search-row">
        <div class="search-wrap">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input class="input" id="bank-search" type="search" placeholder="搜索题干、答案、解析或章节关键词" value="${esc(f.q)}">
          <button class="search-clear ${f.q ? "show" : ""}" data-act="clear-search" type="button" aria-label="清空">×</button>
        </div>
        <select class="select" id="bank-type" style="width:130px">
          <option value="">全部题型</option>
          ${TYPE_ORDER.map((t) => `<option value="${t}" ${f.type === t ? "selected" : ""}>${TYPE_LABEL[t]}（${all.filter((q) => q.type === t).length}）</option>`).join("")}
        </select>
        <select class="select" id="bank-source" style="width:150px">
          <option value="">全部出处</option>
          ${sources.map((s) => `<option value="${esc(s)}" ${f.source === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select>
        ${ui.view === "bank" ? `<select class="select" id="bank-status" style="width:140px">
          <option value="">全部状态</option>
          <option value="unseen" ${f.status === "unseen" ? "selected" : ""}>未作答</option>
          <option value="done" ${f.status === "done" ? "selected" : ""}>已作答</option>
          <option value="wrong" ${f.status === "wrong" ? "selected" : ""}>错题</option>
          <option value="fav" ${f.status === "fav" ? "selected" : ""}>收藏</option>
          <option value="noexp" ${f.status === "noexp" ? "selected" : ""}>暂无解析</option>
        </select>` : ""}
      </div>
      <div class="quick-jump-row">
        <div class="quick-types">
          <span class="quick-label">题型速达</span>
          <button class="quick-chip ${!f.type ? "active" : ""}" data-act="quick-type" data-type="" type="button">全部 <span class="mono">${base.length}</span></button>
          ${TYPE_ORDER.map((t) => {
            const n = base.filter((q) => q.type === t).length;
            return `<button class="quick-chip ${f.type === t ? "active" : ""}" data-act="quick-type" data-type="${t}" ${n === 0 ? "disabled" : ""} type="button">${TYPE_LABEL[t]} <span class="mono">${n}</span></button>`;
          }).join("")}
        </div>
        <div class="jump-form">
          <input class="input" id="bank-jump-input" type="text" placeholder="题号 / u1-61" aria-label="按题号定位题目">
          <button class="btn btn-sm" data-act="jump-q" type="button">定位</button>
        </div>
      </div>
      <div class="bank-summary">匹配 <b class="mono">${list.length}</b> 题 · 题库共 <b class="mono">${all.length}</b> 题${f.q ? " · 关键词「" + esc(f.q) + "」" : ""}</div>
    </div></div>`;

    if (!list.length) {
      const isEmptyBank = all.length === 0;
      html += `<div class="empty-state"><h3>${isEmptyBank ? "题库还是空的" : "没有符合条件的题目"}</h3>
        <p>${isEmptyBank ? "导入一份文字版 PDF 题库，或手工录入第一道题即可开始复习。" : "试着换一个关键词、清空筛选条件，或者回到「题库」查看全部题目。"}</p>
        <div class="empty-actions"><button class="btn" data-act="reset-filter" type="button">清空筛选</button>
        <button class="btn btn-primary" data-act="open-import" type="button">导入 PDF</button>
        <button class="btn" data-act="open-add" type="button">录入题目</button></div></div>`;
      return html;
    }

    for (const q of shown) {
      const p = prog(q.id);
      const last = p ? p.lastLevel : null;
      let statusHtml = "";
      if (last === "correct") statusHtml += `<span class="tag tag-ok">上次答对</span>`;
      else if (last === "wrong") statusHtml += `<span class="tag tag-wrong">上次答错</span>`;
      else if (last === "partial") statusHtml += `<span class="tag tag-warn">部分掌握</span>`;
      else statusHtml += `<span class="tag">未作答</span>`;
      if (isFav(q.id)) statusHtml += `<span class="tag tag-accent">已收藏</span>`;
      if (p && p.attempts > 1) statusHtml += `<span class="tag mono">练 ${p.attempts} 次</span>`;
      html += `<div class="bank-item" data-qid="${esc(q.id)}">
        <div class="bank-item-head">
          <div class="bank-item-tags">
            <span class="mono" style="font-size:12px;color:var(--ink-3)">${esc(q.id)}</span>
            ${typeTag(q.type)}
          </div>
          <div class="bank-item-status">
            ${statusHtml}
            ${!q.explanation ? `<span class="tag">暂无解析</span>` : `<span class="tag tag-ok">有解析</span>`}
          </div>
        </div>
        ${bankQuestionBody(q)}
        <div class="bank-item-foot">
          <span class="q-source-tag" style="font-family:var(--font-mono);font-size:12px;color:var(--ink-3)">${esc(q.source)}${q.num ? " · 第" + q.num + "题" : ""}</span>
          <div class="bank-item-actions">
            <button class="btn btn-sm" data-act="view-q" data-id="${esc(q.id)}" type="button">查看详情</button>
            <button class="btn btn-sm" data-act="edit-q" data-id="${esc(q.id)}" type="button">编辑</button>
            <button class="btn btn-sm ${isFav(q.id) ? "btn-accent" : ""}" data-act="fav" data-id="${esc(q.id)}" type="button">${isFav(q.id) ? "取消收藏" : "收藏"}</button>
            ${isWrong(q.id) ? `<button class="btn btn-sm" data-act="unwrong" data-id="${esc(q.id)}" type="button">移出错题</button>` : ""}
          </div>
        </div>
      </div>`;
    }
    if (list.length > shown.length) {
      html += `<div style="text-align:center;margin-top:16px"><button class="btn" data-act="load-more" type="button">加载更多（已显示 ${shown.length} / ${list.length}）</button></div>`;
    }
    return html;
  }

  // ---------- 作答记录 ----------
  function viewHistory() {
    let html = `<div class="page-head"><h2>作答记录</h2><p class="page-desc">每轮练习与考试的交卷结果保存在本机，方便回看正确率变化。</p></div>`;
    if (!state.sessions.length) {
      return html + `<div class="empty-state"><h3>还没有交卷记录</h3><p>完成一轮练习或考试交卷后，记录会出现在这里。</p><div class="empty-actions"><button class="btn btn-primary" data-act="go" data-view="practice" type="button">开始练习</button></div></div>`;
    }
    html += `<div class="card table-scroll" style="padding:6px 18px"><table class="history-table"><thead>
      <tr><th>完成时间</th><th>方式</th><th>题量</th><th>客观题正确</th><th>主观题自评正确</th><th>用时</th><th>操作</th></tr></thead><tbody>`;
    for (const s of state.sessions) {
      html += `<tr>
        <td class="mono">${A.tsStr(s.finishedAt || s.startedAt)}</td>
        <td>${s.mode === "exam" ? "考试" : "练习"}</td>
        <td class="mono">${s.total}</td>
        <td class="mono">${s.autoCorrect} / ${s.autoTotal}${s.autoTotal ? "（" + Math.round(s.autoCorrect / s.autoTotal * 100) + "%）" : " —"}</td>
        <td class="mono">${s.selfCorrect} / ${s.selfTotal}</td>
        <td class="mono">${A.durStr(s.durationSec || 0)}</td>
        <td><button class="btn btn-sm" data-act="open-report" data-sid="${esc(s.id)}" type="button">查看报告</button></td>
      </tr>`;
    }
    html += `</tbody></table></div>
      <div style="margin-top:18px"><button class="btn btn-sm btn-danger-ghost" data-act="clear-history" type="button">清空作答记录</button></div>`;
    return html;
  }

  // ---------- 弹窗基础 ----------
  function openModal(title, body, foot, wide) {
    $("#modal-title").textContent = title;
    $("#modal-body").innerHTML = body;
    $("#modal-foot").innerHTML = foot || "";
    $("#modal-box").className = "modal" + (wide ? " modal-wide" : "");
    $("#modal-backdrop").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    $("#modal-backdrop").hidden = true;
    document.body.style.overflow = "";
    $("#modal-body").innerHTML = "";
  }
  function confirmModal(title, msg, okLabel, onOk, danger) {
    openModal(title, `<p style="margin:0;color:var(--ink-2)">${msg}</p>`,
      `<button class="btn" data-act="modal-close" type="button">取消</button>
       <div class="modal-foot-right"><button class="btn ${danger ? "btn-danger-ghost" : "btn-primary"}" data-act="confirm-ok" type="button">${esc(okLabel || "确认")}</button></div>`, false);
    $("#modal-foot").querySelector('[data-act="confirm-ok"]').onclick = () => { closeModal(); onOk(); };
  }

  // ---------- 题目详情 ----------
  function openQuestionDetail(id) {
    const q = getQ(id);
    if (!q) { toast("题目不存在"); return; }
    const p = prog(id);
    const bankList = filteredQuestions();
    const idx = bankList.findIndex((x) => x.id === id);
    let body = "";
    if (idx >= 0) {
      body += `<div class="detail-nav">
        <span class="detail-pos mono">当前筛选第 ${idx + 1} / ${bankList.length} 题</span>
        <div class="detail-nav-btns">
          <button class="btn btn-sm" data-act="detail-prev" data-id="${esc(id)}" ${bankList[idx - 1] ? "" : "disabled"} type="button">← 上一题</button>
          <button class="btn btn-sm" data-act="detail-next" data-id="${esc(id)}" ${bankList[idx + 1] ? "" : "disabled"} type="button">下一题 →</button>
        </div>
      </div>`;
    }
    body += `<div class="q-meta-row"><div class="q-source-tag">${sourceTag(q)} ${typeTag(q.type)}</div>
      ${!q.explanation ? `<span class="tag">暂无解析</span>` : `<span class="tag tag-ok">原卷有解析</span>`}</div>
      <div class="q-stem">${nl2br(q.stem)}</div>`;
    if (q.code) body += `<pre class="code-pre">${esc(q.code)}</pre>`;
    if (q.type === "single" || q.type === "multi") {
      body += `<div class="options-list" style="margin-top:14px">${q.options.map((o, i) => {
        const k = "ABCD"[i] || String(i + 1);
        const isAns = String(q.answer || "").includes(k);
        return `<div class="opt-row ${isAns ? "correct" : ""}" style="cursor:default"><span class="opt-key">${k}</span><span class="opt-text">${esc(o)}</span>${isAns ? `<span class="opt-flag">正确答案</span>` : ""}</div>`;
      }).join("")}</div>`;
    }
    const drawByImage = q.type === "draw" && !!q.refImage;
    if (drawByImage) {
      body += `<div class="info-block" style="margin-top:18px"><div class="info-title">参考答案（原卷手绘图）</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷手写参考答案图"></div></div>`;
    } else {
      body += `<div class="info-block" style="margin-top:18px"><div class="info-title">参考答案</div><div class="info-body">`;
      if (isSelf(q)) body += q.refAnswer ? nl2br(q.refAnswer) : `<span class="info-exp-missing">暂无参考答案</span>`;
      else body += `<span class="ref-answer-text">${esc(q.answer || "—")}</span>`;
      body += `</div></div>`;
      if (q.refImage) body += `<div class="info-block"><div class="info-title">原卷参考图</div><div class="info-body"><img class="ref-img" src="${esc(q.refImage)}" alt="原卷参考答案图"></div></div>`;
    }
    body += `<div class="info-block"><div class="info-title">答案解析</div><div class="info-body">${q.explanation ? nl2br(q.explanation) : `<span class="info-exp-missing">暂无解析</span>`}</div></div>`;
    if (q.rubric) body += `<div class="info-block"><div class="info-title">原卷教师批语</div><div class="info-body" style="color:var(--ink-2);font-size:14px">${nl2br(q.rubric)}</div></div>`;
    if (p) body += `<div class="form-hint" style="margin-top:12px">作答 ${p.attempts} 次 · 答对 ${p.correct || 0} 次 · 最近 ${A.tsStr(p.lastAt)}${isWrong(id) ? " · 当前在错题本" : ""}</div>`;
    openModal("题目详情", body,
      `<button class="btn" data-act="fav" data-id="${esc(id)}" type="button">${isFav(id) ? "取消收藏" : "收藏本题"}</button>
       <div class="modal-foot-right"><button class="btn" data-act="edit-q" data-id="${esc(id)}" type="button">编辑</button>
       <button class="btn btn-primary" data-act="modal-close" type="button">关闭</button></div>`, true);
  }

  // ---------- 录入 / 编辑 ----------
  function openQuestionEditor(id) {
    const q = id ? getQ(id) : null;
    const t = q ? q.type : "single";
    const opts = q && q.options && q.options.length === 4 ? q.options : ["", "", "", ""];
    let body = `<div class="form-grid">
      <div class="form-field"><label class="form-label" for="ed-type">题型</label>
        <select class="select" id="ed-type">${TYPE_ORDER.map((x) => `<option value="${x}" ${t === x ? "selected" : ""}>${TYPE_LABEL[x]}</option>`).join("")}</select></div>
      <div class="form-field"><label class="form-label" for="ed-source">出处</label>
        <select class="select" id="ed-source">
          ${Object.keys(BANK.meta.sources).map((k) => `<option value="${esc(BANK.meta.sources[k].label)}" ${(!q || q.source === BANK.meta.sources[k].label) ? "selected" : ""}>${esc(BANK.meta.sources[k].label)}</option>`).join("")}
          <option value="自定义录入" ${(q && q.source === "自定义录入") ? "selected" : ""}>自定义录入</option>
        </select></div>
      <div class="form-field full"><label class="form-label" for="ed-stem">题干</label>
        <textarea class="textarea" id="ed-stem" rows="3">${esc(q ? q.stem : "")}</textarea></div>
      <div class="form-field full" id="ed-code-wrap" ${(q && q.code) ? "" : "hidden"}>
        <label class="form-label" for="ed-code">代码 / 命令模板（分录题可留空）</label>
        <textarea class="textarea code-area" id="ed-code" rows="5">${esc(q && q.code ? q.code : "")}</textarea></div>
      <div class="form-field full" id="ed-opts-wrap" ${(t === "single") ? "" : "hidden"}>
        <div class="form-label">选项（单选题）</div>
        ${opts.map((o, i) => `<div class="opt-edit-row"><span class="opt-key">${"ABCD"[i]}</span><input class="input" data-ed-opt="${i}" value="${esc(o)}" placeholder="选项 ${"ABCD"[i]}"></div>`).join("")}
      </div>
      <div class="form-field" id="ed-answer-wrap" ${(t === "single" || t === "judge") ? "" : "hidden"}>
        <label class="form-label" for="ed-answer">正确答案</label>
        <select class="select" id="ed-answer">
          ${t === "judge"
            ? ["对", "错"].map((k) => `<option value="${k}" ${q && q.answer === k ? "selected" : ""}>${k}</option>`).join("")
            : ["A", "B", "C", "D"].map((k) => `<option value="${k}" ${q && q.answer === k ? "selected" : ""}>${k}</option>`).join("")}
        </select></div>
      <div class="form-field full" id="ed-blanks-wrap" ${(q && Array.isArray(q.blanks)) ? "" : "hidden"}>
        <label class="form-label" for="ed-blanks">分录题各空答案（按 ①②③④ 顺序，用英文逗号分隔）</label>
        <input class="input mono" id="ed-blanks" value="${esc(q && q.blanks ? q.blanks.join(", ") : "")}" placeholder="例如：pull, run, stop, rm"></div>
      <div class="form-field full" id="ed-ref-wrap" ${isSelf({ type: t }) ? "" : "hidden"}>
        <label class="form-label" for="ed-ref">参考答案 / 评分要点</label>
        <textarea class="textarea" id="ed-ref" rows="3">${esc(q && q.refAnswer ? q.refAnswer : "")}</textarea></div>
      <div class="form-field full" id="ed-img-wrap" ${(t === "draw") ? "" : "hidden"}>
        <label class="form-label" for="ed-img">参考图地址（可选，相对路径或图片链接）</label>
        <input class="input" id="ed-img" value="${esc(q && q.refImage ? q.refImage : "")}" placeholder="例如：assets/ref/u1-61.jpg"></div>
      <div class="form-field full"><label class="form-label" for="ed-exp">答案解析（留空即显示「暂无解析」）</label>
        <textarea class="textarea" id="ed-exp" rows="3">${esc(q && q.explanation ? q.explanation : "")}</textarea></div>
    </div>`;
    let foot = `<button class="btn" data-act="modal-close" type="button">取消</button><div class="modal-foot-right">`;
    if (q && !q.custom && BANK.questions.some((x) => x.id === q.id)) foot += `<button class="btn btn-danger-ghost" data-act="restore-original" data-id="${esc(q.id)}" type="button">恢复原题</button>`;
    if (q) foot += `<button class="btn btn-danger-ghost" data-act="delete-q" data-id="${esc(q.id)}" type="button">删除</button>`;
    foot += `<button class="btn btn-primary" data-act="save-q" data-id="${esc(q ? q.id : "")}" type="button">保存题目</button></div>`;
    openModal(q ? "编辑题目" : "录入题目", body, foot, true);
    $("#ed-type").onchange = () => {
      const nt = $("#ed-type").value;
      $("#ed-opts-wrap").hidden = nt !== "single";
      $("#ed-answer-wrap").hidden = !(nt === "single" || nt === "judge");
      $("#ed-blanks-wrap").hidden = nt !== "entry";
      $("#ed-ref-wrap").hidden = !isSelf({ type: nt });
      $("#ed-img-wrap").hidden = nt !== "draw";
      $("#ed-code-wrap").hidden = nt !== "entry";
      const sel = $("#ed-answer");
      if (nt === "judge") sel.innerHTML = ["对", "错"].map((k) => `<option value="${k}">${k}</option>`).join("");
      else sel.innerHTML = ["A", "B", "C", "D"].map((k) => `<option value="${k}">${k}</option>`).join("");
    };
  }
  function saveEditedQuestion(id) {
    const type = $("#ed-type").value;
    const stem = $("#ed-stem").value.trim();
    if (!stem) { toast("题干不能为空"); return; }
    const source = $("#ed-source").value;
    const options = type === "single"
      ? $$("[data-ed-opt]").map((e) => e.value.trim())
      : (type === "judge" ? ["对", "错"] : []);
    const answer = (type === "single" || type === "judge") ? $("#ed-answer").value : null;
    if (type === "single" && options.some((o) => !o)) { toast("请填写全部四个选项"); return; }
    const blanksRaw = $("#ed-blanks").value.trim();
    const blanks = type === "entry" && blanksRaw ? blanksRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : null;
    const refAnswer = isSelf({ type: type }) ? $("#ed-ref").value.trim() : null;
    const explanation = $("#ed-exp").value.trim() || null;
    const qid = id || ("my-" + Date.now());
    const prev = id ? getQ(id) : null;
    const item = {
      id: qid, source: source, sourceFile: prev ? prev.sourceFile : "手工录入",
      num: prev ? prev.num : 0, type: type, typeLabel: TYPE_LABEL[type],
      stem: stem, options: options, answer: answer,
      refAnswer: refAnswer || (type === "entry" && blanks ? blanks.map((b, i) => `(${CIRCLED[i]}) ${b}`).join("\n") : null),
      rubric: prev ? prev.rubric : null,
      explanation: explanation,
      refImage: type === "draw" ? ($("#ed-img").value.trim() || null) : (prev ? prev.refImage : null),
      code: type === "entry" ? ($("#ed-code").value.trim() || null) : null,
      intro: null, blanks: blanks, custom: true,
    };
    const idx = state.customQuestions.findIndex((x) => x.id === qid);
    if (idx >= 0) state.customQuestions[idx] = item;
    else state.customQuestions.push(item);
    state.deletedIds = state.deletedIds.filter((x) => x !== qid);
    save(true);
    closeModal();
    render();
    toast(id ? "题目已更新" : "题目已录入题库");
  }
  function deleteQuestion(id) {
    confirmModal("删除题目", "确定从题库中移除这道题吗？作答记录与收藏会保留，内置题可通过「恢复原题」找回。", "删除", () => {
      if (!BANK.questions.some((x) => x.id === id)) state.customQuestions = state.customQuestions.filter((x) => x.id !== id);
      else if (!state.deletedIds.includes(id)) state.deletedIds.push(id);
      save(true); render(); toast("题目已删除");
    }, true);
  }
  function restoreOriginal(id) {
    state.customQuestions = state.customQuestions.filter((x) => x.id !== id);
    state.deletedIds = state.deletedIds.filter((x) => x !== id);
    save(true); closeModal(); render(); toast("已恢复原卷题目");
  }

  // ---------- PDF 导入 ----------
  let parsedDrafts = [];
  function openImportModal() {
    parsedDrafts = [];
    const body = `<div class="drop-zone" id="pdf-drop">
        <h4>选择文字版 PDF 题库文件</h4>
        <p>点击选择或把 PDF 拖到这里；解析出题干、选项、答案与解析后，可逐题核对再导入。</p>
        <div style="margin-top:14px"><button class="btn btn-primary btn-sm" data-act="pick-pdf" type="button">选择 PDF 文件</button></div>
        <input type="file" id="pdf-file" accept="application/pdf,.pdf" hidden>
      </div>
      <div id="pdf-status" class="form-hint" style="margin-top:12px"></div>
      <div id="pdf-preview"></div>`;
    openModal("导入 PDF 题库", body, `<button class="btn" data-act="modal-close" type="button">关闭</button>
      <div class="modal-foot-right"><button class="btn btn-primary" data-act="commit-import" type="button" disabled>导入选中题目</button></div>`, true);
    const drop = $("#pdf-drop");
    const input = $("#pdf-file");
    input.onchange = () => { if (input.files[0]) handlePdf(input.files[0]); };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("dragover"); };
    drop.ondragleave = () => drop.classList.remove("dragover");
    drop.ondrop = (e) => {
      e.preventDefault(); drop.classList.remove("dragover");
      if (e.dataTransfer.files[0]) handlePdf(e.dataTransfer.files[0]);
    };
  }
  async function handlePdf(file) {
    const status = $("#pdf-status");
    const prev = $("#pdf-preview");
    if (!/\.pdf$/i.test(file.name)) { status.textContent = "请选择 .pdf 文件"; return; }
    status.textContent = "正在读取 " + file.name + "…";
    prev.innerHTML = "";
    parsedDrafts = [];
    try {
      const res = await window.PdfImporter.parsePdfFile(file, (p, n) => {
        status.textContent = `正在解析第 ${p} / ${n} 页…`;
      });
      if (!res.questions.length) {
        status.innerHTML = `<div class="notice notice-warn">这份 PDF 没有可提取的文字层（多半是扫描图片版，例如本次内置的四份单元测试）。浏览器端无法凭空识读图片文字，不会编造题目。可用「录入题目」手工补充，或把 PDF 交给我离线提取后内置。</div>`;
        return;
      }
      const existing = new Set(allQuestions().map((q) => q.stem.replace(/\s+/g, "").slice(0, 45)));
      parsedDrafts = res.questions.map((q, i) => {
        const key = q.stem.replace(/\s+/g, "").slice(0, 45);
        return Object.assign(q, {
          draftKey: "d" + i,
          duplicate: key.length > 10 && existing.has(key),
          selected: !(key.length > 10 && existing.has(key)),
        });
      });
      status.textContent = `已解析 ${res.pages} 页，识别 ${parsedDrafts.length} 道题。请核对下方内容后勾选导入。`;
      renderPdfPreview();
    } catch (e) {
      console.error(e);
      status.innerHTML = `<div class="notice notice-err">解析失败：${esc(e.message || e)}</div>`;
    }
  }
  function renderPdfPreview() {
    const box = $("#pdf-preview");
    const selCount = parsedDrafts.filter((d) => d.selected).length;
    const btn = $('[data-act="commit-import"]');
    if (btn) { btn.disabled = selCount === 0; btn.textContent = `导入选中题目（${selCount}）`; }
    box.innerHTML = parsedDrafts.map((d) => `<div class="preview-item ${d.duplicate ? "duplicate" : ""}">
      <div class="preview-item-head">
        <label class="chip-check"><input type="checkbox" data-draft-check="${d.draftKey}" ${d.selected ? "checked" : ""}><span>导入</span></label>
        <span class="mono" style="font-size:12px;color:var(--ink-3)">#${d.num}</span>
        <select class="select" data-draft-type="${d.draftKey}" style="width:110px;padding:3px 8px;min-height:28px;font-size:13px">
          ${TYPE_ORDER.map((t) => `<option value="${t}" ${d.type === t ? "selected" : ""}>${TYPE_LABEL[t]}</option>`).join("")}
        </select>
        ${d.duplicate ? `<span class="tag tag-warn">疑似与现有题目重复</span>` : ""}
        ${!d.explanation ? `<span class="tag">暂无解析</span>` : `<span class="tag tag-ok">有解析</span>`}
      </div>
      <textarea class="textarea" data-draft-stem="${d.draftKey}" rows="2" style="min-height:56px;font-size:13.5px">${esc(d.stem)}</textarea>
      <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-top:8px;gap:8px">
        <div class="form-field"><label class="form-label" style="font-size:12px">正确答案${d.type === "single" ? "（A/B/C/D）" : d.type === "judge" ? "（对/错）" : "（参考答案）"}</label>
          <input class="input" data-draft-ans="${d.draftKey}" value="${esc(d.answer || d.refAnswer || "")}"></div>
        <div class="form-field"><label class="form-label" style="font-size:12px">解析（留空为「暂无解析」）</label>
          <input class="input" data-draft-exp="${d.draftKey}" value="${esc(d.explanation || "")}"></div>
      </div>
      ${d.options && d.options.length ? `<div class="form-hint" style="margin-top:6px">选项：${d.options.map((o, i) => "ABCD"[i] + ". " + esc(o)).join("　")}</div>` : ""}
    </div>`).join("");
  }
  function commitImport() {
    const picked = parsedDrafts.filter((d) => d.selected);
    if (!picked.length) return;
    const now = Date.now();
    let added = 0;
    picked.forEach((d, i) => {
      const type = d.type;
      const ans = (d.answer || "").trim();
      const ref = (d.refAnswer || "").trim();
      const exp = (d.explanation || "").trim() || null;
      const item = {
        id: "imp-" + now + "-" + i,
        source: d.source, sourceFile: d.sourceFile, num: d.num,
        type: type, typeLabel: TYPE_LABEL[type],
        stem: (d.stem || "").trim(),
        options: type === "single" ? d.options : (type === "judge" ? ["对", "错"] : []),
        answer: (type === "single" || type === "judge") ? ans : null,
        refAnswer: isSelf({ type: type }) ? (ref || ans || null) : null,
        rubric: d.rubric || null, explanation: exp,
        refImage: null, code: null, intro: null, blanks: null,
        custom: true, imported: true,
      };
      if (!item.stem) return;
      if ((type === "single" || type === "judge") && !item.answer) return;
      state.customQuestions.push(item);
      added++;
    });
    save(true);
    closeModal();
    render();
    toast(`已导入 ${added} 道题${picked.length > added ? "（" + (picked.length - added) + " 道因缺少题干或答案跳过）" : ""}`);
  }

  // ---------- 事件绑定 ----------
  function jumpToBankQuestion() {
    const input = $("#bank-jump-input");
    const raw = (input ? input.value : "").trim().toLowerCase();
    if (!raw) { toast("请输入题号，例如 61 或 u1-61"); if (input) input.focus(); return; }
    const list = filteredQuestions();
    let idx = list.findIndex((q) => q.id.toLowerCase() === raw);
    if (idx < 0 && /^\d+$/.test(raw)) {
      idx = list.findIndex((q) => String(q.num) === String(Number(raw)) || q.id.toLowerCase().endsWith("-" + raw));
    }
    if (idx < 0) idx = list.findIndex((q) => q.id.toLowerCase().includes(raw));
    if (idx < 0) { toast("当前筛选下没有找到这道题"); return; }
    const q = list[idx];
    if (ui.bankFilter.limit <= idx) ui.bankFilter.limit = idx + 1;
    render();
    const card = Array.from(document.querySelectorAll(".bank-item")).find((el) => el.dataset.qid === q.id);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      card.classList.add("flash");
      setTimeout(() => card.classList.remove("flash"), 1800);
    }
  }

  function onAction(act, el) {
    const id = el.dataset.id;
    switch (act) {
      case "theme": A.setThemePref(el.dataset.pref); break;
      case "go": switchView(el.dataset.view); break;
      case "quick-type":
        ui.bankFilter.type = el.dataset.type || "";
        ui.bankFilter.limit = 60;
        render();
        break;
      case "jump-q": jumpToBankQuestion(); break;
      case "detail-prev":
      case "detail-next": {
        const list = filteredQuestions();
        const i = list.findIndex((x) => x.id === id);
        const j = i + (act === "detail-next" ? 1 : -1);
        if (i >= 0 && j >= 0 && j < list.length) openQuestionDetail(list[j].id);
        break;
      }
      case "resume-session": resumeSession(); break;
      case "filter-source":
        ui.bankFilter.source = el.dataset.source || "";
        ui.bankFilter.q = ""; ui.bankFilter.type = ""; ui.bankFilter.status = "";
        switchView("bank"); break;
      case "reset-filter":
        ui.bankFilter = { q: "", type: "", source: "", status: "", limit: 60 };
        render(); break;
      case "clear-search":
        ui.bankFilter.q = ""; render(); break;
      case "load-more":
        ui.bankFilter.limit += 60; render(); break;
      case "reset-progress":
        confirmModal("重置作答进度", "将清空所有题目的作答次数与正确率统计，以便重新抽题；收藏、错题本、自定义题目与历史记录都会保留。", "重置进度", () => {
          state.progress = {};
          save(true); render(); toast("作答进度已清空，可以重新抽题");
        }); break;
      case "start-session": startSession(el.dataset.mode); break;
      case "prev": if (A.state.activeSession) A.jumpTo(A.state.activeSession.current - 1); break;
      case "next": if (A.state.activeSession) A.jumpTo(A.state.activeSession.current + 1); break;
      case "jump": A.jumpTo(Number(el.dataset.idx)); break;
      case "toggle-sheet":
        if (window.innerWidth <= 960) $("#answer-sheet").classList.toggle("collapsed-mobile");
        else $("#answer-sheet").scrollIntoView({ behavior: "smooth" });
        break;
      case "pick": A.setPick(el.dataset.val); break;
      case "submit-one": A.submitOne(); break;
      case "self-eval": A.selfEval(el.dataset.level); break;
      case "confirm-submit": {
        const sess = A.state.activeSession;
        if (!sess) return;
        const un = sess.questionIds.filter((qid) => !hasAnswer(getQ(qid), sess.answers[qid])).length;
        const msg = un
          ? `还有 <b>${un}</b> 道题未作答。交卷后未作答题按答错计，且不再允许修改答案。确定交卷吗？`
          : "全部题目均已作答。交卷后统一判分，并汇总错题与解析。确定交卷吗？";
        confirmModal("交卷并判分", msg, "确定交卷", () => finishSession("manual"));
        break;
      }
      case "finish-practice": {
        const sess = A.state.activeSession;
        if (!sess) return;
        const un = sess.questionIds.filter((qid) => !hasAnswer(getQ(qid), sess.answers[qid])).length;
        confirmModal("结束本轮练习", un ? `还有 ${un} 道题未作答，未作答的题不计入正确率。结束本轮吗？` : "结束本轮练习并生成本轮报告？", "结束本轮", () => finishSession("finish"));
        break;
      }
      case "abandon":
        confirmModal("退出本轮", "退出后本轮未提交的作答不会再计入统计；已提交的题目记录会保留。", "退出", abandonSession, true);
        break;
      case "fav": {
        if (ui.view === "session") { A.captureEssay(); A.persistDraw(); }
        if (isFav(id)) { state.favorites = state.favorites.filter((x) => x !== id); toast("已取消收藏"); }
        else { state.favorites.push(id); toast("已加入收藏"); }
        save();
        const modalOpen = !$("#modal-backdrop").hidden;
        if (modalOpen && $("#modal-title").textContent === "题目详情") openQuestionDetail(id);
        else render();
        break;
      }
      case "unwrong":
        state.wrongIds = state.wrongIds.filter((x) => x !== id);
        save(); render(); toast("已移出错题本"); break;
      case "view-q": openQuestionDetail(id); break;
      case "edit-q": openQuestionEditor(id); break;
      case "open-add": openQuestionEditor(null); break;
      case "open-import": openImportModal(); break;
      case "save-q": saveEditedQuestion(id || ""); break;
      case "delete-q": deleteQuestion(id); break;
      case "restore-original": restoreOriginal(id); break;
      case "pick-pdf": $("#pdf-file").click(); break;
      case "commit-import": commitImport(); break;
      case "report-tab": ui.reportTab = el.dataset.tab; render(); break;
      case "report-self-eval": reportSelfEval(el.dataset.qid, el.dataset.level); break;
      case "open-report": {
        const s = state.sessions.find((x) => x.id === el.dataset.sid);
        if (s) { ui.reportSession = s; ui.reportTab = "wrong"; ui.view = "report"; render(); window.scrollTo({ top: 0 }); }
        break;
      }
      case "clear-history":
        confirmModal("清空作答记录", "只删除练习与考试历史列表，不影响题库、收藏、错题与正确率统计。", "清空", () => {
          state.sessions = []; ui.reportSession = null; save(true); render(); toast("作答记录已清空");
        }, true);
        break;
      case "draw-tool":
        drawState.tool = el.dataset.tool;
        A.syncDrawToolbar();
        break;
      case "draw-color":
        drawState.color = el.dataset.color; drawState.tool = "pen";
        A.syncDrawToolbar();
        break;
      case "draw-clear": {
        const c = $("#draw-canvas");
        if (c) { drawState.ctx.clearRect(0, 0, c.width, c.height); drawState.ctx.fillStyle = "#fff"; drawState.ctx.fillRect(0, 0, c.width, c.height); persistDraw(); }
        break;
      }
      case "draw-remove-img": {
        const sess = A.state.activeSession;
        const q = sess && getQ(sess.questionIds[sess.current]);
        if (q) { const cur = sess.answers[q.id] || { text: "", image: "" }; cur.image = ""; sess.answers[q.id] = cur; save(); render(); }
        break;
      }
      case "modal-close": closeModal(); break;
    }
  }
  function reportSelfEval(qid, level) {
    const s = ui.reportSession;
    if (!s) return;
    const q = getQ(qid);
    if (!q || !isSelf(q)) return;
    const prev = s.selfEval[qid];
    if (prev === level) return;
    // 改评先回滚上一次计入的进度，再由 recordOutcome 统一写入新结果
    if (prev) {
      const p = state.progress[qid];
      if (p) {
        p.attempts = Math.max(0, p.attempts - 1);
        if (prev === "correct") p.correct = Math.max(0, (p.correct || 0) - 1);
      }
    }
    s.selfEval[qid] = level;
    const idx = state.sessions.findIndex((x) => x.id === s.id);
    if (idx >= 0) state.sessions[idx].selfEval = Object.assign({}, s.selfEval);
    // 重新计算自评正确数，保持报告与历史记录一致
    let sc = 0;
    s.questionIds.forEach((id) => { const qq = getQ(id); if (qq && isSelf(qq) && s.selfEval[id] === "correct") sc++; });
    s.selfCorrect = sc; s.score = s.autoCorrect + sc;
    if (idx >= 0) { state.sessions[idx].selfCorrect = sc; state.sessions[idx].score = s.score; }
    recordOutcome(qid, level);
    save(true); render();
    toast("自评已更新并计入统计");
  }

  function refreshConfig() {
    if (ui.view !== "practice" && ui.view !== "exam") return;
    const tmp = document.createElement("div");
    tmp.innerHTML = A.configDynamicHtml(ui.view);
    const hint = $("#cfg-hint-wrap");
    const notices = $("#cfg-notices");
    const newHint = tmp.querySelector("#cfg-hint-wrap");
    const newNotices = tmp.querySelector("#cfg-notices");
    if (hint && newHint) hint.innerHTML = newHint.innerHTML;
    if (notices && newNotices) notices.innerHTML = newNotices.innerHTML;
    const btn = $('#cfg-dynamic [data-act="start-session"]');
    const newBtn = tmp.querySelector('[data-act="start-session"]');
    if (btn && newBtn) btn.disabled = newBtn.disabled;
  }

  // ---------- 全局事件 ----------
  document.addEventListener("click", (e) => {
    const nav = e.target.closest(".nav-item[data-view]");
    if (nav) { switchView(nav.dataset.view); return; }
    const actEl = e.target.closest("[data-act]");
    if (actEl) { e.preventDefault(); onAction(actEl.dataset.act, actEl); return; }
    if (e.target.id === "modal-backdrop") closeModal();
    if (e.target.id === "drawer-backdrop") { switchView(ui.view); }
  });
  let searchComposing = false;
  function applyBankSearch(value, caret) {
    ui.bankFilter.q = value; ui.bankFilter.limit = 60;
    render();
    const n = $("#bank-search");
    if (n) { n.focus(); if (caret != null) n.setSelectionRange(caret, caret); }
  }
  document.addEventListener("compositionstart", (e) => {
    if (e.target.id === "bank-search") searchComposing = true;
  });
  document.addEventListener("compositionend", (e) => {
    if (e.target.id === "bank-search") {
      searchComposing = false;
      applyBankSearch(e.target.value, e.target.selectionStart);
    }
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "bank-search") {
      if (searchComposing) return;
      applyBankSearch(t.value, t.selectionStart);
    } else if (t.id === "essay-ans") {
      const c = $("#essay-count"); if (c) c.textContent = t.value.length + " 字";
      A.captureEssay();
    } else if (t.dataset.blank !== undefined) {
      A.captureEssay();
    } else if (t.dataset.draftStem) {
      const d = parsedDrafts.find((x) => x.draftKey === t.dataset.draftStem); if (d) d.stem = t.value;
    } else if (t.dataset.draftAns) {
      const d = parsedDrafts.find((x) => x.draftKey === t.dataset.draftAns); if (d) d.answer = t.value;
    } else if (t.dataset.draftExp) {
      const d = parsedDrafts.find((x) => x.draftKey === t.dataset.draftExp); if (d) d.explanation = t.value;
    }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.cfgType) {
      const cfg = ui.view === "exam" ? ui.examCfg : ui.practiceCfg;
      if (t.checked && !cfg.types.includes(t.dataset.cfgType)) cfg.types.push(t.dataset.cfgType);
      if (!t.checked) cfg.types = cfg.types.filter((x) => x !== t.dataset.cfgType);
      cfg.types.sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
      refreshConfig();
    } else if (t.id === "cfg-count") {
      const cfg = ui.view === "exam" ? ui.examCfg : ui.practiceCfg;
      cfg.count = Math.max(1, Math.min(300, parseInt(t.value, 10) || 1));
      refreshConfig();
    } else if (t.id === "cfg-limit") {
      ui.examCfg.limitMin = parseInt(t.value, 10) || 0;
      refreshConfig();
    } else if (t.id === "cfg-only-unseen") {
      const cfg = ui.view === "exam" ? ui.examCfg : ui.practiceCfg;
      cfg.onlyUnseen = t.checked;
      refreshConfig();
    } else if (t.id === "bank-type") { ui.bankFilter.type = t.value; ui.bankFilter.limit = 60; render(); }
    else if (t.id === "bank-source") { ui.bankFilter.source = t.value; ui.bankFilter.limit = 60; render(); }
    else if (t.id === "bank-status") { ui.bankFilter.status = t.value; ui.bankFilter.limit = 60; render(); }
    else if (t.dataset.draftCheck) {
      const d = parsedDrafts.find((x) => x.draftKey === t.dataset.draftCheck); if (d) d.selected = t.checked;
      renderPdfPreview();
    } else if (t.dataset.draftType) {
      const d = parsedDrafts.find((x) => x.draftKey === t.dataset.draftType); if (d) d.type = t.value;
      renderPdfPreview();
    } else if (t.id === "draw-upload" && t.files && t.files[0]) {
      const file = t.files[0];
      if (file.size > 2.5 * 1024 * 1024) { toast("图片请控制在 2.5 MB 以内"); return; }
      const sessAtPick = A.state.activeSession;
      const qidAtPick = sessAtPick && sessAtPick.questionIds[sessAtPick.current];
      const reader = new FileReader();
      reader.onload = () => {
        const sess = A.state.activeSession;
        const q = sess && sess.questionIds[sess.current] === qidAtPick ? getQ(qidAtPick) : null;
        if (!q || !qidAtPick || sess.revealed[qidAtPick]) return;
        const cur = sess.answers[q.id] || { text: "", image: "" };
        cur.image = reader.result; sess.answers[q.id] = cur; save(); render();
      };
      reader.readAsDataURL(file);
    }
  });
  // 画板绘制
  document.addEventListener("pointerdown", (e) => {
    const c = e.target.closest("#draw-canvas");
    if (!c) return;
    e.preventDefault();
    const ctx = c.getContext("2d");
    const rect = c.getBoundingClientRect();
    const pos = (ev) => ({
      x: (ev.clientX - rect.left) * (c.width / rect.width),
      y: (ev.clientY - rect.top) * (c.height / rect.height),
    });
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = drawState.tool === "erase" ? 26 : 2.4;
    ctx.strokeStyle = drawState.tool === "erase" ? "#ffffff" : drawState.color;
    let drawing = true;
    ctx.lineTo(p.x + 0.01, p.y + 0.01); ctx.stroke();
    const move = (ev) => {
      if (!drawing) return;
      const q = pos(ev); ctx.lineTo(q.x, q.y); ctx.stroke();
    };
    const up = () => {
      drawing = false;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      persistDraw();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#modal-backdrop").hidden) closeModal();
    if (e.key === "Enter" && e.target.id === "bank-jump-input") { e.preventDefault(); jumpToBankQuestion(); return; }
    const sess = A.state.activeSession;
    if (!sess || ui.view !== "session" || !$("#modal-backdrop").hidden) return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    if (e.key === "ArrowLeft" && sess.current > 0) A.jumpTo(sess.current - 1);
    if (e.key === "ArrowRight" && sess.current < sess.questionIds.length - 1) A.jumpTo(sess.current + 1);
  });
  $("#modal-close").onclick = closeModal;
  $("#btn-import-pdf").onclick = openImportModal;
  $("#btn-add-q").onclick = () => openQuestionEditor(null);
  $("#mobile-menu").onclick = () => {
    $("#sidebar").classList.toggle("open");
    $("#drawer-backdrop").hidden = !$("#sidebar").classList.contains("open");
  };

  // 暴露视图给主渲染器
  A.renderBank = viewBank;
  A.renderHistory = viewHistory;

  // 启动
  if (state.activeSession && state.activeSession.submitted) {
    const last = state.sessions.find((s) => s.id === state.activeSession.id);
    if (last) { ui.reportSession = last; state.activeSession = null; save(true); ui.view = "report"; }
  } else if (state.activeSession) {
    ui.view = "session";
  }
  render();
})();
