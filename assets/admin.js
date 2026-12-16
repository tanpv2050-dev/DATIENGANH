/* Cổng Quản trị: dùng chung common.js (callApi, esc, appState). Yêu cầu Apps Script đã gắn URL. */
$("aApi").value = getApiUrl();
$("as").innerHTML = Object.keys(SUBJECT_DATA).map(s => `<option>${esc(s)}</option>`).join("");
const genPw = () => { const c = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return Array.from(crypto.getRandomValues(new Uint8Array(10)), b => c[b % c.length]).join(""); };
$("aSaveApi").onclick = () => {
  const u = $("aApi").value.trim();
  if (u && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(u)) { $("aApiMsg").textContent = "URL chưa đúng định dạng /exec."; return; }
  appState.apiUrl = u; saveStore("clilHubV3", appState); $("aApiMsg").textContent = "Đã lưu.";
};
$("aGo").onclick = async () => {
  if (!getApiUrl()) { $("aMsg").textContent = "Chưa có URL Apps Script. Mở mục Kết nối bên dưới."; return; }
  $("aMsg").textContent = "Đang xác thực…";
  const r = await callApi("login", { email: $("aem").value.trim().toLowerCase(), pw: $("apw").value });
  if (r.err) { $("aMsg").textContent = r.err; return; }
  authToken = r.token;
  if (!r.admin) { await callApi("logout"); authToken = ""; $("aMsg").textContent = "Tài khoản này không có quyền quản trị."; return; }
  $("apw").value = ""; $("aLogin").hidden = true; $("aDash").hidden = false; load();
};
async function load() {
  const r = await callApi("adminList");
  if (r.err) { $("amsg").textContent = r.err; return; }
  const t = r.totals || {};
  $("aKpi").innerHTML = [["Giáo viên", t.teachers], ["Lớp", t.classes], ["Bài học", t.lessons]].map(x => `<div>${x[0]}<br><strong>${x[1] ?? 0}</strong></div>`).join("");
  $("atb").innerHTML = "<tr><th>Email</th><th>Môn</th><th>Lớp phụ trách</th><th>Số lớp</th><th></th></tr>" + r.teachers.map(x =>
    `<tr><td>${esc(x.email)}${x.admin ? " <span class='badge'>Quản trị</span>" : ""}</td><td>${esc(x.subject)}</td><td>${esc(x.classes)}</td><td>${x.n}</td><td><button class="sm" data-r="${esc(x.email)}" data-s="${esc(x.subject)}" data-c="${esc(x.classes)}">Đặt lại MK</button> <button class="sm" data-d="${esc(x.email)}">Xóa</button></td></tr>`).join("");
  $("actb").innerHTML = "<tr><th>Mã lớp</th><th>Tên lớp</th><th>Giáo viên</th><th>Số bài</th></tr>" + r.classes.map(c => `<tr><td>${esc(c.code)}</td><td>${esc(c.name)}</td><td>${esc(c.owner)}</td><td>${c.n}</td></tr>`).join("");
}
$("agen").onclick = () => { $("ap").value = genPw(); };
$("aset").onclick = async () => {
  const pw = $("ap").value;
  const r = await callApi("adminSet", { email: $("ae").value, pw, subject: $("as").value, classes: $("ac").value });
  $("amsg").textContent = r.err || `Đã lưu tài khoản. Mật khẩu tạm: ${pw} (gửi riêng cho giáo viên).`;
  if (!r.err) { $("ap").value = ""; load(); }
};
$("atb").onclick = async e => {
  const r = e.target.closest("[data-r]"), d = e.target.closest("[data-d]");
  if (r) { $("ae").value = r.dataset.r; $("as").value = r.dataset.s || $("as").value; $("ac").value = r.dataset.c; $("ap").value = genPw(); $("amsg").textContent = "Đã điền sẵn. Bấm “Tạo tài khoản / đặt lại mật khẩu”."; $("ae").scrollIntoView(); }
  if (d && confirm("Xóa tài khoản " + d.dataset.d + "? Lớp và bài học của giáo viên vẫn được giữ.")) { const x = await callApi("adminDel", { email: d.dataset.d }); $("amsg").textContent = x.err || "Đã xóa tài khoản."; load(); }
};
$("aout").onclick = async () => { await callApi("logout"); authToken = ""; $("aDash").hidden = true; $("aLogin").hidden = false; $("aMsg").textContent = "Đã đăng xuất."; };

if (getApiUrl() && !/[?&]setup=1/.test(location.search)) document.querySelector("#aLogin details").hidden = true;
