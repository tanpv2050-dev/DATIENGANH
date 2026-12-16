
/* ============================================================================
 * CẤU HÌNH KẾT NỐI GITHUB PAGES <-> GOOGLE APPS SCRIPT
 * Thầy/cô dán URL Web App (/exec) từ Google Apps Script vào hằng số dưới đây
 * trước khi tải index.html lên GitHub để toàn bộ giáo viên & học sinh dùng ngay.
 * ============================================================================ */
const DEFAULT_API_URL = window.CLIL_API_URL || "";

const SUBJECT_DATA = {
  "Hóa học": {
    en: "Chemistry",
    topic: ["Chemical equilibrium", "Nitrogen and sulfur", "Hydrocarbons", "Halogen derivatives, alcohols & phenols"],
    t: [
      ["reversible reaction", "phản ứng thuận nghịch", "/rɪˈvɜːsəbl riˈækʃn/", "A reaction that proceeds in both forward and reverse directions at the same time.", "The synthesis of ammonia is a reversible reaction."],
      ["chemical equilibrium", "cân bằng hóa học", "/ˈkemɪkl ˌiːkwɪˈlɪbriəm/", "The state in which the rate of the forward reaction equals the rate of the reverse reaction.", "At chemical equilibrium, concentrations remain constant."],
      ["catalyst", "chất xúc tác", "/ˈkætəlɪst/", "A substance that speeds up a reaction without being consumed.", "Iron is used as a catalyst in the Haber-Bosch process."],
      ["electrolyte", "chất điện li", "/ɪˈlektrəlaɪt/", "A substance that dissociates into ions when dissolved in water.", "Sodium chloride is a strong electrolyte."],
      ["functional group", "nhóm chức", "/ˈfʌŋkʃənl ɡruːp/", "An atom or group of atoms that determines the characteristic chemical properties of an organic compound.", "The hydroxyl group (-OH) is the functional group of alcohols."],
      ["isomer", "chất đồng phân", "/ˈaɪsəmər/", "Compounds with the same molecular formula but different chemical structures.", "Butane and isobutane are constitutional isomers."],
      ["electrophilic substitution", "phản ứng thế electrophin", "/ɪˌlektrəˈfɪlɪk ˌsʌbstɪˈtjuːʃn/", "A reaction in which an electrophile replaces an atom (usually hydrogen) on an aromatic ring.", "Phenol undergoes electrophilic substitution more readily than benzene."],
      ["precipitate", "kết tủa", "/prɪˈsɪpɪteɪt/", "An insoluble solid that separates from a liquid solution during a chemical reaction.", "Bromination of phenol produces a white precipitate of 2,4,6-tribromophenol."]
    ]
  },
  "Toán": {
    en: "Mathematics",
    topic: ["Functions and graphs", "Vectors in the plane", "Probability", "Limits and derivatives"],
    t: [
      ["function", "hàm số", "/ˈfʌŋkʃən/", "A rule that assigns exactly one output to each input.", "Each value of x corresponds to one value of y."],
      ["derivative", "đạo hàm", "/dɪˈrɪvətɪv/", "The instantaneous rate of change of a function.", "The derivative of x² is 2x."],
      ["vector", "vectơ", "/ˈvektər/", "A quantity having both magnitude and direction.", "A vector represents displacement in space."],
      ["probability", "xác suất", "/ˌprɒbəˈbɪləti/", "A measure from 0 to 1 of how likely an event is to occur.", "The probability of rolling a six on a fair die is 1/6."],
      ["limit", "giới hạn", "/ˈlɪmɪt/", "The value that a function approaches as the input approaches some value.", "The limit of 1/x as x approaches infinity is 0."],
      ["sequence", "dãy số", "/ˈsiːkwəns/", "An ordered list of numbers following a specific rule.", "An arithmetic sequence has a constant common difference."]
    ]
  },
  "Vật lí": {
    en: "Physics",
    topic: ["Oscillations and waves", "Force and motion", "Electric field", "Direct current"],
    t: [
      ["force", "lực", "/fɔːrs/", "A push or pull that can change the state of motion of an object.", "Net force equals mass times acceleration."],
      ["velocity", "vận tốc", "/vəˈlɒsəti/", "The rate of change of displacement in a given direction.", "Velocity is a vector quantity."],
      ["acceleration", "gia tốc", "/əkˌseləˈreɪʃn/", "The rate at which velocity changes with time.", "Free-fall acceleration near Earth is about 9.8 m/s²."],
      ["wave", "sóng", "/weɪv/", "A disturbance that transfers energy from one place to another.", "Sound waves require a material medium to propagate."],
      ["electric current", "dòng điện", "/ɪˈlektrɪk ˈkʌrənt/", "The directed flow of electric charge through a conductor.", "Electric current is measured in amperes."],
      ["momentum", "động lượng", "/məˈmentəm/", "The product of an object's mass and its velocity.", "Total momentum is conserved in an isolated system."]
    ]
  },
  "Sinh học": {
    en: "Biology",
    topic: ["Metabolism and energy", "Photosynthesis", "Cell division", "Genetics"],
    t: [
      ["cell", "tế bào", "/sel/", "The basic structural and functional unit of all living organisms.", "Plant cells are surrounded by a rigid cell wall."],
      ["photosynthesis", "quang hợp", "/ˌfəʊtəʊˈsɪnθəsɪs/", "The process by which green plants convert light energy into chemical energy.", "Photosynthesis takes place inside chloroplasts."],
      ["enzyme", "enzim", "/ˈenzaɪm/", "A biological catalyst that speeds up biochemical reactions.", "Amylase is an enzyme that breaks down starch."],
      ["DNA", "ADN", "/ˌdiː en ˈeɪ/", "The molecule carrying genetic instructions for growth and functioning.", "DNA has a double-helix structure."],
      ["mitosis", "nguyên phân", "/maɪˈtəʊsɪs/", "Cell division resulting in two genetically identical daughter cells.", "Mitosis is essential for tissue growth and repair."],
      ["ecosystem", "hệ sinh thái", "/ˈiːkəʊsɪstəm/", "A biological community of interacting organisms and their physical environment.", "Protecting biodiversity keeps an ecosystem resilient."]
    ]
  },
  "Tin học": {
    en: "Computer Science",
    topic: ["Algorithms and complexity", "Data structures", "Relational databases", "Artificial intelligence"],
    t: [
      ["algorithm", "thuật toán", "/ˈælɡərɪðəm/", "A finite, step-by-step procedure for solving a computational problem.", "Binary search is an efficient algorithm for sorted arrays."],
      ["variable", "biến", "/ˈveəriəbl/", "A named storage location in memory that holds a value.", "Declare an integer variable to store the counter."],
      ["loop", "vòng lặp", "/luːp/", "A control structure that repeats a block of code while a condition holds.", "Use a for loop to traverse all elements in the list."],
      ["database", "cơ sở dữ liệu", "/ˈdeɪtəbeɪs/", "An organized collection of structured data stored electronically.", "School attendance records are stored in a relational database."],
      ["array", "mảng", "/əˈreɪ/", "A contiguous data structure storing elements of the same type.", "Array indexing starts at zero in C++ and Python."],
      ["machine learning", "học máy", "/məˈʃiːn ˈlɜːnɪŋ/", "A branch of AI where systems learn patterns from training data.", "Machine learning models can classify medical images."]
    ]
  },
  "Công nghệ": {
    en: "Technology",
    topic: ["Electrical circuits and sensors", "Robotics and automation", "Design and prototyping", "Sustainable engineering"],
    t: [
      ["circuit", "mạch điện", "/ˈsɜːkɪt/", "A closed path along which electric current flows.", "The lamp lights up when the circuit is closed."],
      ["sensor", "cảm biến", "/ˈsensər/", "A device that detects physical changes in the environment and sends signals.", "A light sensor turns on the street lamp at night."],
      ["robot", "rô-bốt", "/ˈrəʊbɒt/", "A programmable machine capable of carrying out complex actions automatically.", "The robot follows a black line using infrared sensors."],
      ["prototype", "bản mẫu", "/ˈprəʊtətaɪp/", "An early model or sample built to test a concept or engineering design.", "We tested the prototype before mass production."],
      ["actuator", "cơ cấu chấp hành", "/ˈæktʃueɪtər/", "A component that converts energy into mechanical motion.", "A servo motor acts as an actuator in the robotic arm."],
      ["microcontroller", "vi điều khiển", "/ˌmaɪkrəʊkənˈtrəʊlər/", "A compact integrated circuit designed to govern a specific operation in an embedded system.", "The microcontroller reads sensor data and controls the motor."]
    ]
  },
  "Ngữ văn": {
    en: "Literature",
    topic: ["Narrative structure and point of view", "Figurative language and imagery", "Theme and characterization", "Argumentative and analytical writing"],
    t: [
      ["theme", "chủ đề", "/θiːm/", "The central idea, message, or underlying meaning of a literary work.", "The theme of the story is sacrifice and resilience."],
      ["character", "nhân vật", "/ˈkærəktər/", "A person, figure, or entity represented in a narrative or drama.", "The main character undergoes a major change by the end."],
      ["metaphor", "ẩn dụ", "/ˈmetəfɔːr/", "A figure of speech that directly compares two unrelated things without using 'like' or 'as'.", "“Time is a thief” is a common metaphor."],
      ["narrator", "người kể chuyện", "/nəˈreɪtər/", "The voice or perspective through which a story is told.", "The first-person narrator shares personal reflections."],
      ["imagery", "hình ảnh gợi tả", "/ˈɪmɪdʒəri/", "Visually descriptive or figurative language that appeals to the senses.", "The poem uses vivid imagery of autumn leaves."],
      ["symbolism", "biểu tượng", "/ˈsɪmbəlɪzəm/", "The use of symbols to represent deeper ideas or qualities beyond their literal meaning.", "The lotus flower carries rich symbolism in Vietnamese culture."]
    ]
  }
};

