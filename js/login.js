(() => {
  "use strict";
  if (Auth.user()) { location.replace("index.html"); return; }
  const $ = (s) => document.querySelector(s);
  let mode = "login";
  Auth.eye($("#pw")); Auth.eye($("#pw2"));
  $("#mode").textContent = Auth.online
    ? "Onlayn rejim: akkauntingiz boshqa qurilmalarda ham ishlaydi."
    : "Lokal rejim: akkaunt faqat shu brauzerda saqlanadi. Hamma qurilmada ishlashi uchun serverni ulang (SOZLASH.md).";

  const TEXT = {
    login: { title: "Qaytganingizdan xursandmiz", sub: "Foydalanuvchi nomi va parolingizni kiriting.", btn: "Kirish" },
    signup: { title: "Yangi akkaunt oching", sub: "Nom tanlang va parol o'ylab toping. 1000 coin sovg'a sizga. Parol kamida 6 ta belgi.", btn: "Akkaunt ochish" },
  };
  function setMode(m) {
    mode = m;
    document.querySelectorAll(".auth-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
    $("#authTitle").textContent = TEXT[m].title;
    $("#authSub").textContent = TEXT[m].sub;
    $("#go").textContent = TEXT[m].btn;
    $("#pw2Row").hidden = m !== "signup";
    $("#pw").autocomplete = m === "signup" ? "new-password" : "current-password";
    $("#err").textContent = "";
  }
  document.querySelectorAll(".auth-tabs button").forEach((b) => (b.onclick = () => setMode(b.dataset.m)));

  const names = Auth.names();
  if (names.length) {
    $("#known").hidden = false;
    names.forEach((n) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "kchip";
      b.append(Auth.avatar(n), document.createTextNode(n));
      b.onclick = () => { setMode("login"); $("#un").value = n; $("#pw").focus(); };
      $("#knownList").appendChild(b);
    });
    setMode("login");
  } else setMode(Auth.online ? "login" : "signup");

  $("#form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const un = $("#un").value.trim(), pw = $("#pw").value, err = $("#err");
    err.textContent = "";
    if (!un || !pw) { err.textContent = "Nom va parolni kiriting"; return; }
    if (mode === "signup" && pw !== $("#pw2").value) { err.textContent = "Parollar bir xil emas"; return; }
    const btn = $("#go"); btn.disabled = true;
    const label = btn.textContent; btn.textContent = "Kuting...";
    const r = await (mode === "login" ? Auth.login(un, pw) : Auth.signup(un, pw));
    if (r.ok) location.href = "index.html";
    else { err.textContent = r.err; btn.disabled = false; btn.textContent = label; }
  });
})();