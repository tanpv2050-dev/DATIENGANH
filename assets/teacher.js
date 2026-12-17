/* ============================================================================
 * XƯỞNG GIÁO ÁN WORD (.DOCX) -> TÍNH TỶ LỆ 25-30% TIẾNG ANH -> XUẤT PPTX
 * ============================================================================ */
const SUP_CHARS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻";
const SUB_CHARS = "₀₁₂₃₄₅₆₇₈₉₊₋₋";
const mapChemScript = (s, target) => s.replace(/[0-9+\-−]/g, c => target["0123456789+-−".indexOf(c)] || c);

async function unzipDocxXml(buf, entryName) {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = bytes.length - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("Không phải tệp nén ZIP/DOCX hợp lệ.");

  const totalEntries = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);

  for (let i = 0; i < totalEntries; i++) {
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    if (name === entryName) {
      const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
      const compressed = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) return new TextDecoder().decode(compressed);
      return await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error("Không tìm thấy word/document.xml trong giáo án.");
}

function extractDocBlocks(xmlStr) {
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const doc = new DOMParser().parseFromString(xmlStr, "application/xml");
  const byTag = (el, tag) => el.getElementsByTagNameNS(W_NS, tag);

  const parsePara = p => {
    let text = "", boldRuns = 0, totalRuns = 0;
    for (const r of byTag(p, "r")) {
      const rPr = byTag(r, "rPr")[0];
      const vAlign = rPr && byTag(rPr, "vertAlign")[0];
      const vVal = vAlign && vAlign.getAttributeNS(W_NS, "val");
      const bTag = rPr && byTag(rPr, "b")[0];
      let chunk = "";
      for (const node of r.childNodes) {
        if (node.localName === "t") chunk += node.textContent;
        else if (node.localName === "tab") chunk += " ";
        else if (node.localName === "br") chunk += "\n";
      }
      if (chunk.trim()) {
        totalRuns++;
        if (bTag && bTag.getAttributeNS(W_NS, "val") !== "0") boldRuns++;
      }
      text += vVal === "subscript" ? mapChemScript(chunk, SUB_CHARS) : vVal === "superscript" ? mapChemScript(chunk, SUP_CHARS) : chunk;
    }
    const pStyle = byTag(p, "pStyle")[0];
    const styleId = pStyle ? pStyle.getAttributeNS(W_NS, "val") : "";
    return {
      t: "p",
      s: text.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim(),
      bold: totalRuns > 0 && boldRuns === totalRuns,
      h: +((styleId.match(/^Heading(\d)/i) || [])[1] || 0),
      li: byTag(p, "numPr").length > 0
    };
  };

  const blocks = [];
  const body = byTag(doc, "body")[0];
  if (!body) return blocks;

  for (const child of body.children) {
    if (child.localName === "p") {
      const pObj = parsePara(child);
      if (pObj.s) blocks.push(pObj);
    } else if (child.localName === "tbl") {
      const rows = [];
      for (const tr of child.children) {
        if (tr.localName !== "tr") continue;
        const row = [];
        for (const tc of tr.children) {
          if (tc.localName !== "tc") continue;
          const gridSpan = byTag(tc, "gridSpan")[0];
          const span = gridSpan ? +gridSpan.getAttributeNS(W_NS, "val") : 1;
          const cellText = [...tc.children]
            .filter(x => x.localName === "p")
            .map(x => { const q = parsePara(x); return q.s ? (q.li ? "• " + q.s : q.s) : ""; })
            .filter(Boolean)
            .join("\n");
          row.push(cellText);
          for (let k = 1; k < span; k++) row.push("");
        }
        if (row.some(Boolean)) rows.push(row);
      }
      if (rows.length) blocks.push({ t: "tbl", rows });
    }
  }
  return blocks;
}

const SECTION_RULES = [
  ["ans", /^\W*(answers?\b|đáp án|suggested answer)/i],
  ["voc", /vocab|từ vựng|glossary|thuật ngữ/i],
  ["frm", /sentence frame|khung câu|sentence starter/i],
  ["obj", /objective|mục tiêu|yêu cầu cần đạt/i],
  ["fw", /lesson framework|framework|tiến trình|procedure/i],
  ["ws", /work ?sheet|phiếu|exercise|bài tập|exit ticket|homework/i],
  ["kp", /key points|nội dung chính/i]
];
const TASK_HEAD_RE = /^(I{1,3}|IV|V|VI{0,3})\.\s|^(task|exercise|bài|part)\s*\d/i;

