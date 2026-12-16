/* ============================================================================
 * HIỂN THỊ MÔN HỌC, FLASHCARD & QUIZ
 * ============================================================================ */
function renderTabs() {
  $("tabs").innerHTML = "";
  Object.keys(SUBJECT_DATA).forEach(sub => {
    const btn = document.createElement("button");
    btn.textContent = `${sub} · ${SUBJECT_DATA[sub].en}`;
    btn.setAttribute("aria-pressed", sub === currentSub);
    btn.onclick = () => {
      currentSub = sub;
      cardIdx = 0;
      cardFlipped = false;
      appState.lastSub = sub;
      saveStore("clilHubV3", appState);
      renderSubjectView();
    };
    $("tabs").append(btn);
  });
}

function renderCard() {
  const list = SUBJECT_DATA[currentSub].t;
  const item = list[cardIdx];
  $("card").innerHTML = cardFlipped
    ? `<b>${esc(item[1])}</b><span>${esc(item[3])}</span><i>"${esc(item[4])}"</i><span class="mute">${cardIdx + 1}/${list.length}</span>`
    : `<b>${esc(item[0])}</b><span>${esc(item[2])}</span><span class="mute">Chạm để lật xem nghĩa &amp; ví dụ (${cardIdx + 1}/${list.length})</span>`;
}

function renderSubjectView() {
  renderTabs();
  const d = SUBJECT_DATA[currentSub];
  renderCard();
  $("tbl").innerHTML =
    `<tr><th>Thuật ngữ (English)</th><th>Nghĩa tiếng Việt</th><th>IPA</th><th>Câu ví dụ ngữ cảnh</th></tr>` +
    d.t.map(r => `<tr>
      <td><span class="en" tabindex="0"><b>${esc(r[0])}</b></span></td>
      <td>${esc(r[1])}</td>
      <td>${esc(r[2])}</td>
      <td><span class="en" tabindex="0">${esc(r[4])}</span></td>
    </tr>`).join("");
  buildQuiz();
  if (!studentLessons.length) showDefaultSample();
}

$("card").onclick = () => { cardFlipped = !cardFlipped; renderCard(); };
$("next").onclick = () => { cardIdx = (cardIdx + 1) % SUBJECT_DATA[currentSub].t.length; cardFlipped = false; renderCard(); };
$("prev").onclick = () => { const n = SUBJECT_DATA[currentSub].t.length; cardIdx = (cardIdx + n - 1) % n; cardFlipped = false; renderCard(); };
$("shuf").onclick = () => { cardIdx = Math.floor(Math.random() * SUBJECT_DATA[currentSub].t.length); cardFlipped = false; renderCard(); };
$("say").onclick = () => { const r = SUBJECT_DATA[currentSub].t[cardIdx]; speakEn(`${r[0]}. ${r[4]}`); };

/* ============================================================================
 * HIỂN THỊ HỌC LIỆU ĐIỆN TỬ & BÀI TẬP CHO HỌC SINH
 * ============================================================================ */
function showDefaultSample() {
  const d = SUBJECT_DATA[currentSub];
  $("lessonRatioBadge").textContent = "Học liệu mẫu · Chuẩn 28% Tiếng Anh";
  $("lessonRatioBadge").className = "badge ok";
  renderLessonContent(
    `${d.en} – Học liệu mẫu môn ${currentSub}`,
    d.t.map(r => r[4]).join("\n"),
    d.t.map(r => `${r[0]}|${r[1]}|${r[3]}`).join("\n"),
    d.t.slice(0, 4).map(r => ({
      q: `Complete the sentence: "${r[4].replace(new RegExp(r[0], "i"), "______")}"`,
      opts: shuffleArr([r[0], ...shuffleArr(d.t.filter(x => x[0] !== r[0])).slice(0, 3).map(x => x[0])]),
      ans: r[0]
    }))
  );
}

