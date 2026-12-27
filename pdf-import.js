/* 浏览器端 PDF 题库导入：文字层提取 + 逐题预览确认 */
(function () {
  "use strict";

  const TYPE_WORDS = {
    "单选题": "single", "单选": "single", "多选题": "multi", "多选": "multi",
    "判断题": "judge", "判断": "judge", "简答题": "short", "简答": "short",
    "画图题": "draw", "画图": "draw", "分录题": "entry", "分录": "entry",
  };
  const LABEL_RE = /(正确答案|参考答案|答案解析|教师批语|我的答案|解析[:：])/;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function extractLines(pdf, onProgress) {
    const out = [];
    return (async function loop() {
      for (let p = 1; p <= pdf.numPages; p++) {
        if (onProgress) onProgress(p, pdf.numPages);
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        const rows = [];
        for (const it of tc.items) {
          if (!it.str || !it.str.trim()) continue;
          const x = it.transform[4];
          const y = it.transform[5];
          let row = rows.find((r) => Math.abs(r.y - y) < 7);
          if (!row) { row = { y: y, items: [] }; rows.push(row); }
          row.items.push({ x: x, str: it.str });
        }
        rows.sort((a, b) => b.y - a.y);
        for (const r of rows) {
          r.items.sort((a, b) => a.x - b.x);
          let text = r.items.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim();
          if (text) out.push({ page: p, y: r.y, text: text });
        }
      }
      return out;
    })();
  }

  function parseLines(lines, filename) {
    let expected = 1;
    let sectionType = null;
    let cur = null;
    let field = "stem";
    const questions = [];

    function flush() {
      if (!cur) return;
      const stemParts = cur.stemParts.join(" ").replace(/\s+/g, " ").trim();
      let options = cur.options.slice();
      let answer = null;
      const ansRaw = cur.ansParts.join(" ").trim();
      if (cur.type === "single" || cur.type === "multi") {
        const m = ansRaw.match(/([A-H])(?:\s*[,，、]\s*([A-H]))*/);
        if (m) answer = m[0].replace(/\s+/g, "");
      } else if (cur.type === "judge") {
        if (/^(对|正确|True|T|√)/i.test(ansRaw)) answer = "对";
        else if (/^(错|错误|False|F|×)/i.test(ansRaw)) answer = "错";
      }
      questions.push({
        id: "",
        source: "导入：" + filename.replace(/\.pdf$/i, ""),
        sourceFile: filename,
        num: cur.num,
        type: cur.type || "single",
        typeLabel: ({
          single: "单选题", multi: "多选题", judge: "判断题",
          short: "简答题", draw: "画图题", entry: "分录题"
        })[cur.type] || "单选题",
        stem: stemParts,
        options: cur.type === "judge" ? ["对", "错"] : options,
        answer: answer,
        refAnswer: (cur.type === "short" || cur.type === "draw" || cur.type === "entry") ? ansRaw : null,
        rubric: cur.rubricParts.join(" ").trim() || null,
        explanation: cur.expParts.join("\n").trim() || null,
        refImage: null,
        blanks: null,
        code: null,
        intro: null,
        custom: true,
        imported: true,
      });
      cur = null;
      field = "stem";
    }

    function readLabel(line) {
      const found = [];
      const re = /(我的答案|正确答案|参考答案|答案解析|教师批语|解析[:：])/g;
      let m;
      while ((m = re.exec(line)) !== null) found.push({ key: m[1], start: m.index, end: m.index + m[1].length });
      if (!found.length) return null;
      found.sort((a, b) => a.start - b.start);
      return {
        before: line.slice(0, found[0].start).trim(),
        items: found.map((f, i) => ({
          key: f.key,
          text: line.slice(f.end, i + 1 < found.length ? found[i + 1].start : line.length).replace(/^[\s:：]+/, "").trim()
        }))
      };
    }

    for (const ln of lines) {
      const t = ln.text.replace(/\s+/g, " ").trim();
      if (!t) continue;

      const sec = t.match(/^[一二三四五六七八九十]+\s*[.、]?\s*(单选题|多选题|判断题|简答题|画图题|分录题)/);
      if (sec) { flush(); sectionType = TYPE_WORDS[sec[1]]; expected = 1; continue; }

      const qm = t.match(/^\s*(\d{1,3})\s*[.、]\s*(?:[（(]?\s*(单选题|多选题|判断题|简答题|画图题|分录题)\s*[）)]\s*)?(.*)$/);
      if (qm && Number(qm[1]) === expected) {
        flush();
        cur = {
          num: expected,
          type: qm[2] ? TYPE_WORDS[qm[2]] : (sectionType || "single"),
          stemParts: [qm[3].replace(/^[）)\s]+/, "").trim()].filter(Boolean),
          options: [], optKeys: [], ansParts: [], expParts: [], rubricParts: [],
        };
        expected++;
        if (cur.type === "judge") cur.options = ["对", "错"];
        continue;
      }
      if (!cur) continue;

      const lbl = readLabel(t);
      if (lbl) {
        if (lbl.before && field === "opt" && cur.options.length) cur.options[cur.options.length - 1] += " " + lbl.before;
        for (const it of lbl.items) {
          if (it.key === "我的答案") { field = "my"; }
          else if (it.key === "正确答案" || it.key === "参考答案") {
            field = "ans"; if (it.text) cur.ansParts.push(it.text);
          } else if (it.key === "答案解析" || it.key === "解析:") {
            field = "exp"; if (it.text) cur.expParts.push(it.text);
          } else if (it.key === "教师批语") {
            field = "rub"; if (it.text) cur.rubricParts.push(it.text.replace(/该题目由AI助教批阅/g, "").trim());
          }
        }
        continue;
      }

      if (field === "stem" || field === "opt") {
        if (cur.type === "single" || cur.type === "multi") {
          const om = t.match(/^\s*([A-H])\s*[.、]\s*(.*)$/);
          if (om && !cur.optKeys.includes(om[1])) {
            cur.optKeys.push(om[1]); cur.options.push(om[2].trim()); field = "opt"; continue;
          }
          if (field === "opt" && cur.options.length) { cur.options[cur.options.length - 1] += " " + t; continue; }
        }
        cur.stemParts.push(t);
      } else if (field === "ans") cur.ansParts.push(t);
      else if (field === "exp") cur.expParts.push(t);
      else if (field === "rub") cur.rubricParts.push(t);
    }
    flush();
    return questions;
  }

  async function parsePdfFile(file, onProgress) {
    if (!window.pdfjsLib) throw new Error("PDF 解析组件未加载");
    if (window.pdfjsLib.GlobalWorkerOptions && location.protocol !== "file:") {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    }
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const lines = await extractLines(pdf, onProgress);
    const meaningful = lines.filter((l) => l.text.replace(/[\s\d.、·-]/g, "").length >= 2);
    const questions = parseLines(lines, file.name);
    return { pages: pdf.numPages, lineCount: meaningful.length, questions: questions };
  }

  window.PdfImporter = { parsePdfFile: parsePdfFile, esc: esc };
})();