function parseVocabBlocks(bs) {
  const out = [], seen = new Set();
  for (const b of bs) {
    let rows = [];
    if (b.t === "tbl") {
      const hdr = b.rows[0].map(x => x.toLowerCase());
      let eCol = hdr.findIndex(x => /english|term|word|từ|thuật ngữ/.test(x));
      let vCol = hdr.findIndex(x => /vietnam|nghĩa|việt/.test(x));
      let dCol = hdr.findIndex(x => /definition|example|sentence|định nghĩa|ví dụ|context/.test(x));
      if (eCol < 0) eCol = 0;
      if (vCol < 0) vCol = 1;
      if (dCol < 0) dCol = 2;
      rows = b.rows.slice(1).map(r => ({ en: r[eCol] || "", vi: r[vCol] || "", df: r[dCol] || "" }));
    } else if (b.s && b.s.includes("|")) {
      const parts = b.s.split("|").map(x => x.trim());
      rows = [{ en: parts[0] || "", vi: parts[1] || "", df: parts[2] || "" }];
    }
    for (const item of rows) {
      const key = item.en.toLowerCase().trim();
      if (key && key.length < 85 && !seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
  }
  return out;
}

function parseFrameBlocks(bs) {
  const groups = [];
  let cur = null;
  for (const b of bs) {
    if (b.t !== "p") continue;
    if (b.bold || b.lab) {
      cur = { g: b.s.replace(/^\d+\.\s*/, ""), it: [] };
      groups.push(cur);
    } else {
      if (!cur) { cur = { g: "Sentence frames", it: [] }; groups.push(cur); }
      b.s.split("\n").forEach(line => {
        const clean = line.replace(/^[•\-–]\s*/, "").trim();
        if (clean.length > 8) cur.it.push(clean);
      });
    }
  }
  return groups.filter(g => g.it.length);
}

function parseTaskBlocks(bs) {
  const list = [];
  let cur = null;
  const startNew = h => { cur = { h, it: [], tb: [] }; list.push(cur); };
  for (const b of bs) {
    if (b.t === "tbl") {
      if (!cur) startNew("Worksheet Table");
      cur.tb.push(b.rows);
      continue;
    }
    // Nhãn đáp án in đậm "A." "B." "C." "D." là lựa chọn của câu hỏi, không phải tiêu đề bài tập mới
    const isOptionLabel = /^([A-E][.)]?\s*)+$/.test(b.s);
    if (isOptionLabel) continue;
    if (b.lab || TASK_HEAD_RE.test(b.s)) {
      if (!cur || cur.it.length || cur.tb.length) startNew(b.s);
      else cur.h = /^\W*[A-Z]?\.?\s*(work ?sheets?|exercises?|homework)\W*$/i.test(cur.h) ? b.s : `${cur.h} – ${b.s}`;
    } else {
      if (!cur) startNew("Practice Exercise");
      cur.it.push(...b.s.split("\n").filter(Boolean));
    }
  }
  return list.filter(x => x.it.length || x.tb.length);
}

function parseLessonUnits(blocks) {
  const unitMap = new Map();
  let curUnit = null, curSec = null;

  for (const b of blocks) {
    const isLabel = b.t === "p" && (b.h > 0 || (b.bold && b.s.length < 95));
    if (isLabel && /^\W*(chapter|chương)\b/i.test(b.s)) {
      curUnit = null; curSec = null; continue;
    }
    if (isLabel && /^\W*(lesson|bài|topic|unit|chủ đề|tiết)\s*\d+/i.test(b.s)) {
      const m = b.s.toLowerCase().replace(/[^a-z0-9à-ỹ ]/g, "").match(/^(\S+)\s*(\d+)/);
      const key = m ? m[1] + m[2] : b.s;
      if (!unitMap.has(key)) {
        unitMap.set(key, {
          title: b.s,
          rawWords: 0,
          s: { voc: [], frm: [], obj: [], fw: [], ws: [], ans: [], kp: [] }
        });
      }
      curUnit = unitMap.get(key);
      curSec = null;
      continue;
    }
    if (b.t === "p" && b.h && b.h <= 2) { curUnit = null; curSec = null; continue; }
    if (!curUnit) continue;

    // Đếm tổng dung lượng từ trong bài
    const blockText = b.t === "p" ? b.s : b.rows.flat().join(" ");
    curUnit.rawWords += blockText.split(/\s+/).filter(Boolean).length;

    if (isLabel) {
      const matched = SECTION_RULES.find(r => r[1].test(b.s));
      if (matched) curSec = matched[0];
      else if (b.h) curSec = null;
      if (curSec) curUnit.s[curSec].push({ t: "p", lab: 1, bold: 1, s: b.s });
      continue;
    }
    if (curSec) curUnit.s[curSec].push(b);
  }

  const flatLines = bs => bs.filter(b => b.t === "p").flatMap(b => b.s.split("\n")).map(x => x.replace(/^[•\-–]\s*/, "").trim()).filter(x => x.length > 10);

  return [...unitMap.values()]
    .map(u => ({
      title: u.title,
      rawWords: Math.max(u.rawWords, 200),
      V: parseVocabBlocks(u.s.voc),
      F: parseFrameBlocks(u.s.frm),
      O: flatLines(u.s.obj),
      T: parseTaskBlocks(u.s.ws),
      KP: flatLines(u.s.kp),
      A: flatLines(u.s.ans)
    }))
    .filter(u => u.V.length || u.F.length || u.T.length);
}

/* ============================================================================
 * TÍNH TOÁN ĐỘ HỢP LÝ 25% – 30% TIẾNG ANH TRONG HỌC LIỆU ĐIỆN TỬ
 * ============================================================================ */
let parsedUnits = [], currentUnit = null, currentSlides = [], slideIdx = 0;

function countWords(str) {
  return String(str || "").split(/\s+/).filter(Boolean).length;
}

function getSelectedIndices(group) {
  return [...document.querySelectorAll(`#pick [data-g="${group}"]:checked`)].map(el => Number(el.dataset.i));
}

function calcEnglishRatio() {
  if (!currentUnit) return { pct: 0, enWords: 0, totalBase: 450 };
  const vIdx = getSelectedIndices("v");
  const fIdx = getSelectedIndices("f");
  const tIdx = getSelectedIndices("t");

  const allFrames = currentUnit.F.flatMap(g => g.it);
  let enWords = 0;
  vIdx.forEach(i => {
    const v = currentUnit.V[i];
    if (v) enWords += countWords(v.en) + Math.min(countWords(v.df), 12);
  });
  fIdx.forEach(i => {
    if (allFrames[i]) enWords += countWords(allFrames[i]);
  });
  tIdx.forEach(i => {
    const t = currentUnit.T[i];
    if (t) enWords += Math.min(countWords(t.it.slice(0, 4).join(" ")), 55);
  });

  // Quy đổi trên khung chuẩn 1 tiết học 45 phút (~420–480 từ cốt lõi trình chiếu/học liệu)
  const lessonBaseWords = Math.min(Math.max(Math.round(currentUnit.rawWords * 0.45), 360), 560);
  const pct = Math.min(100, Math.round((enWords / lessonBaseWords) * 1000) / 10);
  return { pct, enWords, totalBase: lessonBaseWords };
}

function updateRatioMeter() {
  const { pct, enWords, totalBase } = calcEnglishRatio();
  const fill = $("ratioFill");
  const status = $("ratioStatus");
  if (!fill || !status) return;

  fill.style.width = `${Math.min(100, pct)}%`;
  fill.className = "meter-fill";

  if (pct >= 25 && pct <= 30) {
    fill.classList.add("ok");
    status.innerHTML = `<span class="badge ok">Đạt chuẩn tối ưu (${pct}%)</span> — Khoảng <b>${enWords}/${totalBase}</b> từ tiếng Anh (từ mới + khung câu + bài tập), đúng vùng vàng <b>25% – 30%</b> (Content First).`;
  } else if (pct > 30 && pct <= 38) {
    fill.classList.add("warn");
    status.innerHTML = `<span class="badge warn">Hơi cao (${pct}%)</span> — Vượt ngưỡng 30% một chút. Có thể bỏ bớt 1–2 mục hoặc bấm <b>“Tự động cân chỉnh về 25–30%”</b>.`;
  } else if (pct > 38) {
    fill.classList.add("bad");
    status.innerHTML = `<span class="badge bad">Quá tải tiếng Anh (${pct}%)</span> — Dễ ảnh hưởng tiếp thu kiến thức bộ môn. Nên giảm bớt về chuẩn 25–30%.`;
  } else {
    fill.classList.add("warn");
    status.innerHTML = `<span class="badge warn">Chưa đủ chuẩn (${pct}%)</span> — Cần bổ sung thêm từ mới hoặc bài tập để đạt vùng <b>25% – 30%</b>.`;
  }
}

function autoBalance25to30() {
  if (!currentUnit) return;
  const allFrames = currentUnit.F.flatMap(g => g.it);
  // Bỏ chọn toàn bộ trước
  document.querySelectorAll('#pick input[type="checkbox"]').forEach(cb => { cb.checked = false; });

  // Ưu tiên chọn từ mới (tối đa 6-8 từ) -> khung câu (2-3 câu) -> bài tập (1-2 bài) đến khi chạm 26–29%
  const checkItem = (g, i) => {
    const el = document.querySelector(`#pick [data-g="${g}"][data-i="${i}"]`);
    if (el) el.checked = true;
  };

  for (let i = 0; i < currentUnit.V.length; i++) {
    if (calcEnglishRatio().pct >= 26.5) break;
    checkItem("v", i);
  }
  for (let i = 0; i < currentUnit.T.length; i++) {
    if (calcEnglishRatio().pct >= 27.5) break;
    checkItem("t", i);
  }
  for (let i = 0; i < allFrames.length; i++) {
    if (calcEnglishRatio().pct >= 28.5) break;
    checkItem("f", i);
  }
  updateRatioMeter();
  $("smsg").textContent = `Đã tự động cân chỉnh học liệu đạt tỷ lệ ${calcEnglishRatio().pct}% tiếng Anh (chuẩn 25–30%).`;
}

$("docx").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  $("smsg").textContent = "Đang đọc và bóc tách giáo án Word (.docx)...";
  try {
    const xml = await unzipDocxXml(await file.arrayBuffer(), "word/document.xml");
    const blocks = extractDocBlocks(xml);
    parsedUnits = parseLessonUnits(blocks);
  } catch (err) {
    parsedUnits = [];
    $("smsg").innerHTML = `<span style="color:var(--bad)">Lỗi đọc file: ${esc(err.message)}. Vui lòng chọn đúng tệp .docx.</span>`;
    return;
  }

  if (!parsedUnits.length) {
    $("unitWrap").hidden = true;
    $("bsel").hidden = true;
    $("smsg").textContent = "Không tìm thấy cấu trúc Lesson/Bài có từ vựng hoặc phiếu bài tập tiếng Anh trong tệp này.";
    return;
  }

  $("unitWrap").hidden = false;
  $("bsel").hidden = false;
  $("unit").innerHTML = parsedUnits
    .map((u, i) => `<option value="${i}">${esc(u.title)} (${u.V.length} từ mới · ${u.F.flatMap(g => g.it).length} khung câu · ${u.T.length} bài tập)</option>`)
    .join("");
  $("smsg").textContent = `Đã bóc tách thành công ${parsedUnits.length} bài học. Chọn bài và bấm “Phân tích & Đề xuất chuẩn 25–30% Tiếng Anh”.`;
};

$("bsel").onclick = () => {
  currentUnit = parsedUnits[Number($("unit").value)];
  if (!currentUnit) return;

  const allFrames = currentUnit.F.flatMap(g => g.it);
  $("pick").hidden = false;
  $("pbtn").hidden = false;

  $("pick").innerHTML = `
    <div class="meter-box">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <b>Thước đo độ hợp lý Tiếng Anh trong học liệu (Vùng chuẩn xanh: 25% – 30%)</b>
        <span class="mute">Nguyên tắc Content First – Kế hoạch 839/KH-LQĐ</span>
      </div>
      <div class="meter-track" title="Vùng vạch xanh đứt nét là mức chuẩn 25% - 30%">
        <div class="meter-target"></div>
        <div class="meter-fill" id="ratioFill" style="width:0%"></div>
      </div>
      <p id="ratioStatus" style="margin:4px 0 0"></p>
    </div>

    <div class="grid-2">
      <div class="card-mini">
        <b>1. Từ vựng mới (Key Vocabulary – ${currentUnit.V.length} từ)</b>
        <div style="max-height:220px;overflow:auto;margin-top:6px">
          ${currentUnit.V.map((v, i) => `<label style="display:block;margin:4px 0;font-size:.9rem">
            <input type="checkbox" style="width:auto" data-g="v" data-i="${i}"> <b>${esc(v.en)}</b> – <input type="text" data-vi="${i}" value="${esc(v.vi)}" placeholder="nghĩa tiếng Việt" style="width:45%;padding:2px 6px">
          </label>`).join("") || "<p class='mute'>Không có bảng từ vựng riêng.</p>"}
        </div>
      </div>

      <div class="card-mini">
        <b>2. Bài tập thực hành (Worksheets – ${currentUnit.T.length} phần)</b>
        <div style="max-height:220px;overflow:auto;margin-top:6px">
          ${currentUnit.T.map((t, i) => `<label style="display:block;margin:4px 0;font-size:.9rem">
            <input type="checkbox" style="width:auto" data-g="t" data-i="${i}"> <b>${esc(t.h.slice(0, 75))}</b> (${t.it.length} ý)
          </label>`).join("") || "<p class='mute'>Không có phiếu bài tập riêng.</p>"}
        </div>
      </div>
    </div>

    <div class="card-mini" style="margin-top:10px">
      <b>3. Khung câu giao tiếp khoa học (Student Sentence Frames – ${allFrames.length} câu)</b>
      <div style="max-height:170px;overflow:auto;margin-top:6px">
        ${allFrames.map((f, i) => `<label style="display:block;margin:4px 0;font-size:.9rem">
          <input type="checkbox" style="width:auto" data-g="f" data-i="${i}"> ${esc(f)}
        </label>`).join("") || "<p class='mute'>Không có khung câu mẫu.</p>"}
      </div>
    </div>
  `;

  $("pick").oninput = e => { const x = e.target.dataset && e.target.dataset.vi; if (x !== undefined) currentUnit.V[+x].vi = e.target.value; };
  $("pick").onchange = updateRatioMeter;
  autoBalance25to30();
};

$("bauto").onclick = autoBalance25to30;

/* ============================================================================
 * DỰNG SLIDE BÀI GIẢNG & XUẤT FILE POWERPOINT (.PPTX)
 * ============================================================================ */