const LEVEL_DESC = {
  A2: "Cơ bản (A2): Thuật ngữ cốt lõi + khung câu ngắn có gợi ý tiếng Việt.",
  B1: "Trung cấp (B1): Thuật ngữ chuyên ngành + câu mô tả hiện tượng + bài tập song ngữ.",
  B2: "Nâng cao (B2): Thảo luận cơ chế, giải thích khoa học bằng tiếng Anh học thuật."
};

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const shuffleArr = arr => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function loadStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "") || fallback; } catch (_) { return fallback; }
}
function saveStore(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
}

let appState = loadStore("clilHubV3", { lastSub: "Hóa học", apiUrl: "" });
let currentSub = SUBJECT_DATA[appState.lastSub] ? appState.lastSub : "Hóa học";
let cardIdx = 0, cardFlipped = false;
let authToken = "", teacherProfile = null;
let studentLessons = [], selectedText = "";
let quizIdx = 0, quizItems = [], quizScore = { content: [0, 0], lang: [0, 0] };

function getApiUrl() {
  return (appState.apiUrl || DEFAULT_API_URL || "").trim();
}

function updateConnBadge() {
  if (!$("apiUrlInput")) return;
  const url = getApiUrl();
  $("apiUrlInput").value = url;
  if (url) {
    $("connDot").classList.add("live");
    $("connText").textContent = "Đã nối Apps Script";
  } else {
    $("connDot").classList.remove("live");
    $("connText").textContent = "Chế độ cục bộ (trình duyệt)";
  }
}

