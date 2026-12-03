"use strict";
/* Halaman login: kirim username & password ke /api/login; bila benar server memasang kuki sesi, lalu buka aplikasi.
   Wallpaper latar (diunggah Admin di Manajemen User) diambil dari /api/wallpaper; warna aksennya dari /api/wallpaper/info. */
(() => {
  try{ const t = JSON.parse(localStorage.getItem("st.theme") || "null"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; }catch(e){}
  const $ = id => document.getElementById(id), err = $("lgErr"), btn = $("lgBtn"), pass = $("lgPass"), eye = $("lgShow");

  /* wallpaper: dipasang setelah gambarnya selesai dimuat, agar tidak berkedip */
  fetch("api/wallpaper/info").then(r => r.ok ? r.json() : null).then(w => {
    if (!w || !w.ada) return;
    /* URL absolut: url() di variabel CSS bisa dibaca relatif terhadap folder css/, bukan halaman */
    const root = document.documentElement, url = new URL("api/wallpaper?v=" + encodeURIComponent(w.v || ""), location.href).href;
    if (w.accent) root.style.setProperty("--lg-accent", w.accent);
    const img = new Image();
    img.onload = () => { root.style.setProperty("--lg-img", `url("${url}")`); document.body.classList.add("has-wp"); };
    img.src = url;
  }).catch(() => {});

  eye.onclick = () => { const on = pass.type === "password"; pass.type = on ? "text" : "password";
    eye.setAttribute("aria-pressed", String(on)); eye.setAttribute("aria-label", on ? "Sembunyikan password" : "Tampilkan password"); eye.title = eye.getAttribute("aria-label"); pass.focus(); };

  $("loginForm").onsubmit = async e => {
    e.preventDefault(); err.hidden = true;
    if (!$("lgUser").value.trim() || !pass.value){ err.textContent = "Isi username dan password."; err.hidden = false; ($("lgUser").value.trim() ? pass : $("lgUser")).focus(); return; }
    btn.disabled = true; btn.textContent = "Memeriksa…";
    try{
      const r = await fetch("api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: $("lgUser").value.trim(), password: pass.value }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok){ location.replace("./" + location.hash); return; }
      err.textContent = j.error || "Gagal masuk (HTTP " + r.status + ")";
    }catch(x){ err.textContent = "Server tidak bisa dihubungi. Periksa sambungan lalu coba lagi."; }
    err.hidden = false; btn.disabled = false; btn.textContent = "Masuk"; pass.select();
  };
})();