function buildLessonSlides() {
  if (!currentUnit) return [];
  const vSel = getSelectedIndices("v").map(i => currentUnit.V[i]).filter(Boolean);
  const allFrames = currentUnit.F.flatMap(g => g.it);
  const fSel = getSelectedIndices("f").map(i => allFrames[i]).filter(Boolean);
  const tSel = getSelectedIndices("t").map(i => currentUnit.T[i]).filter(Boolean);
  const ratio = calcEnglishRatio().pct;
  const cleanTitle = currentUnit.title.replace(/^\W*(lesson|bài|topic|unit)\s*\d+[\s.:–-]*/i, "") || currentUnit.title;

  const slides = [];
  // Slide 1: Tiêu đề
  slides.push({
    kind: "title",
    title: cleanTitle,
    sub: `Bilingual STEM-CLIL Lesson · Mức tích hợp tiếng Anh: ${ratio}% (Chuẩn 25–30%)`
  });

  // Slide 2: Mục tiêu bài học
  slides.push({
    kind: "list",
    title: "1. Learning Objectives (Mục tiêu bài học)",
    sub: "Content First – English as a Supportive Tool:",
    items: currentUnit.O.length
      ? currentUnit.O.slice(0, 4)
      : [
          `Nắm vững kiến thức trọng tâm chủ đề "${cleanTitle}".`,
          `Sử dụng chính xác ${vSel.length} thuật ngữ tiếng Anh chuyên ngành trong ngữ cảnh.`,
          "Hoàn thành phiếu bài tập song ngữ và trình bày ngắn gọn bằng tiếng Anh."
        ],
    note: "Gợi ý giáo viên: Giới thiệu mục tiêu bằng tiếng Việt, nhấn mạnh các từ khóa tiếng Anh."
  });

  // Slide 3+: Bảng từ mới (chia mỗi slide 5 từ cho dễ nhìn trên máy chiếu)
  for (let i = 0; i < vSel.length; i += 5) {
    const chunk = vSel.slice(i, i + 5);
    slides.push({
      kind: "table",
      vocab: true,
      title: `2. Key Vocabulary – Từ vựng mới (${i + 1}–${i + chunk.length}/${vSel.length})`,
      headers: ["English Term", "Nghĩa tiếng Việt", "Definition / Context"],
      rows: chunk.map(v => [v.en, v.vi, v.df || "—"]),
      note: "Giáo viên bấm vào từ tiếng Anh khi trình chiếu trực tiếp để phát âm mẫu cho học sinh lặp lại."
    });
  }

  // Slide Khung câu giao tiếp
  if (fSel.length) {
    slides.push({
      kind: "list",
      title: "3. Scientific Sentence Frames (Khung câu giao tiếp)",
      sub: "Học sinh thảo luận nhóm và điền thông tin phù hợp:",
      items: fSel.slice(0, 6),
      note: "Cho học sinh luyện nói theo cặp (Pair-work) trong 3–5 phút."
    });
  }

  // Slide Bài tập thực hành
  tSel.forEach((task, idx) => {
    if (task.it.length) {
      slides.push({
        kind: "list",
        title: `4. Practice Exercise ${idx + 1}: ${task.h.slice(0, 55)}`,
        sub: "Read carefully and complete the task:",
        items: task.it.slice(0, 6),
        note: currentUnit.A.length ? "Đáp án tham khảo trong giáo án:\n" + currentUnit.A.slice(0, 6).join("\n") : ""
      });
    }
    if (task.tb.length) {
      const tbl = task.tb[0];
      slides.push({
        kind: "table",
        title: `4. Practice Table: ${task.h.slice(0, 55)}`,
        headers: tbl[0] || ["Col 1", "Col 2"],
        rows: tbl.slice(1, 7),
        note: "Học sinh hoàn thành bảng trên phiếu học tập hoặc trên cổng học liệu điện tử."
      });
    }
  });

  // Slide Tổng kết & Exit Ticket
  slides.push({
    kind: "list",
    title: "5. Wrap-up & Exit Ticket (Tổng kết cuối tiết)",
    sub: "Complete one sentence before leaving class:",
    items: [
      "Today I learned that ...",
      vSel[0] ? `In chemistry/science, "${vSel[0].en}" means ...` : "The key concept of today's lesson is ...",
      "Truy cập cổng học liệu điện tử bằng Mã lớp để ôn tập từ vựng và làm Quiz."
    ]
  });

  currentSlides = slides;
  return slides;
}

// Trình chiếu trực tiếp trên trình duyệt
const presStyle = document.createElement("style");
presStyle.textContent = `
  #pres{position:fixed;inset:0;z-index:30;background:#0b3b38;color:#fff;display:flex;flex-direction:column;padding:20px 5vw}
  #pres h2{font-size:clamp(1.5rem,4vw,2.7rem);margin:.2em 0;color:#f5b82e}
  #pres .sb{flex:1;overflow:auto}
  #pres li{font-size:clamp(1.1rem,2.4vw,1.75rem);margin:.45em 0;line-height:1.45}
  #pres table{font-size:clamp(.95rem,1.9vw,1.35rem);background:rgba(255,255,255,.06)}
  #pres td,#pres th{border-color:#2f6b66;padding:10px}
  #pres th{background:#14524d;color:#f5b82e}
  #pres button{background:#14524d;color:#fff;border-color:#2f6b66}
  #pres .nt{background:#06201e;border-radius:8px;padding:10px 14px;font-size:.95rem;white-space:pre-wrap;margin-top:8px}
`;
document.head.append(presStyle);

function renderPresentationSlide() {
  const s = currentSlides[slideIdx];
  const P = $("pres");
  const wrapEn = x => `<span class="en" tabindex="0">${esc(x)}</span>`;
  let bodyHtml = "";

  if (s.kind === "title") {
    bodyHtml = `<div style="margin-top:12vh">
      <h2 style="font-size:clamp(2.1rem,5.5vw,4rem);color:#fff">${esc(s.title)}</h2>
      <p style="font-size:1.35rem;color:#f5b82e">${esc(s.sub)}</p>
    </div>`;
  } else {
    bodyHtml = `<h2>${esc(s.title)}</h2>` + (s.sub ? `<p style="opacity:.9">${wrapEn(s.sub)}</p>` : "");
    if (s.kind === "list") {
      bodyHtml += `<ul>${s.items.map(it => `<li>${wrapEn(it)}</li>`).join("")}</ul>`;
    } else {
      bodyHtml += `<div class="scroll"><table>
        <tr>${s.headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr>
        ${s.rows.map(r => `<tr>${r.map(c => `<td>${wrapEn(c)}</td>`).join("")}</tr>`).join("")}
      </table></div>`;
    }
  }

  P.innerHTML = `
    <div class="sb">${bodyHtml}</div>
    <div class="nt" ${P.dataset.showNote ? "" : "hidden"}><b>Ghi chú giáo viên:</b> ${esc(s.note || "Không có ghi chú.")}</div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">
      <button id="pp">◀ Slide trước</button>
      <span><b>${slideIdx + 1} / ${currentSlides.length}</b></span>
      <button id="pn">Slide sau ▶</button>
      <button id="pt">📝 Ghi chú GV</button>
      <button id="pf">⛶ Toàn màn hình</button>
      <button id="px">✕ Thoát</button>
      <span style="opacity:.75;font-size:.9rem">Chạm vào chữ tiếng Anh trên slide để đọc mẫu</span>
    </div>
  `;
  $("pp").onclick = () => stepSlide(-1);
  $("pn").onclick = () => stepSlide(1);
  $("px").onclick = closePresentation;
  $("pt").onclick = () => { P.dataset.showNote = P.dataset.showNote ? "" : "1"; renderPresentationSlide(); };
  $("pf").onclick = () => P.requestFullscreen && P.requestFullscreen();
}

function stepSlide(delta) {
  slideIdx = Math.max(0, Math.min(currentSlides.length - 1, slideIdx + delta));
  renderPresentationSlide();
}

function closePresentation() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("pres").hidden = true;
  if (document.fullscreenElement) document.exitFullscreen();
}

document.addEventListener("keydown", e => {
  if ($("pres").hidden) return;
  if (e.key === "ArrowRight" || e.key === "PageDown") stepSlide(1);
  if (e.key === "ArrowLeft" || e.key === "PageUp") stepSlide(-1);
  if (e.key === "Escape") closePresentation();
});

$("bshow").onclick = () => {
  if (!currentUnit) return;
  buildLessonSlides();
  slideIdx = 0;
  $("pres").hidden = false;
  renderPresentationSlide();
};

// Xuất file PowerPoint (.pptx) chuẩn 16:9
function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