/* ============================================================================
 * LỚP GIAO TIẾP API (TỰ ĐỘNG CHUYỂN GIỮA APPS SCRIPT ONLINE & LOCAL STORAGE)
 * ============================================================================ */
async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function callApi(action, payload = {}) {
  const url = getApiUrl();
  if (url) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ a: action, token: authToken, ...payload })
      });
      const data = await res.json();
      return data;
    } catch (err) {
      return { err: "Không kết nối được Google Apps Script. Kiểm tra lại URL /exec và quyền truy cập Anyone." };
    }
  }

  // Chế độ cục bộ (LocalStorage) khi chưa gắn URL Apps Script
  const db = loadStore("clilLocalDbV3", { T: {}, C: [], L: [] });
  const persist = () => saveStore("clilLocalDbV3", db);

  if (action === "register") {
    const email = String(payload.email || "").trim().toLowerCase();
    if (!email || !payload.pw || payload.pw.length < 8) return { err: "Cần email hợp lệ và mật khẩu từ 8 ký tự." };
    if (db.T[email]) return { err: "Email đã được đăng ký." };
    const sub = payload.subject || "Hóa học";
    const clsStr = String(payload.classes || "").toUpperCase();
    db.T[email] = { hash: await sha256Hex(payload.pw), subject: sub, classes: clsStr };
    clsStr.split(/[,;\s]+/).filter(Boolean).forEach(code => {
      if (!db.C.some(c => c.code === code)) {
        db.C.push({ code, name: `Lớp ${code} (${sub})`, subject: sub, owner: email, studentCodes: "" });
      }
    });
    persist();
    return { token: email, profile: { email, subject: sub, classes: clsStr } };
  }

  if (action === "login") {
    const email = String(payload.email || "").trim().toLowerCase();
    const t = db.T[email];
    if (!t || t.hash !== await sha256Hex(payload.pw || "")) return { err: "Sai email hoặc mật khẩu." };
    return { token: email, profile: { email, subject: t.subject, classes: t.classes } };
  }

  if (action === "joinStudent" || action === "getClass") {
    const q = String(payload.code || "").trim().toUpperCase();
    if (!q) return { err: "Vui lòng nhập Mã lớp hoặc Mã học sinh." };
    let cls = db.C.find(c => c.code.toUpperCase() === q);
    let stu = "";
    if (!cls) {
      cls = db.C.find(c => String(c.studentCodes || "").split(/[,;\s\n]+/).map(x => x.trim().toUpperCase()).includes(q));
      if (cls) stu = q;
      else if (q.includes("-")) {
        const pref = q.split("-")[0];
        cls = db.C.find(c => c.code.toUpperCase() === pref);
        if (cls) stu = q;
      }
    }
    if (!cls) return { err: `Không tìm thấy Mã lớp hoặc Mã học sinh "${q}".` };
    return {
      cls,
      studentCode: stu,
      lessons: db.L.filter(l => l.code.toUpperCase() === cls.code.toUpperCase())
    };
  }

  if (!authToken || !db.T[authToken]) return { err: "Chưa đăng nhập." };
  if (action === "logout") return { ok: true };
  if (action === "myData") {
    const t = db.T[authToken];
    return {
      profile: { email: authToken, subject: t.subject, classes: t.classes },
      classes: db.C.filter(c => c.owner === authToken),
      lessons: db.L.filter(l => l.owner === authToken)
    };
  }
  if (action === "saveClass") {
    const code = (String(payload.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "") || Math.random().toString(36).slice(2, 8).toUpperCase());
    if (db.C.some(c => c.code === code)) return { err: `Mã lớp "${code}" đã tồn tại.` };
    db.C.push({
      code,
      name: payload.name,
      subject: payload.subject || "Hóa học",
      owner: authToken,
      studentCodes: String(payload.studentCodes || "").toUpperCase()
    });
    persist();
    return { code };
  }
  if (action === "saveLesson") {
    const l = payload.l || {};
    const title = String(l.title || "").trim(), vocab = String(l.vocab || "").trim();
    let text = String(l.text || "").trim();
    if (!text && vocab) text = vocab.split(/\n+/).map(s => (s.split("|")[2] || "").trim()).filter(Boolean).join("\n");
    if (!title) return { err: "Thiếu tiêu đề bài học." };
    if (!text) return { err: "Thiếu nội dung bài học: hãy chọn ít nhất một từ vựng, khung câu hoặc bài tập." };
    // Cùng lớp + cùng tiêu đề (bỏ hậu tố " [EN: x%]") thì cập nhật bài cũ, giống Apps Script.
    const base = t => String(t || "").replace(/\s*\[EN:[^\]]*\]\s*$/i, "").trim().toLowerCase();
    const code = String(l.code || "").toUpperCase();
    const old = db.L.find(x => x.owner === authToken && String(x.code || "").toUpperCase() === code && base(x.title) === base(title));
    if (old) Object.assign(old, l, { title, text, vocab, id: old.id, owner: authToken });
    else db.L.push({ id: Date.now() + "", owner: authToken, ...l, title, text, vocab });
    persist();
    return old ? { ok: true, updated: true } : { ok: true };
  }
  if (action === "delLesson") {
    db.L = db.L.filter(l => !(l.id === payload.id && l.owner === authToken));
    persist();
    return { ok: true };
  }
  if (action === "updateClassStudents") {
    const cls = db.C.find(c => c.code === payload.code && c.owner === authToken);
    if (!cls) return { err: "Không tìm thấy lớp." };
    cls.studentCodes = String(payload.studentCodes || "").toUpperCase();
    persist();
    return { ok: true };
  }
  if (action === "delClass") {
    db.C = db.C.filter(c => !(c.code === payload.code && c.owner === authToken));
    db.L = db.L.filter(l => !(l.code === payload.code && l.owner === authToken));
    persist();
    return { ok: true };
  }
  return { err: "Thao tác không hợp lệ." };
}