function renderLessonContent(title, text, vocabStr, exercises) {
  const lines = String(text || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
  const vocabRows = String(vocabStr || "").split(/\n+/).map(s => s.trim()).filter(Boolean).map(line => line.split("|"));

  let html = `<h3>${esc(title)}</h3>`;
  if (vocabRows.length) {
    html += `<h4>A. Từ vựng mới chuyên ngành (Key Vocabulary)</h4>
    <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="go" id="vocAll">▶ Nghe tất cả từ mới</button><button id="vocAllDef">▶ Nghe từ + định nghĩa</button><button id="vocStop">⏹ Dừng</button></p>
    <div class="scroll"><table>
      <tr><th>Thuật ngữ tiếng Anh</th><th>Nghĩa tiếng Việt</th><th>Định nghĩa / Ngữ cảnh</th></tr>
      ${vocabRows.map(v => `<tr>
        <td><button class="sm" data-speak="${esc(v[0] || "")}" aria-label="Nghe">🔊</button> <span class="en" tabindex="0"><b>${esc(v[0] || "")}</b></span></td>
        <td>${esc(v[1] || "")}</td>
        <td><span class="en" tabindex="0">${esc(v[2] || "")}</span></td>
      </tr>`).join("")}
    </table></div>`;
  }

  if (lines.length) {
    html += `<h4>B. Nội dung bài học &amp; Khung câu giao tiếp khoa học</h4>` +
      lines.map(p => `<p><button class="sm" data-speak="${esc(p)}" aria-label="Nghe cả câu">🔊</button> <span class="en" tabindex="0">${esc(p)}</span></p>`).join("");
  }

  $("rd").innerHTML = html;
  if (vocabRows.length) {
    const rows = [...$("rd").querySelectorAll("table tr")].slice(1);
    const mk = withDef => vocabRows.flatMap((v, i) => { const el = rows[i], out = [{ text: v[0] || "", el }, { text: v[0] || "", el }]; if (withDef && v[2]) out.push({ text: v[2], el }); return out; }).filter(x => x.text);
    $("vocAll").onclick = () => speakSeq(mk(false), 700);
    $("vocAllDef").onclick = () => speakSeq(mk(true), 700);
    $("vocStop").onclick = stopSeq;
  }
  $("rd").onclick = e => {
    const btn = e.target.closest("[data-speak]");
    if (btn) speakEn(btn.dataset.speak);
  };

  // Hiển thị bài tập củng cố của bài học (nếu có)
  let exList = [];
  try { exList = typeof exercises === "string" ? JSON.parse(exercises) : (exercises || []); } catch (_) { exList = []; }

  if (exList.length) {
    $("lessonExArea").innerHTML = `<div class="out">
      <h4>C. Bài tập củng cố thuật ngữ &amp; kiến thức (${exList.length} câu)</h4>
      ${exList.map((ex, idx) => `
        <div style="margin:10px 0;padding:10px;background:var(--card);border-radius:8px;border:1px solid var(--line)">
          <p><b>Câu ${idx + 1}:</b> <span class="en">${esc(ex.q)}</span></p>
          ${(ex.opts || []).map(opt => `<button class="opt" data-ex="${idx}" data-opt="${esc(opt)}" data-ans="${esc(ex.ans)}">${esc(opt)}</button>`).join("")}
          <p class="mute" id="exfb_${idx}"></p>
        </div>
      `).join("")}
    </div>`;
    $("lessonExArea").onclick = e => {
      const btn = e.target.closest("[data-ex]");
      if (!btn || btn.disabled) return;
      const idx = btn.dataset.ex;
      const chosen = btn.dataset.opt;
      const correct = btn.dataset.ans;
      const siblings = [...$("lessonExArea").querySelectorAll(`[data-ex="${idx}"]`)];
      siblings.forEach(b => {
        b.disabled = true;
        if (b.dataset.opt === correct) b.classList.add("ok");
      });
      if (chosen === correct) {
        btn.classList.add("ok");
        $(`exfb_${idx}`).innerHTML = `<span style="color:var(--ok);font-weight:700">✓ Chính xác!</span>`;
      } else {
        btn.classList.add("bad");
        $(`exfb_${idx}`).innerHTML = `<span style="color:var(--bad);font-weight:700">✗ Chưa đúng. Đáp án đúng: ${esc(correct)}</span>`;
      }
    };
  } else {
    $("lessonExArea").innerHTML = "";
  }
}

function selectStudentLesson(index) {
  const l = studentLessons[index];
  if (!l) return;
  const ratioMatch = String(l.title || "").match(/\[EN:\s*([^\]]+)\]/i);
  if (ratioMatch) {
    $("lessonRatioBadge").textContent = `Tỷ lệ Tiếng Anh: ${ratioMatch[1]}`;
    $("lessonRatioBadge").className = "badge ok";
  } else {
    $("lessonRatioBadge").textContent = `${l.subject || currentSub}`;
    $("lessonRatioBadge").className = "badge";
  }
  // Tự dựng câu hỏi trắc nghiệm từ danh sách vocab của bài học nếu chưa có exercises riêng
  const vocabPairs = String(l.vocab || "").split(/\n+/).map(s => s.trim()).filter(Boolean).map(line => line.split("|"));
  const generatedEx = vocabPairs.slice(0, 5).filter(v => v[0] && v[1]).map(v => {
    const distractors = shuffleArr(vocabPairs.filter(x => x[0] !== v[0])).slice(0, 3).map(x => x[0]);
    return {
      q: `Thuật ngữ tiếng Anh nào có nghĩa là "${v[1]}"?${v[2] ? ` (${v[2]})` : ""}`,
      opts: shuffleArr([v[0], ...distractors]),
      ans: v[0]
    };
  }).filter(ex => ex.opts.length >= 2);
  renderLessonContent(l.title, l.text, l.vocab, generatedEx);
}