$("bppt").onclick = async () => {
  if (!currentUnit) return;
  buildLessonSlides();
  $("smsg").textContent = "Đang khởi tạo tệp PowerPoint (.pptx)...";

  try {
    if (!window.PptxGenJS) {
      // Thử tải từ file nội bộ trên GitHub repo trước, nếu không có thì tải từ CDN
      try {
        await loadScriptOnce("./pptxgen.bundle.js");
      } catch (_) {
        await loadScriptOnce("https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js");
      }
    }

    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    const C_TEAL = "0F766E", C_AMBER = "F2A900", C_INK = "12202B", C_MUTE = "52636F";

    currentSlides.forEach(s => {
      const sd = pptx.addSlide();
      if (s.kind === "title") {
        sd.background = { color: C_TEAL };
        sd.addText(s.title, { x: 0.7, y: 2.2, w: 11.9, h: 1.8, fontSize: 38, bold: true, color: "FFFFFF", fontFace: "Calibri" });
        sd.addText(s.sub, { x: 0.7, y: 4.1, w: 11.9, h: 0.7, fontSize: 20, color: C_AMBER, fontFace: "Calibri" });
      } else {
        sd.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.14, fill: { color: C_TEAL } });
        sd.addText(s.title, { x: 0.6, y: 0.3, w: 12.1, h: 0.85, fontSize: 28, bold: true, color: C_TEAL, fontFace: "Calibri" });
        let topY = 1.25;
        if (s.sub) {
          sd.addText(s.sub, { x: 0.6, y: 1.15, w: 12.1, h: 0.55, fontSize: 16, italic: true, color: C_MUTE, fontFace: "Calibri" });
          topY = 1.8;
        }
        if (s.kind === "list") {
          sd.addText(
            s.items.map(txt => ({ text: txt, options: { bullet: true, breakLine: true } })),
            { x: 0.7, y: topY, w: 11.9, h: 5.2 - (topY - 1.25), fontSize: s.items.length > 5 ? 19 : 23, color: C_INK, fontFace: "Calibri", valign: "top", paraSpaceAfter: 8 }
          );
        } else {
          sd.addTable(
            [
              s.headers.map(h => ({ text: h, options: { bold: true, color: "FFFFFF", fill: { color: C_TEAL } } })),
              ...s.rows.map(r => r.map((cell, ci) => {
                const txt = String(cell || "");
                // Slide từ vựng: cột tiếng Anh có nút 🔊 gắn liên kết đọc mẫu (bấm khi ở chế độ Slide Show, cần Internet)
                if (s.vocab && ci === 0 && txt) {
                  const url = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=" + encodeURIComponent(txt.replace(/\s*\(.*?\)\s*/g, " ").trim());
                  return { text: [
                    { text: "\uD83D\uDD0A ", options: { hyperlink: { url, tooltip: "Nghe phát âm: " + txt } } },
                    { text: txt }
                  ] };
                }
                return { text: txt };
              }))
            ],
            { x: 0.6, y: topY, w: 12.1, fontSize: 14, fontFace: "Calibri", border: { type: "solid", color: "CFDBE2", pt: 0.5 }, valign: "top" }
          );
        }
      }
      if (s.vocab) sd.addText("\uD83D\uDD0A Bấm biểu tượng loa cạnh từ để nghe phát âm (chế độ Trình chiếu, cần Internet).", { x: 0.6, y: 7.0, w: 12.1, h: 0.35, fontSize: 12, italic: true, color: C_MUTE, fontFace: "Calibri" });
      if (s.note) sd.addNotes(s.note);
    });

    const safeName = (currentUnit.title.replace(/[^\w\s-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "CLIL_Lesson") + ".pptx";
    await pptx.writeFile({ fileName: safeName });
    $("smsg").innerHTML = `<span style="color:var(--ok)">✓ Đã xuất tệp PowerPoint <b>${esc(safeName)}</b> thành công!</span>`;
  } catch (err) {
    $("smsg").innerHTML = `<span style="color:var(--bad)">Không tải được thư viện tạo PowerPoint (cần kết nối Internet hoặc đặt tệp pptxgen.bundle.js cùng thư mục GitHub). Thầy/cô có thể dùng nút “Trình chiếu trực tiếp trên lớp”.</span>`;
  }
};