/* ============================================================================
 * GIỌNG ĐỌC TIẾNG ANH (WEB SPEECH API)
 * ============================================================================ */
function speakEn(txt) {
  if (!("speechSynthesis" in window)) {
    alert("Trình duyệt này chưa hỗ trợ đọc giọng nói.");
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(txt);
  const lang = $("voice").value;
  u.lang = lang;
  u.rate = parseFloat($("rate").value) || 1;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.replace("_", "-") === lang);
  const preferred = voices.find(v => /natural|google|samantha|daniel|jenny|aria/i.test(v.name)) || voices[0];
  if (preferred) u.voice = preferred;
  speechSynthesis.speak(u);
}
if ("speechSynthesis" in window) speechSynthesis.getVoices();

/* ============================================================================
 * TƯƠNG TÁC CHẠM TỪ & BÔI ĐEN ĐỌC PHÁT ÂM
 * ============================================================================ */
document.addEventListener("click", e => {
  const el = e.target.closest(".en");
  if (!el || e.target.closest("button") || getSelection().toString()) return;
  let range = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (!range && document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
    if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); }
  }
  if (!range || range.startContainer.nodeType !== 3) return;
  const txt = range.startContainer.textContent;
  const wordChar = /[A-Za-z0-9'’\-]/;
  let a = range.startOffset, b = a;
  while (a > 0 && wordChar.test(txt[a - 1])) a--;
  while (b < txt.length && wordChar.test(txt[b])) b++;
  const word = txt.slice(a, b);
  if (word) speakEn(word);
});