async function joinStudentPortal(rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    $("cmsg").textContent = "Vui lòng nhập Mã lớp hoặc Mã học sinh.";
    return;
  }
  $("cmsg").textContent = "Đang tải học liệu lớp...";
  const res = await callApi("joinStudent", { code });
  if (res.err) {
    $("cmsg").innerHTML = `<span style="color:var(--bad)">${esc(res.err)}</span>`;
    return;
  }
  const stuBadge = res.studentCode ? ` · Xin chào học sinh mã <b>${esc(res.studentCode)}</b>` : "";
  $("cmsg").innerHTML = `<span style="color:var(--ok)">✓ Đã vào <b>${esc(res.cls.name)}</b> (${esc(res.cls.code)})${stuBadge}</span>`;
  studentLessons = res.lessons || [];
  $("lessonPickerWrap").hidden = !studentLessons.length;
  if (studentLessons.length) {
    $("lsel").innerHTML = studentLessons.map((l, i) => `<option value="${i}">${esc(l.subject)} – ${esc(l.title)}</option>`).join("");
    selectStudentLesson(0);
  } else {
    $("cmsg").innerHTML += ` — Lớp hiện chưa có bài học mới, đang hiển thị học liệu mẫu.`;
    showDefaultSample();
  }
}

$("join").onclick = () => joinStudentPortal($("code").value);
$("code").onkeydown = e => { if (e.key === "Enter") joinStudentPortal($("code").value); };
$("lsel").onchange = e => selectStudentLesson(Number(e.target.value));

/* ============================================================================
 * QUIZ TÁCH ĐIỂM NỘI DUNG VÀ TIẾNG ANH
 * ============================================================================ */
function buildQuiz() {
  const list = SUBJECT_DATA[currentSub].t;
  quizItems = [];
  list.forEach((r, i) => {
    const makeOpts = fn => shuffleArr([fn(r), ...shuffleArr(list.filter((_, j) => j !== i)).slice(0, 3).map(fn)]);
    quizItems.push({ kind: "lang", q: `Nghĩa tiếng Việt của thuật ngữ “${esc(r[0])}” là gì?`, a: r[1], o: makeOpts(x => x[1]) });
    quizItems.push({ kind: "content", q: `Thuật ngữ tiếng Anh nào phù hợp với định nghĩa: “${esc(r[3])}”`, a: r[0], o: makeOpts(x => x[0]) });
  });
  quizItems = shuffleArr(quizItems);
  quizIdx = 0;
  quizScore = { content: [0, 0], lang: [0, 0] };
  renderQuizQuestion();
}

function renderQuizQuestion() {
  if (quizIdx >= quizItems.length) {
    $("quiz").innerHTML = `<p><b>Hoàn thành bộ câu hỏi luyện tập!</b></p><button class="go" id="againQuiz">Làm lại từ đầu</button>`;
    $("againQuiz").onclick = buildQuiz;
    return renderScoreBoard();
  }
  const q = quizItems[quizIdx];
  $("quiz").innerHTML = `<p><b>Câu ${quizIdx + 1}/${quizItems.length}</b> · <span class="badge">${q.kind === "lang" ? "Ngôn ngữ (English)" : "Kiến thức bộ môn (Content)"}</span></p><p>${q.q}</p>`;
  q.o.forEach(opt => {
    const btn = document.createElement("button");
    btn.className = "opt";
    btn.textContent = opt;
    btn.onclick = () => {
      const isOk = opt === q.a;
      quizScore[q.kind][1]++;
      if (isOk) quizScore[q.kind][0]++;
      btn.classList.add(isOk ? "ok" : "bad");
      [...$("quiz").querySelectorAll(".opt")].forEach(b => {
        b.disabled = true;
        if (b.textContent === q.a) b.classList.add("ok");
      });
      const fb = document.createElement("p");
      fb.innerHTML = isOk ? `<span style="color:var(--ok);font-weight:700">✓ Chính xác!</span>` : `<span style="color:var(--bad)">✗ Chưa đúng. Đáp án: <b>${esc(q.a)}</b></span>`;
      $("quiz").append(fb);
      const nextBtn = document.createElement("button");
      nextBtn.className = "go";
      nextBtn.textContent = "Câu tiếp theo ▶";
      nextBtn.onclick = () => { quizIdx++; renderQuizQuestion(); };
      $("quiz").append(nextBtn);
      nextBtn.focus();
      renderScoreBoard();
    };
    $("quiz").append(btn);
  });
  renderScoreBoard();
}

function renderScoreBoard() {
  $("score").innerHTML = `
    <div>Điểm Nội dung (Content)<br><strong>${quizScore.content[0]}/${quizScore.content[1]}</strong></div>
    <div>Điểm Tiếng Anh (Language)<br><strong>${quizScore.lang[0]}/${quizScore.lang[1]}</strong></div>
  `;
}

renderSubjectView();
const hashMatch = location.hash.match(/^#lop-([A-Za-z0-9_-]+)$/);
if (hashMatch) { $("code").value = hashMatch[1]; joinStudentPortal(hashMatch[1]); }