// Lưu học liệu từ Xưởng giáo án vào lớp cho học sinh học
$("bsave").onclick = async () => {
  if (!currentUnit) return;
  if (!authToken) {
    $("teacherDetails").open = true;
    $("smsg").innerHTML = `<span style="color:var(--warn)">Vui lòng đăng nhập tài khoản Giáo viên ở mục 4 bên dưới trước khi lưu bài vào lớp.</span>`;
    return;
  }
  const targetClass = $("lcls").value;
  if (!targetClass) {
    $("smsg").textContent = "Thầy/cô cần tạo ít nhất một lớp học ở mục 4 trước khi lưu bài.";
    return;
  }

  const vSel = getSelectedIndices("v").map(i => currentUnit.V[i]).filter(Boolean);
  const allFrames = currentUnit.F.flatMap(g => g.it);
  const fSel = getSelectedIndices("f").map(i => allFrames[i]).filter(Boolean);
  const tSel = getSelectedIndices("t").map(i => currentUnit.T[i]).filter(Boolean);
  const ratioPct = calcEnglishRatio().pct + "%";

  // (Câu hỏi trắc nghiệm từ vựng do trang Học sinh tự dựng từ danh sách vocab, nên không cần gửi kèm.)

  const lockedSub = (teacherProfile && teacherProfile.subject) || currentSub;
  if (teacherProfile && teacherProfile.subject && currentSub !== teacherProfile.subject) {
    $("smsg").innerHTML = `<span style="color:var(--bad)">Tài khoản của bạn thuộc môn <b>${esc(teacherProfile.subject)}</b>, không thể lưu bài của môn <b>${esc(currentSub)}</b>.</span>`;
    return;
  }
  // Nội dung bài (text): mục tiêu + khung câu + bài tập đã chọn.
  // Nếu giáo án không có mục tiêu và thầy/cô chỉ tick từ vựng thì text từng bị rỗng -> backend báo
  // "Thiếu tiêu đề hoặc nội dung bài học". Nay có phương án dự phòng để luôn có nội dung hợp lệ.
  const clean = s => String(s == null ? "" : s).replace(/[|\r]+/g, " ").trim();
  let lessonLines = [
    ...currentUnit.O.slice(0, 3),
    ...fSel,
    ...tSel.flatMap(t => [t.h, ...t.it.slice(0, 4)])
  ].map(clean).filter(Boolean);
  if (!lessonLines.length) lessonLines = vSel.map(v => clean(v.df)).filter(Boolean);                   // câu định nghĩa/ngữ cảnh của từ vựng
  if (!lessonLines.length) lessonLines = vSel.map(v => `${clean(v.en)} – ${clean(v.vi)}`).filter(x => x !== " – ");
  if (!lessonLines.length) {
    $("smsg").innerHTML = `<span style="color:var(--bad)">Chưa chọn mục nào để lưu. Hãy tích ít nhất một từ vựng, khung câu hoặc bài tập (hoặc bấm “Tự động cân chỉnh”).</span>`;
    return;
  }
  const lessonPayload = {
    code: targetClass,
    subject: lockedSub,
    title: `${currentUnit.title} [EN: ${ratioPct}]`,
    text: lessonLines.join("\n"),
    vocab: vSel.map(v => [v.en, v.vi, v.df || ""].map(clean).join("|")).join("\n")
  };

  $("smsg").textContent = "Đang đồng bộ học liệu lên lớp...";
  const res = await callApi("saveLesson", { l: lessonPayload });
  if (res.err) {
    $("smsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
  } else {
    $("smsg").innerHTML = `<span style="color:var(--ok)">✓ Đã lưu bài học (tỷ lệ tiếng Anh ${ratioPct}) vào lớp <b>${esc(targetClass)}</b>. Học sinh có thể nhập mã lớp để học ngay!</span>`;
    refreshTeacherDashboard();
  }
};

/* ============================================================================
 * KHU VỰC QUẢN TRỊ GIÁO VIÊN & CẤU HÌNH APPS SCRIPT
 * ============================================================================ */
function initSubjectSelects() {
  const opts = Object.keys(SUBJECT_DATA).map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
  $("regSub").innerHTML = opts;
  $("csub").innerHTML = opts;
  $("lsub").innerHTML = opts;
  if ($("m_sub")) $("m_sub").innerHTML = opts;
}

function openLoginModal() {
  $("loginModal").hidden = false;
  setTimeout(() => $("m_em").focus(), 40);
}
function closeLoginModal() {
  $("loginModal").hidden = true;
  $("m_msg").textContent = "";
}
function enterTeacherPortal(email, profile) {
  teacherProfile = profile || { email, subject: "Hóa học", classes: "" };
  const assignedSub = teacherProfile.subject || "Hóa học";
  if (SUBJECT_DATA[assignedSub]) {
    currentSub = assignedSub;
    appState.lastSub = assignedSub;
    saveStore("clilHubV3", appState);
    
  }
  $("csub").value = assignedSub;
  $("lsub").value = assignedSub;
  $("csub").disabled = true;
  $("lsub").disabled = true;
  $("teacherSection").hidden = false;
  $("teacherWork").hidden = false;
  $("teacherDetails").open = true;
  $("tlog").hidden = true;
  $("tpan").hidden = false;
  $("openLoginModalBtn").textContent = `✓ Quản trị ${assignedSub} (${email.split("@")[0]})`;
  $("tmsg").innerHTML = `<span style="color:var(--ok)">✓ Đã mở toàn bộ không gian học tập giảng dạy môn <b>${esc(assignedSub)}</b>.</span>`;
  refreshTeacherDashboard();
  $("teacherSection").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("openLoginModalBtn").onclick = () => {
  if (authToken) {
    $("teacherSection").hidden = false;
    $("teacherSection").scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    openLoginModal();
  }
};
$("closeLoginModalBtn").onclick = closeLoginModal;
$("loginModal").onclick = e => { if (e.target === $("loginModal")) closeLoginModal(); };

$("m_submitBtn").onclick = async () => {
  const email = $("m_em").value.trim().toLowerCase();
  const pw = $("m_pw").value;
  $("m_msg").textContent = "Đang xác thực tài khoản...";
  const res = await callApi("login", { email, pw });
  if (res.err) {
    $("m_msg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  authToken = res.token;
  $("m_pw").value = "";
  closeLoginModal();
  enterTeacherPortal(email, res.profile);
};

if (location.hash === "#login" || location.hash === "#teacher-login") {
  openLoginModal(false);
}

$("saveApiBtn").onclick = async () => {
  const url = $("apiUrlInput").value.trim();
  if (url && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(url)) {
    $("apiMsg").innerHTML = `<span style="color:var(--bad)">URL chưa đúng định dạng Web App của Google Apps Script (phải bắt đầu bằng https://script.google.com/macros/s/... và kết thúc bằng /exec).</span>`;
    return;
  }
  appState.apiUrl = url;
  saveStore("clilHubV3", appState);
  updateConnBadge();
  if (url) {
    $("apiMsg").textContent = "Đang kiểm tra kết nối tới Google Apps Script...";
    try {
      const r = await fetch(url);
      const j = await r.json();
      $("apiMsg").innerHTML = j.ok
        ? `<span style="color:var(--ok)">✓ Kết nối thành công với ${esc(j.service || "Apps Script")}!</span>`
        : `<span style="color:var(--warn)">Đã lưu URL nhưng phản hồi chưa chuẩn. Kiểm tra quyền truy cập Anyone khi Deploy.</span>`;
    } catch (_) {
      $("apiMsg").innerHTML = `<span style="color:var(--warn)">Đã lưu URL. Hãy thử đăng nhập hoặc vào lớp để kiểm tra truyền dữ liệu.</span>`;
    }
  } else {
    $("apiMsg").textContent = "Đã chuyển về chế độ lưu cục bộ trên trình duyệt.";
  }
};

$("clearApiBtn").onclick = () => {
  appState.apiUrl = "";
  saveStore("clilHubV3", appState);
  updateConnBadge();
  $("apiMsg").textContent = "Đã xóa URL tùy chỉnh, hệ thống dùng chế độ mặc định.";
};

async function refreshTeacherDashboard() {
  const res = await callApi("myData");
  if (res.err) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  teacherProfile = res.profile || teacherProfile;
  if (teacherProfile) {
    $("profEmail").textContent = teacherProfile.email;
    $("profSub").textContent = teacherProfile.subject || "Hóa học";
    $("profCls").textContent = teacherProfile.classes || "(Tất cả lớp đã tạo)";
    $("csub").value = teacherProfile.subject || "Hóa học";
    $("lsub").value = teacherProfile.subject || "Hóa học";
  }

  const assignedCls = String((teacherProfile && teacherProfile.classes) || "")
    .split(/[,;\s]+/)
    .map(x => x.trim().toUpperCase())
    .filter(Boolean);
  const allClasses = res.classes || [];
  const classes = assignedCls.length
    ? allClasses.filter(c => assignedCls.includes(String(c.code || "").toUpperCase()))
    : allClasses;
  const subFilter = (teacherProfile && teacherProfile.subject) || "";
  const lessons = (res.lessons || []).filter(l => !subFilter || !l.subject || l.subject === subFilter);
  const totalStuCodes = classes.reduce((acc, c) => acc + String(c.studentCodes || "").split(/[,;\s\n]+/).filter(Boolean).length, 0);

  if ($("subSpaceStats")) {
    $("subSpaceStats").innerHTML = `
      <div>Môn phụ trách<br><strong>${esc(subFilter || currentSub)}</strong></div>
      <div>Lớp học quản lý<br><strong>${classes.length}</strong></div>
      <div>Danh sách mã HS<br><strong>${totalStuCodes}</strong></div>
      <div>Học liệu đã xuất bản<br><strong>${lessons.length}</strong></div>
    `;
  }

  $("tcls").innerHTML =
    `<tr><th>Mã lớp</th><th>Tên lớp</th><th>Môn</th><th>Mã HS đã gắn</th><th>Số bài</th><th>Thao tác</th></tr>` +
    classes.map(c => {
      const stuList = String(c.studentCodes || "").split(/[,;\s\n]+/).filter(Boolean);
      const lesCount = lessons.filter(l => l.code === c.code).length;
      return `<tr>
        <td><b>${esc(c.code)}</b></td>
        <td>${esc(c.name)}</td>
        <td>${esc(c.subject || subFilter)}</td>
        <td>${stuList.length ? stuList.length + " mã HS" : "Mở theo mã lớp"}</td>
        <td>${lesCount}</td>
        <td style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="sm" data-stu="${esc(c.code)}" data-stulist="${esc(c.studentCodes || "")}">Mã HS</button>
          <button class="sm" data-stufile="${esc(c.code)}" data-stulist="${esc(c.studentCodes || "")}">Nhập file</button>
          <button class="sm" data-copy="${esc(c.code)}">Chép link</button>
          <button class="sm" data-delcls="${esc(c.code)}">Xóa</button>
        </td>
      </tr>`;
    }).join("");

  $("lcls").innerHTML = classes.map(c => `<option value="${esc(c.code)}">${esc(c.name)} (${esc(c.code)})</option>`).join("");

  $("tles").innerHTML =
    `<tr><th>Tiêu đề bài học</th><th>Lớp</th><th>Môn</th><th>Tỷ lệ Tiếng Anh</th><th></th></tr>` +
    lessons.map(l => `<tr>
      <td>${esc(l.title)}</td>
      <td><b>${esc(l.code)}</b></td>
      <td>${esc(l.subject || "")}</td>
      <td><span class="badge ok">${esc((String(l.title || "").match(/\[EN:\s*([^\]]+)\]/) || [])[1] || "CLIL")}</span></td>
      <td><button class="sm" data-delles="${esc(l.id)}">Xóa</button></td>
    </tr>`).join("");
}

$("bin").onclick = async () => {
  const email = $("em").value.trim().toLowerCase();
  const pw = $("pw").value;
  $("tmsg").textContent = "Đang xác thực tài khoản...";
  const res = await callApi("login", { email, pw });
  if (res.err) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  authToken = res.token;
  $("pw").value = "";
  enterTeacherPortal(email, res.profile);
};

$("breg").onclick = async () => {
  const email = $("admEm").value.trim().toLowerCase();
  const pw = $("admPw").value;
  const subject = $("regSub").value;
  const classes = $("regCls").value.trim();
  const key = $("rk").value.trim();
  $("tmsg").textContent = "Đang tạo tài khoản giáo viên theo Môn + Lớp...";
  const res = await callApi("register", { email, pw, subject, classes, key });
  if (res.err) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  $("admEm").value = "";
  $("admPw").value = "";
  $("regCls").value = "";
  $("rk").value = "";
  $("tmsg").innerHTML = `<span style="color:var(--ok)">✓ Quản trị nhà trường đã tạo tài khoản <b>${esc(email)}</b> cho môn <b>${esc(subject)}</b> (Lớp: <b>${esc(classes || "Tự chọn")}</b>).</span>`;
};

$("bout").onclick = async () => {
  await callApi("logout");
  authToken = "";
  teacherProfile = null;
  $("csub").disabled = false;
  $("lsub").disabled = false;
  $("tpan").hidden = true;
  $("tlog").hidden = false;
  $("teacherSection").hidden = true;
  $("openLoginModalBtn").textContent = "🔐 Đăng nhập Giáo viên";
};

$("bcls").onclick = async () => {
  const name = $("cn").value.trim();
  if (!name) { $("tmsg").textContent = "Vui lòng nhập tên lớp."; return; }
  const res = await callApi("saveClass", {
    name,
    code: $("ccode").value.trim(),
    subject: $("csub").value,
    studentCodes: $("cstu").value.trim()
  });
  if (res.err) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  $("cn").value = "";
  $("ccode").value = "";
  $("cstu").value = "";
  $("tmsg").innerHTML = `<span style="color:var(--ok)">✓ Đã tạo lớp thành công! Mã vào lớp cho học sinh: <b>${esc(res.code)}</b></span>`;
  refreshTeacherDashboard();
};

$("tcls").onclick = async e => {
  const fileBtn = e.target.closest("[data-stufile]");
  if (fileBtn) { pickStudentFile(fileBtn.dataset.stufile, fileBtn.dataset.stulist || ""); return; }
  const stuBtn = e.target.closest("[data-stu]");
  const copyBtn = e.target.closest("[data-copy]");
  const delBtn = e.target.closest("[data-delcls]");
  if (stuBtn) {
    const code = stuBtn.dataset.stu;
    const nextList = prompt(`Cập nhật danh sách mã học sinh / SBD cho lớp ${code} (cách nhau bởi dấu phẩy):`, stuBtn.dataset.stulist || "");
    if (nextList !== null) {
      const r = await callApi("updateClassStudents", { code, studentCodes: nextList.trim().toUpperCase() });
      $("tmsg").innerHTML = r.err ? `<span style="color:var(--bad)">${esc(r.err)}</span>` : `<span style="color:var(--ok)">✓ Đã cập nhật danh sách mã HS lớp <b>${esc(code)}</b>.</span>`;
      refreshTeacherDashboard();
    }
    return;
  }
  if (copyBtn) {
    const shareUrl = `${location.href.split("#")[0]}#lop-${copyBtn.dataset.copy}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      $("tmsg").textContent = `Đã sao chép liên kết vào lớp: ${shareUrl}`;
    } catch (_) {
      $("tmsg").textContent = `Liên kết vào lớp: ${shareUrl}`;
    }
  }
  if (delBtn && confirm(`Xóa lớp ${delBtn.dataset.delcls} và toàn bộ học liệu của lớp này?`)) {
    const r = await callApi("delClass", { code: delBtn.dataset.delcls });
    $("tmsg").textContent = r.err || "Đã xóa lớp.";
    refreshTeacherDashboard();
  }
};

$("bles").onclick = async () => {
  const code = $("lcls").value;
  const title = $("lti").value.trim();
  const text = $("ltx").value.trim();
  const vocab = $("lvo").value.trim();
  const allowedSub = (teacherProfile && teacherProfile.subject) || $("lsub").value;
  const chosenSub = $("lsub").value;
  if (!code || !title || !text) {
    $("tmsg").textContent = "Cần chọn lớp, nhập tiêu đề và nội dung học liệu.";
    return;
  }
  if (teacherProfile && teacherProfile.subject && chosenSub !== teacherProfile.subject) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">Chỉ giáo viên môn <b>${esc(teacherProfile.subject)}</b> mới được cập nhật học liệu cho môn này.</span>`;
    return;
  }
  const r = await callApi("saveLesson", {
    l: { code, subject: allowedSub, title, text, vocab, exercises: "[]", enRatio: "Thủ công" }
  });
  if (r.err) {
    $("tmsg").innerHTML = `<span style="color:var(--bad)">${esc(r.err)}</span>`;
    return;
  }
  $("lti").value = "";
  $("ltx").value = "";
  $("lvo").value = "";
  $("tmsg").innerHTML = `<span style="color:var(--ok)">✓ Đã lưu bài học vào lớp ${esc(code)}.</span>`;
  refreshTeacherDashboard();
};

$("tles").onclick = async e => {
  const delBtn = e.target.closest("[data-delles]");
  if (delBtn) {
    await callApi("delLesson", { id: delBtn.dataset.delles });
    refreshTeacherDashboard();
  }
};

/* ============================================================================
 * KHỞI CHẠY ỨNG DỤNG
 * ============================================================================ */

/* ============================================================================
 * TIỆN ÍCH KHÔNG GIAN LỚP HỌC (TIMER · RANDOM PICKER · NHIỆM VỤ LỚP)
 * ============================================================================ */
let timerSec = 300, timerInterval = null;
function renderTimer() {
  const m = String(Math.floor(timerSec / 60)).padStart(2, "0");
  const s = String(timerSec % 60).padStart(2, "0");
  $("timerDisplay").textContent = `${m}:${s}`;
}
document.querySelectorAll("[data-preset]").forEach(btn => {
  btn.onclick = () => {
    clearInterval(timerInterval);
    timerInterval = null;
    timerSec = Number(btn.dataset.preset) || 300;
    renderTimer();
  };
});
$("timerStartBtn").onclick = () => {
  if (timerInterval || timerSec <= 0) return;
  timerInterval = setInterval(() => {
    timerSec--;
    renderTimer();
    if (timerSec <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      if ("speechSynthesis" in window) speakEn("Time is up! Let's share your answer.");
    }
  }, 1000);
};
$("timerPauseBtn").onclick = () => {
  clearInterval(timerInterval);
  timerInterval = null;
};
$("timerResetBtn").onclick = () => {
  clearInterval(timerInterval);
  timerInterval = null;
  timerSec = 300;
  renderTimer();
};

const CLIL_PROMPTS = [
  "Can you explain this concept in one simple sentence?",
  "How does this term relate to real life?",
  "What is the key difference between the two processes?",
  "Who can give an example using today's vocabulary?"
];
$("pickStudentBtn").onclick = () => {
  const items = $("poolInput").value.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  if (!items.length) { $("randomPickOut").textContent = "Chưa có mã HS hoặc nhóm"; return; }
  const chosen = items[Math.floor(Math.random() * items.length)];
  $("randomPickOut").innerHTML = `🎯 <span>${esc(chosen)}</span>`;
};
$("pickPromptBtn").onclick = () => {
  const p = CLIL_PROMPTS[Math.floor(Math.random() * CLIL_PROMPTS.length)];
  $("randomPickOut").innerHTML = `<span class="en" tabindex="0">${esc(p)}</span>`;
  speakEn(p);
};

let classTasks = loadStore("clilClassTasksV1", [
  { text: "Đọc to 3 thuật ngữ tiếng Anh trọng tâm của bài", done: false },
  { text: "Thảo luận nhóm 5 phút & hoàn thành phiếu bài tập", done: false }
]);
function renderTasks() {
  saveStore("clilClassTasksV1", classTasks);
  $("taskList").innerHTML = classTasks.map((t, i) => `
    <div class="task-item ${t.done ? "done" : ""}">
      <label style="display:flex;align-items:center;gap:6px;margin:0;cursor:pointer;flex:1">
        <input type="checkbox" style="width:auto;margin:0" data-chk="${i}" ${t.done ? "checked" : ""}>
        <span>${esc(t.text)}</span>
      </label>
      <button class="sm" data-deltask="${i}" aria-label="Xóa">✕</button>
    </div>
  `).join("");
}
$("addTaskBtn").onclick = () => {
  const val = $("taskInput").value.trim();
  if (!val) return;
  classTasks.unshift({ text: val, done: false });
  $("taskInput").value = "";
  renderTasks();
};
$("taskInput").onkeydown = e => { if (e.key === "Enter") $("addTaskBtn").click(); };
$("taskList").onchange = e => {
  const chk = e.target.closest("[data-chk]");
  if (chk) { classTasks[Number(chk.dataset.chk)].done = chk.checked; renderTasks(); }
};
$("taskList").onclick = e => {
  const del = e.target.closest("[data-deltask]");
  if (del) { classTasks.splice(Number(del.dataset.deltask), 1); renderTasks(); }
};
renderTimer();
renderTasks();


/* ============================================================================
 * HOẠT ĐỘNG NHÓM & NHẬT KÝ ĐIỆN TỬ HỌC TẬP CỦA HỌC SINH
 * ============================================================================ */
let groupState = loadStore("clilGroupStateV1", { count: 4, teams: [], scores: {} });

function buildGroups() {
  const count = Math.max(2, Math.min(8, Number($("groupCountSel").value) || 4));
  const rawPool = $("poolInput").value.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  const pool = shuffleArr(rawPool.length ? rawPool : ["HS 1", "HS 2", "HS 3", "HS 4", "HS 5", "HS 6", "HS 7", "HS 8"]);
  const teams = Array.from({ length: count }, (_, idx) => ({
    name: `Nhóm ${idx + 1}`,
    members: []
  }));
  pool.forEach((m, i) => {
    teams[i % count].members.push(m);
  });
  const nextScores = {};
  teams.forEach(t => { nextScores[t.name] = groupState.scores[t.name] || 0; });
  groupState = { count, teams, scores: nextScores };
  saveStore("clilGroupStateV1", groupState);
  renderGroupsBoard();
}

function renderGroupsBoard() {
  if (!groupState.teams || !groupState.teams.length) {
    buildGroups();
    return;
  }
  $("groupCountSel").value = String(groupState.count || 4);
  $("groupsBoard").innerHTML = groupState.teams.map(t => {
    const pts = groupState.scores[t.name] || 0;
    return `
      <div class="grp-card">
        <div class="grp-head">
          <b>${esc(t.name)}</b>
          <span class="grp-pts" id="gpts_${esc(t.name)}">${pts} đ</span>
        </div>
        <p class="mute" style="margin:0 0 8px;min-height:38px">${t.members.length ? esc(t.members.join(", ")) : "Chưa có thành viên"}</p>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="sm teal" data-addpts="${esc(t.name)}" data-delta="1">+1</button>
          <button class="sm teal" data-addpts="${esc(t.name)}" data-delta="2">+2</button>
          <button class="sm" data-addpts="${esc(t.name)}" data-delta="-1">-1</button>
        </div>
      </div>
    `;
  }).join("");
}

$("shuffleGroupsBtn").onclick = buildGroups;
$("groupCountSel").onchange = buildGroups;
$("resetGroupPtsBtn").onclick = () => {
  Object.keys(groupState.scores).forEach(k => { groupState.scores[k] = 0; });
  saveStore("clilGroupStateV1", groupState);
  renderGroupsBoard();
};
$("groupsBoard").onclick = e => {
  const btn = e.target.closest("[data-addpts]");
  if (!btn) return;
  const gName = btn.dataset.addpts;
  const delta = Number(btn.dataset.delta) || 0;
  groupState.scores[gName] = Math.max(0, (groupState.scores[gName] || 0) + delta);
  saveStore("clilGroupStateV1", groupState);
  renderGroupsBoard();
};

let studentJournals = loadStore("clilStudentJournalV1", []);
function renderJournals() {
  saveStore("clilStudentJournalV1", studentJournals);
  if (!studentJournals.length) {
    $("journalList").innerHTML = `<p class="mute" style="margin:4px 0">Chưa có bản ghi nhật ký học tập nào. Hãy nhập nội dung và bấm “Lưu vào Nhật ký điện tử”.</p>`;
    return;
  }
  $("journalList").innerHTML = studentJournals.map((j, idx) => `
    <div class="journal-item">
      <div class="journal-meta">
        <span><b>${esc(j.stu || "Học sinh")}</b> · <span class="badge">${esc(j.sub || currentSub)}</span> · <span class="badge ok">${esc(j.mood)}</span></span>
        <span>${esc(j.time)} <button class="sm" data-delj="${idx}" aria-label="Xóa nhật ký">✕</button></span>
      </div>
      <p style="margin:6px 0 2px"><span class="en" tabindex="0">${esc(j.learned)}</span></p>
      ${j.question ? `<p class="mute" style="margin:2px 0 0"><b>Câu hỏi / Băn khoăn:</b> ${esc(j.question)}</p>` : ""}
    </div>
  `).join("");
}

$("saveJournalBtn").onclick = () => {
  const learned = $("jLearned").value.trim();
  if (!learned) {
    alert("Vui lòng nhập nội dung kiến thức hoặc thuật ngữ em đã nắm được.");
    return;
  }
  const activeStuCode = "";
  const stu = $("jStuCode").value.trim().toUpperCase() || activeStuCode || "Học sinh";
  const mood = $("jMood").value;
  const question = $("jQuestion").value.trim();
  const now = new Date();
  const timeStr = `${now.toLocaleDateString("vi-VN")} ${now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;

  studentJournals.unshift({
    stu,
    sub: currentSub,
    mood,
    learned,
    question,
    time: timeStr
  });
  $("jLearned").value = "";
  $("jQuestion").value = "";
  renderJournals();
};

$("clearJournalBtn").onclick = () => {
  if (!studentJournals.length) return;
  if (confirm("Xóa toàn bộ nhật ký điện tử học tập đang lưu trên trình duyệt này?")) {
    studentJournals = [];
    renderJournals();
  }
};

$("journalList").onclick = e => {
  const del = e.target.closest("[data-delj]");
  if (!del) return;
  studentJournals.splice(Number(del.dataset.delj), 1);
  renderJournals();
};


function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v) {
  const s = String(v == null ? "" : v).replace(/"/g, '""');
  return `"${s}"`;
}

$("exportGroupsCsvBtn").onclick = () => {
  if (!groupState.teams || !groupState.teams.length) {
    alert("Chưa có dữ liệu nhóm để xuất.");
    return;
  }
  const rows = [
    ["Nhóm", "Điểm", "Thành viên / Mã HS"].map(csvCell).join(",")
  ];
  groupState.teams.forEach(t => {
    const pts = groupState.scores[t.name] || 0;
    rows.push([t.name, pts, (t.members || []).join("; ")].map(csvCell).join(","));
  });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`diem_hoat_dong_nhom_${stamp}.csv`, "\uFEFF" + rows.join("\r\n"), "text/csv;charset=utf-8;");
};

$("exportJournalCsvBtn").onclick = () => {
  if (!studentJournals.length) {
    alert("Chưa có bản ghi nhật ký điện tử nào để xuất.");
    return;
  }
  const rows = [
    ["Thời gian", "Mã HS / Nhóm", "Môn học", "Mức độ tự đánh giá", "Kiến thức & Thuật ngữ tiếng Anh", "Câu hỏi / Băn khoăn"].map(csvCell).join(",")
  ];
  studentJournals.forEach(j => {
    rows.push([
      j.time || "",
      j.stu || "",
      j.sub || "",
      j.mood || "",
      j.learned || "",
      j.question || ""
    ].map(csvCell).join(","));
  });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`nhat_ky_hoc_tap_clil_${stamp}.csv`, "\uFEFF" + rows.join("\r\n"), "text/csv;charset=utf-8;");
};

$("exportJournalTxtBtn").onclick = () => {
  if (!studentJournals.length) {
    alert("Chưa có bản ghi nhật ký điện tử nào để xuất.");
    return;
  }
  const lines = [
    "BÁO CÁO NHẬT KÝ ĐIỆN TỬ HỌC TẬP (STEM-CLIL)",
    "==========================================",
    ""
  ];
  studentJournals.forEach((j, idx) => {
    lines.push(`${idx + 1}. [${j.time || ""}] ${j.stu || "Học sinh"} | Môn: ${j.sub || ""} | Đánh giá: ${j.mood || ""}`);
    lines.push(`   - Kiến thức & thuật ngữ: ${j.learned || ""}`);
    if (j.question) lines.push(`   - Câu hỏi / Băn khoăn: ${j.question}`);
    lines.push("");
  });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`nhat_ky_hoc_tap_clil_${stamp}.txt`, lines.join("\r\n"), "text/plain;charset=utf-8;");
};

renderGroupsBoard();
renderJournals();
initSubjectSelects();
updateConnBadge();
// Khung kết nối Apps Script chỉ hiện khi chưa cấu hình URL hoặc khi mở trang với ?setup=1
$("connCard").style.display = (!getApiUrl() || /[?&]setup=1/.test(location.search)) ? "" : "none";
if (!authToken) openLoginModal();

/* ===== Nhập danh sách mã học sinh từ file (.xlsx, .csv, .txt): mỗi mã một ô/dòng ===== */
let stuFileInput = null;
function pickStudentFile(code, current) {
  if (!stuFileInput) {
    stuFileInput = document.createElement("input");
    stuFileInput.type = "file"; stuFileInput.accept = ".xlsx,.csv,.txt"; stuFileInput.hidden = true;
    document.body.append(stuFileInput);
  }
  stuFileInput.value = "";
  stuFileInput.onchange = async () => {
    const f = stuFileInput.files[0]; if (!f) return;
    $("tmsg").textContent = "Đang đọc file…";
    let raw = "";
    try {
      const dx = s => String(s == null ? "" : s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
      const HDR = /^m[ãa]\s/i;   // cột có tiêu đề bắt đầu bằng "Mã" (Mã học sinh / SBD)
      if (/\.xlsx$/i.test(f.name)) {
        const buf = await f.arrayBuffer();
        const ssx = await unzipDocxXml(buf, "xl/sharedStrings.xml").catch(() => ""), shx = await unzipDocxXml(buf, "xl/worksheets/sheet1.xml");
        const ss = [...ssx.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => dx(x[1])).join(""));
        const cells = [...shx.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(m => {
          const ref = (m[1].match(/r="([A-Z]+)(\d+)"/) || []), t = (m[1].match(/t="(\w+)"/) || [])[1], body = m[2] || "", v = (body.match(/<v>([^<]*)<\/v>/) || [])[1], is = (body.match(/<t[^>]*>([^<]*)<\/t>/) || [])[1];
          return { col: ref[1], row: +ref[2], val: t === "s" ? ss[+v] : (t === "inlineStr" ? dx(is) : dx(v)) };
        });
        const h = cells.find(c => HDR.test(String(c.val || "").trim()));
        raw = h ? cells.filter(c => c.col === h.col && c.row > h.row).map(c => c.val || "").join(" ")
                : [...ss, ...cells.filter(c => c.val).map(c => c.val)].join(" ");
      } else {
        const txt = await f.text(), rows = txt.split(/\r?\n/).map(l => l.split(/[,;\t]/).map(x => x.trim()));
        const hi = rows.findIndex(r => r.some(c => HDR.test(c))), ci = hi >= 0 ? rows[hi].findIndex(c => HDR.test(c)) : -1;
        raw = hi >= 0 ? rows.slice(hi + 1).map(r => r[ci] || "").join(" ") : txt;
      }
    } catch (err) { $("tmsg").innerHTML = `<span style="color:var(--bad)">Không đọc được file. Hãy lưu lại dạng .xlsx hoặc .csv.</span>`; return; }
    const found = [...new Set(raw.split(/[\s,;\t]+/).map(x => x.trim().toUpperCase()).filter(x => /^[A-Z0-9_-]{3,20}$/.test(x) && /\d/.test(x)))];
    if (!found.length) { $("tmsg").innerHTML = `<span style="color:var(--bad)">Không tìm thấy mã học sinh nào (mã cần có chữ số, mỗi mã một ô hoặc một dòng).</span>`; return; }
    const old = current.split(/[\s,;]+/).filter(Boolean), merged = [...new Set([...old, ...found])], added = merged.length - old.length;
    if (!confirm(`Tìm thấy ${found.length} mã trong file (${added} mã mới). Bấm OK để thêm vào danh sách lớp ${code} (không xóa mã cũ).`)) { $("tmsg").textContent = "Đã hủy."; return; }
    const r = await callApi("updateClassStudents", { code, studentCodes: merged.join(", ") });
    $("tmsg").innerHTML = r.err ? `<span style="color:var(--bad)">${esc(r.err)}</span>` : `<span style="color:var(--ok)">✓ Lớp <b>${esc(code)}</b> hiện có ${merged.length} mã học sinh (thêm ${added}).</span>`;
    refreshTeacherDashboard();
  };
  stuFileInput.click();
}

/* ============================================================================
 * TẢI GIÁO ÁN POWERPOINT (.pptx): bóc từ mới, khung câu, mục tiêu, bài tập, ý chính
 * Từ mới được đính kèm vào bài học và học sinh nghe được từng từ hoặc cả bộ từ mới.
 * ============================================================================ */
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P_RE = {
  voc: /vocab|key terms?|new words?|key words?|từ (mới|vựng)|glossary|thuật ngữ|terminology/i,
  frm: /sentence (frames?|starters?)|useful (phrases|expressions)|khung câu|mẫu câu|classroom english|phrases/i,
  obj: /objectives?|mục tiêu|learning goals?|yêu cầu cần đạt|i can\b/i,
  task: /practice|exercise|worksheet|quiz|your turn|exit ticket|homework|bài tập|task|reflection|check with|warm-?up/i
};
const P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
async function readPptxSlides(buf) {
  const slides = [];
  const txt = p => { let o = ""; for (const c of p.childNodes) { if (c.localName === "br") o += " "; else if (c.localName === "r" || c.localName === "fld") o += [...c.getElementsByTagNameNS(A_NS, "t")].map(t => t.textContent).join(""); } return o.replace(/\s+/g, " ").trim(); };
  for (let n = 1; n <= 300; n++) {
    let xml; try { xml = await unzipDocxXml(buf, `ppt/slides/slide${n}.xml`); } catch (_) { break; }
    const doc = new DOMParser().parseFromString(xml, "application/xml"), tables = [], items = [];
    for (const tbl of doc.getElementsByTagNameNS(A_NS, "tbl"))
      tables.push([...tbl.getElementsByTagNameNS(A_NS, "tr")].map(tr => [...tr.getElementsByTagNameNS(A_NS, "tc")].map(tc => [...tc.getElementsByTagNameNS(A_NS, "p")].map(txt).filter(Boolean).join(" "))));
    for (const sp of doc.getElementsByTagNameNS(P_NS, "sp")) {   // chỉ hộp chữ; bảng nằm trong graphicFrame
      const ph = sp.getElementsByTagNameNS(P_NS, "ph")[0], pt = (ph && ph.getAttribute("type")) || "";
      if (/^(ftr|sldNum|dt)$/.test(pt)) continue;
      for (const p of sp.getElementsByTagNameNS(A_NS, "p")) {
        const t = txt(p); if (!t) continue;
        const sz = Math.max(0, ...[...p.getElementsByTagNameNS(A_NS, "rPr")].map(r => +r.getAttribute("sz") || 0));
        items.push({ t, sz, title: /^(title|ctrTitle)$/.test(pt) });
      }
    }
    const clean = items.filter(x => !/\|\s*\d+\s*$/.test(x.t));   // bỏ chân trang dạng "… | 4"
    let ti = clean.findIndex(x => x.title);
    if (ti < 0) { const m = Math.max(0, ...clean.map(x => x.sz)); ti = clean.findIndex(x => x.sz === m); }
    if (ti < 0) ti = 0;
    slides.push({ n, title: clean[ti] ? clean[ti].t : "", lines: clean.filter((_, i) => i !== ti).map(x => x.t), tables });
  }
  return slides;
}

/* Bài giảng lý thuyết không có slide "Vocabulary": gợi ý thuật ngữ từ chính nội dung các slide */
function autoTerms(slides) {
  const STOP = /^(by|to|of|in|on|at|with|from|a mental|introduction|summary|review|outline|overview|objectives?|chapter|contents?|questions?|exercises?|examples?|recall|remember|now|note|answer|problems?|practice|conclusion|thank|references?)\b|\b(exercise|solution|zero|rules?)\b/i;
  const COMMON = /^(general|several|special|natural|typical|normal|usual|actual|central|total|final|local|equal|animal|original|additional|critical|physical|material|different|identical|between|because|structure|molecule)s?$/;
  const found = new Map(), all = [];
  const norm = t => (/^[A-Z][a-z]+(\s[a-z]+)*$/.test(t) ? t.toLowerCase() : t);
  const cut = l => { const w = l.split(/\s+/); return w.length > 30 ? w.slice(0, 30).join(" ") + "…" : l; };
  const add = (t, line, sc) => {
    t = norm(t.replace(/^(?:the|an?|one|two|three|four)\s+/i, "").replace(/[\s,.;:]+$/, "").trim()); const k = t.toLowerCase().replace(/s$/, ""), w = t.split(/\s+/).length;
    if (t.length < 4 || w > 4 || STOP.test(t) || /\d/.test(t)) return;
    const o = found.get(k); if (o) { o.sc += sc; if ((!o.df || o.df.length < 25) && (line || "").length >= 25) o.df = cut(line); return; }
    found.set(k, { en: t, vi: "", df: cut(line || ""), sc });
  };
  const re1 = /\b(?:called|labell?ed|known as|termed|named|defined as)\s+(?:an?\s+|the\s+)?([A-Za-z][A-Za-z\- ]{2,40}?)(?=\s*[,.;:)“”"]|\s+(?:and|or|if|when|which|because|that)\b|\s*$)/gi;
  const re2 = /[“"]([A-Za-z][A-Za-z\- ]{3,28})[”"]/g;
  const re3 = /:\s*([A-Za-z][A-Za-z\- ]{3,30}?)\s+or\s+([a-z][A-Za-z\-]{4,20})\s*$/;
  slides.forEach(s => {
    const lines = [...s.lines, ...s.tables.flat(2)];
    if (s.title && s.title.split(/\s+/).length <= 3) add(s.title, lines.find(l => l.length > 25) || "", 3);
    lines.forEach(l => { all.push(l); let m; re1.lastIndex = 0; re2.lastIndex = 0;
      while ((m = re1.exec(l))) add(m[1], l, 4);
      while ((m = re2.exec(l))) add(m[1], l, 2);
      if ((m = re3.exec(l))) { add(m[1], l, 3); add(m[2], l, 3); } });
  });
  const freq = {};
  all.join(" ").toLowerCase().replace(/[^a-z\- ]+/g, " ").split(/\s+/).forEach(w => { w = w.replace(/^-+|-+$/g, ""); if (w.length >= 6 && !COMMON.test(w) && /(mer|ism|ation|ity|ic|al|ous|ory|ene|ane|ose|ase|ide|ate|yl|er|or)s?$/.test(w)) freq[w] = (freq[w] || 0) + 1; });
  Object.keys(freq).filter(w => freq[w] >= (w.length >= 10 ? 2 : w.length >= 8 ? 3 : 4) && ![...found.keys()].some(k => k.includes(w.replace(/s$/, "")))).forEach(w => add(w, all.find(l => l.toLowerCase().includes(w)) || "", freq[w]));
  return [...found.values()].sort((a, b) => b.sc - a.sc).slice(0, 24).map(({ en, vi, df }) => ({ en, vi, df }));
}
function pptxToUnit(slides, fileName) {
  const U = { title: (slides[0] && slides[0].title) || fileName.replace(/\.pptx$/i, ""), rawWords: 0, V: [], F: [], O: [], T: [], KP: [], A: [] };
  const vocBlocks = [], isHdr = r => r.some(c => /english|term|word|từ|thuật ngữ|vietnam|nghĩa|meaning|việt/i.test(c));
  slides.forEach((s, idx) => {
    U.rawWords += [s.title, ...s.lines, ...s.tables.flat(2)].join(" ").split(/\s+/).filter(Boolean).length;
    const lines = s.lines.map(x => x.replace(/^[•\-–·\d.)\s]+/, "").trim()).filter(Boolean);
    if (idx === 0 && !s.tables.length && lines.length < 3) { if (s.title) U.title = [s.title, ...lines.slice(0, 1)].join(/[:：]$/.test(s.title) ? " " : " – "); return; }
    if (P_RE.voc.test(s.title)) {
      s.tables.forEach(t => { if (t.length) vocBlocks.push({ t: "tbl", rows: isHdr(t[0]) ? t : [["English", "Vietnamese", "Definition"], ...t] }); });
      lines.forEach(l => {
        const m = l.split(/\s+[–—-]\s+|\s*[:|]\s+|\t/).map(x => x.trim());
        if (m.length >= 2) vocBlocks.push({ t: "p", s: m.slice(0, 3).join("|") });
        else if (/[·,;]/.test(l) && l.split(/[·,;]/).length > 1) l.split(/[·,;]/).map(x => x.trim()).filter(Boolean).forEach(w => vocBlocks.push({ t: "p", s: w + "|" }));
        else if (l.length < 60) vocBlocks.push({ t: "p", s: l + "|" });
      });
    } else if (P_RE.frm.test(s.title)) {
      const it = lines.filter(x => x.length > 8); if (it.length) U.F.push({ g: s.title, it });
    } else if (P_RE.obj.test(s.title)) {
      U.O.push(...lines.filter(x => x.length > 10));
    } else if (P_RE.task.test(s.title)) {
      if (lines.length || s.tables.length) U.T.push({ h: s.title, it: lines, tb: s.tables });
    } else {
      U.KP.push(...lines.filter(x => x.length > 10));
    }
  });
  U.V = parseVocabBlocks(vocBlocks);
  if (!U.V.length) { U.V = autoTerms(slides); U.auto = U.V.length > 0; }
  U.rawWords = Math.max(U.rawWords, 200);
  return U;
}
$("pptx").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  $("smsg").textContent = "Đang đọc và bóc tách giáo án PowerPoint (.pptx)...";
  try {
    const slides = await readPptxSlides(await file.arrayBuffer());
    if (!slides.length) throw new Error("không tìm thấy slide nào");
    const u = pptxToUnit(slides, file.name);
    parsedUnits = (u.V.length || u.F.length || u.T.length || u.KP.length) ? [u] : [];
  } catch (err) {
    parsedUnits = [];
    $("smsg").innerHTML = `<span style="color:var(--bad)">Lỗi đọc file: ${esc(err.message)}. Vui lòng chọn đúng tệp .pptx (không phải .ppt).</span>`;
    return;
  }
  if (!parsedUnits.length) { $("unitWrap").hidden = true; $("bsel").hidden = true; $("smsg").textContent = "Không tìm thấy nội dung giáo án trong tệp này."; return; }
  const u = parsedUnits[0];
  $("unitWrap").hidden = false; $("bsel").hidden = false;
  $("unit").innerHTML = `<option value="0">${esc(u.title)} (${u.V.length} từ mới · ${u.F.flatMap(g => g.it).length} khung câu · ${u.T.length} bài tập)</option>`;
  $("smsg").innerHTML = u.auto
    ? `Bài giảng không có slide từ vựng nên hệ thống <b>gợi ý ${u.V.length} thuật ngữ</b> từ nội dung các slide (nghĩa tiếng Việt để trống). Bấm “Phân tích &amp; Đề xuất…”, điền nghĩa ngay trong danh sách, rồi lưu vào lớp.`
    : u.V.length
    ? `Đã đọc ${u.V.length} từ mới từ PowerPoint. Bấm “Phân tích &amp; Đề xuất…”, chọn từ rồi “Lưu học liệu vào lớp”: học sinh sẽ nghe được từng từ hoặc cả bộ từ mới.`
    : `<span style="color:var(--warn,#a60)">Chưa thấy slide từ mới. Đặt tiêu đề slide là “Vocabulary”, “Key Terms” hoặc “Từ vựng”, mỗi dòng dạng <b>term – nghĩa</b> hoặc dùng bảng 3 cột English | Vietnamese | Definition.</span>`;
};