document.addEventListener("keydown", e => {
  const el = e.target.closest && e.target.closest(".en");
  if (el && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    speakEn(el.textContent);
  }
});

document.addEventListener("selectionchange", () => {
  const sel = getSelection();
  const txt = sel.toString().trim();
  const anchor = sel.anchorNode && sel.anchorNode.parentElement;
  const valid = txt && anchor && anchor.closest(".en");
  $("selbtn").hidden = !valid;
  if (valid) selectedText = txt;
});
$("selbtn").onmousedown = e => e.preventDefault();
$("selbtn").onclick = () => speakEn(selectedText);


/* ===== Đọc tuần tự danh sách từ / câu (dùng cho "Nghe tất cả từ mới") ===== */
let seqToken = 0;
function stopSeq() { seqToken++; if ("speechSynthesis" in window) speechSynthesis.cancel(); document.querySelectorAll(".seq-on").forEach(x => x.classList.remove("seq-on")); }
function speakSeq(items, pauseMs) {   // items: [{text, el?}]
  if (!("speechSynthesis" in window)) { alert("Trình duyệt này chưa hỗ trợ đọc giọng nói."); return; }
  stopSeq(); const my = seqToken; let i = 0;
  const lang = $("voice") ? $("voice").value : "en-US", rate = $("rate") ? parseFloat($("rate").value) || 1 : 1;
  const next = () => {
    document.querySelectorAll(".seq-on").forEach(x => x.classList.remove("seq-on"));
    if (my !== seqToken || i >= items.length) return;
    const it = items[i++];
    if (it.el) { it.el.classList.add("seq-on"); it.el.scrollIntoView({ block: "center", behavior: "smooth" }); }
    const u = new SpeechSynthesisUtterance(it.text); u.lang = lang; u.rate = rate;
    const v = speechSynthesis.getVoices().filter(x => x.lang.replace("_", "-") === lang);
    const pv = v.find(x => /natural|google|samantha|daniel|jenny|aria/i.test(x.name)) || v[0]; if (pv) u.voice = pv;
    u.onend = u.onerror = () => { if (my === seqToken) setTimeout(next, pauseMs || 600); };
    speechSynthesis.speak(u);
  };
  next();
}
