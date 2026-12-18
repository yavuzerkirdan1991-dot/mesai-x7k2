"use strict";
/* Mesai takip - UI + Supabase glue. The calculation lives in calc.js (window.MesaiCalc).
   All dynamic text goes through esc() before it is placed in HTML. */
(function () {
  var C = window.MesaiCalc;
  var EMAIL_DOMAIN = "mesai.example.com";           // synthetic e-mail domain for username logins; schema.sql handle_new_user() enforces the same domain
  var AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  var GUN = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  var GUNUZUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  var SAVE_DELAY = 700;

  var esc = function (s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var isoD = function (y, m0, d) { return y + "-" + pad(m0 + 1) + "-" + pad(d); };   // local, never toISOString()
  var t5 = function (v) { return v ? String(v).slice(0, 5) : ""; };
  var sa = function (m) { return Math.floor(m / 60) + ":" + pad(m % 60); };
  var saUzun = function (m) { var h = Math.floor(m / 60), k = m % 60; return h + " sa" + (k ? " " + pad(k) + " dk" : ""); };
  var $ = function (id) { return document.getElementById(id); };

  var now = new Date();
  var st = {
    y: now.getFullYear(), m: now.getMonth(),
    user: null, profile: null, holidays: {}, profiles: [],
    data: {},          // uid -> date -> {s, e, c}
    saved: {},         // "uid|date" -> true when a row exists in the database
    approved: {},      // uid -> true for the viewed month
    view: null,        // control: uid of the opened employee
    tab: "giris", loadToken: 0, busy: false
  };
  var sb = null;
  var app = $("app");

  /* ---------- helpers ---------- */
  function hataMetni(err) {
    if (!err) return "Bilinmeyen hata.";
    var code = err.code || "", msg = String(err.message || "");
    if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) return "Kullanıcı adı veya şifre yanlış.";
    if (code === "user_already_exists" || /already registered|already been registered/i.test(msg)) return "Bu kullanıcı adı alınmış.";
    if (code === "weak_password" || /password should be/i.test(msg)) return "Şifre çok zayıf. En az 8 karakter kullan.";
    if (/rate limit|too many/i.test(msg) || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") return "Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.";
    if (code === "email_address_invalid" || /email address.*invalid/i.test(msg)) return "Kayıt kabul edilmedi: Supabase sahte e-posta alanını reddetmiş olabilir. Yöneticiye haber ver (KURULUM.md, 'Sorun giderme').";
    if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) return "Hesap onay bekliyor. Yöneticiye haber ver (Supabase'te e-posta onayı kapalı olmalı).";
    if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg) || err.name === "AuthRetryableFetchError") return "Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.";
    if (code === "42703" || /is_leave/i.test(msg)) return "Veritabanı henüz güncellenmemiş: yönetici önce migration-izin.sql dosyasını Supabase SQL Editor'de çalıştırmalı (KURULUM.md, 'İzin özelliği').";
    if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "Bu işlem için yetkin yok (ay onaylanmış olabilir).";
    return "Bir hata oluştu: " + msg;
  }
  function configOk() {
    var c = window.APP_CONFIG;
    return c && /^https:\/\/.+/.test(c.SUPABASE_URL || "") && c.SUPABASE_URL.indexOf("PASTE_") < 0 &&
      c.SUPABASE_ANON_KEY && c.SUPABASE_ANON_KEY.indexOf("PASTE_") < 0;
  }
  function fatal(text) {
    app.innerHTML = '<div class="auth"><h1>Mesai takip</h1><div class="note bad" role="alert">' + esc(text) + "</div></div>";
  }
  var monthKey = function () { return st.y + "-" + pad(st.m + 1); };
  var daysIn = function () { return new Date(st.y, st.m + 1, 0).getDate(); };
  var isControl = function () { return st.profile && st.profile.role === "control"; };
  var nameOf = function (uid) {
    if (st.profile && st.profile.id === uid) return st.profile;
    for (var i = 0; i < st.profiles.length; i++) if (st.profiles[i].id === uid) return st.profiles[i];
    return { id: uid, full_name: "?", username: "?" };
  };

  /* ---------- month data ---------- */
  function rowsOf(uid) {
    var n = daysIn(), E = st.data[uid] || {}, out = [];
    for (var d = 1; d <= n; d++) {
      var k = isoD(st.y, st.m, d), w = C.dayOfWeek(k), hol = st.holidays[k] || "", v = E[k] || null;
      var h = v ? C.calc(k, v.s, v.e, hol, v.c || null, !!v.l) : null;
      out.push({ d: d, k: k, w: w, hol: hol, v: v, h: h });
    }
    return out;
  }
  function totalsOf(rows) {
    var t = { gun: 0, normal: 0, mesai: 0, tatilM: 0, belirsiz: 0, izin: 0 };
    rows.forEach(function (x) {
      if (!x.h) return;
      if (x.h.izin) { t.izin++; return; }
      t.gun++; t.normal += x.h.normal; t.mesai += x.h.mesai; t.tatilM += x.h.tatilM; if (x.h.belirsiz) t.belirsiz++;
    });
    return t;
  }

  async function loadMonth() {
    var token = ++st.loadToken;
    var first = isoD(st.y, st.m, 1), last = isoD(st.y, st.m, daysIn()), mk = monthKey();
    var q = sb.from("entries").select("user_id,work_date,start_time,end_time,holiday_choice,is_leave").gte("work_date", first).lte("work_date", last);
    var a = sb.from("approvals").select("user_id").eq("month", mk);
    if (!isControl()) { q = q.eq("user_id", st.user.id); a = a.eq("user_id", st.user.id); }
    var res = await Promise.all([q, a]);
    if (token !== st.loadToken) return false;
    if (res[0].error) throw res[0].error;
    if (res[1].error) throw res[1].error;
    st.data = {}; st.saved = {}; st.approved = {};
    res[0].data.forEach(function (r) {
      var D = st.data[r.user_id] || (st.data[r.user_id] = {});
      D[r.work_date] = { s: t5(r.start_time), e: t5(r.end_time), c: r.holiday_choice || null, l: !!r.is_leave };
      st.saved[r.user_id + "|" + r.work_date] = true;
    });
    res[1].data.forEach(function (r) { st.approved[r.user_id] = true; });
    return true;
  }
  async function loadSession() {
    var uid = st.user.id;
    var p = await sb.from("profiles").select("id,username,full_name,role").eq("id", uid).maybeSingle();
    if (p.error) throw p.error;
    if (!p.data) throw { message: "Profil bulunamadı. schema.sql çalıştırıldı mı?" };
    st.profile = p.data;
    var h = await sb.from("holidays").select("day,name");
    if (h.error) throw h.error;
    st.holidays = {};
    h.data.forEach(function (r) { st.holidays[r.day] = r.name; });
    if (isControl()) {
      var pr = await sb.from("profiles").select("id,username,full_name,role").eq("role", "employee").order("full_name");
      if (pr.error) throw pr.error;
      st.profiles = pr.data;
    } else st.profiles = [];
    await loadMonth();
  }

  /* ---------- autosave (debounced upsert, serialized) ---------- */
  var timers = {}, queue = Promise.resolve();
  function setStatus(text, bad) {
    var el = $("sv"); if (!el) return;
    el.textContent = text; el.className = "save" + (bad ? " bad" : "");
  }
  function scheduleSave(k) {
    clearTimeout(timers[k]);
    setStatus("Kaydediliyor...");
    timers[k] = setTimeout(function () { delete timers[k]; enqueue(k); }, SAVE_DELAY);
  }
  function enqueue(k) {
    queue = queue.then(function () { return saveEntry(k); }).catch(function () { });
    return queue;
  }
  async function saveEntry(k) {
    var uid = st.user.id, v = (st.data[uid] || {})[k], key = uid + "|" + k;
    try {
      if (!v || (!v.s && !v.e && !v.l)) {
        if (!st.saved[key]) { setStatus(""); return; }
        var del = await sb.from("entries").delete().eq("user_id", uid).eq("work_date", k).select("work_date");
        if (del.error) throw del.error;
        if (!del.data || !del.data.length) throw { message: "row-level security: silinemedi" };
        delete st.saved[key];
      } else {
        var up = await sb.from("entries").upsert({
          user_id: uid, work_date: k, start_time: v.l ? null : (v.s || null), end_time: v.l ? null : (v.e || null),
          holiday_choice: v.l ? null : (v.c || null), is_leave: !!v.l, updated_at: new Date().toISOString()
        }, { onConflict: "user_id,work_date" }).select("work_date");
        if (up.error) throw up.error;
        if (!up.data || !up.data.length) throw { message: "row-level security: kaydedilemedi" };
        st.saved[key] = true;
      }
      setStatus("Kaydedildi");
    } catch (e) {
      setStatus("Kaydedilemedi: " + hataMetni(e), true);
      throw e;
    }
  }
  async function flushAll() {
    Object.keys(timers).forEach(function (k) { clearTimeout(timers[k]); delete timers[k]; enqueue(k); });
    try { await queue; } catch (e) { }
  }
  window.addEventListener("pagehide", function () {
    Object.keys(timers).forEach(function (k) { clearTimeout(timers[k]); delete timers[k]; enqueue(k); });
  });

  /* ---------- auth screen ---------- */
  function authGoster(msg, ok) {
    var reg = st.tab === "kayit";
    app.innerHTML = '<div class="auth"><h1>Mesai takip</h1><p class="sub">Şirket içi puantaj. Önce kayıt ol, sonra kullanıcı adı ve şifrenle gir.</p>' +
      '<div class="card"><div class="tabs" role="tablist">' +
      '<button type="button" role="tab" id="tg" aria-selected="' + !reg + '">Giriş</button>' +
      '<button type="button" role="tab" id="tk" aria-selected="' + reg + '">Kayıt ol</button></div>' +
      '<form id="af" autocomplete="off">' +
      (reg ? '<label class="f" for="ad">Ad soyad</label><input type="text" id="ad" autocomplete="name">' : "") +
      '<label class="f" for="ku">Kullanıcı adı</label><input type="text" id="ku" autocapitalize="none" autocomplete="username" spellcheck="false">' +
      '<label class="f" for="pw">Şifre' + (reg ? " (en az 8 karakter)" : "") + '</label><input type="password" id="pw" autocomplete="' + (reg ? "new-password" : "current-password") + '">' +
      (reg ? '<label class="f" for="pw2">Şifre tekrar</label><input type="password" id="pw2" autocomplete="new-password">' : "") +
      '<p class="err' + (ok ? " ok" : "") + '" id="er" role="alert">' + esc(msg || "") + "</p>" +
      '<button class="btn pri" id="go" style="width:100%;margin-top:6px" type="submit">' + (reg ? "Kayıt ol" : "Giriş yap") + "</button></form></div></div>";
    $("tg").onclick = function () { st.tab = "giris"; authGoster(); };
    $("tk").onclick = function () { st.tab = "kayit"; authGoster(); };
    $("af").onsubmit = function (e) { e.preventDefault(); reg ? doRegister() : doLogin(); };
  }
  var userEmail = function (ku) { return ku + "@" + EMAIL_DOMAIN; };
  async function doLogin() {
    var ku = $("ku").value.trim().toLowerCase(), pw = $("pw").value;
    if (!ku || !pw) return authGoster("Kullanıcı adı ve şifre gerekli.");
    $("go").disabled = true;
    try {
      var r = await sb.auth.signInWithPassword({ email: userEmail(ku), password: pw });
      if (r.error) return authGoster(hataMetni(r.error));
      st.user = r.data.user;
      await loadSession();
      st.view = null; render();
    } catch (e) { await sb.auth.signOut(); authGoster(hataMetni(e)); }
  }
  async function doRegister() {
    var ad = $("ad").value.trim(), ku = $("ku").value.trim().toLowerCase(), pw = $("pw").value, pw2 = $("pw2").value;
    if (ad.length < 3) return authGoster("Ad soyadı yaz.");
    if (!/^[a-z0-9._-]{3,}$/.test(ku)) return authGoster("Kullanıcı adı en az 3 karakter; küçük harf, rakam, nokta, alt çizgi, tire.");
    if (pw.length < 8) return authGoster("Şifre en az 8 karakter olmalı.");
    if (pw !== pw2) return authGoster("Şifreler aynı değil.");
    $("go").disabled = true;
    try {
      var r = await sb.auth.signUp({ email: userEmail(ku), password: pw, options: { data: { full_name: ad } } });
      if (r.error) return authGoster(hataMetni(r.error));
      if (!r.data.session) return authGoster("Kayıt alındı ama hesap henüz etkin değil. Supabase'te 'Confirm email' kapalı olmalı.");
      await sb.auth.signOut();
      st.tab = "giris"; authGoster("Kayıt tamam. Şimdi şifrenle giriş yap.", true);
      $("ku").value = ku;
    } catch (e) { authGoster(hataMetni(e)); }
  }
  async function logout() {
    await flushAll();
    st.user = null; st.profile = null; st.data = {}; st.view = null; st.tab = "giris";
    await sb.auth.signOut();
    authGoster();
  }

  /* ---------- views ---------- */
  var aySecici = function () {
    return '<div class="mbar"><button class="nav" id="pv" type="button" aria-label="Önceki ay">‹</button><h2>' + AYLAR[st.m] + " " + st.y +
      '</h2><button class="nav" id="nx" type="button" aria-label="Sonraki ay">›</button></div>';
  };
  function ozet(t) {
    return '<div class="sum q"><div class="s n"><small>NORMAL ÇALIŞMA</small><b>' + saUzun(t.normal) + "</b></div>" +
      '<div class="s m"><small>MESAİ</small><b>' + saUzun(t.mesai) + "</b></div>" +
      '<div class="s"><small>ÇALIŞILAN GÜN</small><b>' + t.gun + "</b></div>" +
      '<div class="s"><small>İZİNLİ GÜN</small><b>' + t.izin + "</b></div></div>" +
      '<p class="rule">Hafta içi 08.00-17.30 normal çalışma; öncesi ve sonrası mesai (07.45 giriş ve 17.35 çıkışa kadar tolerans). Cumartesi ve pazar günü tamamı mesai. Mesainin ' +
      saUzun(t.tatilM) + " kadarı pazar / resmi tatil mesaisi (%100)." +
      (t.belirsiz ? ' <b style="color:var(--warn)">' + t.belirsiz + " tatil gününde tik seçilmedi, normal sayıldı.</b>" : "") + "</p>";
  }
  function pickShown(x) { return x.w >= 1 && x.w <= 5 && x.hol && x.h && !x.h.izin && !(x.v && x.v.c); }
  function gunSatiri(x, editable) {
    var today = isoD(now.getFullYear(), now.getMonth(), now.getDate()), hafta = x.w === 0 || x.w === 6, hici = !hafta;
    var v = x.v || { s: "", e: "", c: null, l: false }, dis = editable ? "" : " disabled", tik = "", iz = !!v.l, disT = (editable && !iz) ? "" : " disabled";
    if (x.hol) {
      tik = '<div class="tick"><span class="hn">Resmi tatil: ' + esc(x.hol) + "</span>" +
        (hici ? '<label class="nn"><input type="radio" name="t' + x.d + '" data-c="normal"' + (v.c === "normal" ? " checked" : "") + disT + "> Normal çalışma</label>" +
          '<label><input type="radio" name="t' + x.d + '" data-c="mesai"' + (v.c === "mesai" ? " checked" : "") + disT + "> Mesai</label>" +
          '<span class="pick"' + (pickShown(x) ? "" : " hidden") + ">Tik seç</span>"
          : '<span class="muted">Hafta sonuna denk geldi, tamamı mesai.</span>') + "</div>";
    }
    var h = x.h;
    return '<div class="row' + (iz ? " izin-on" : "") + (hafta ? " we" : "") + (x.hol ? " hol" : "") + (x.k === today ? " today" : "") + '" data-k="' + x.k + '">' +
      '<div class="main"><div class="d"><b>' + x.d + "</b><span>" + GUN[x.w] + "</span></div>" +
      '<input type="time" data-f="s" value="' + esc(v.s) + '"' + disT + ' aria-label="' + x.d + " " + AYLAR[st.m] + ' giriş">' +
      '<input type="time" data-f="e" value="' + esc(v.e) + '"' + disT + ' aria-label="' + x.d + " " + AYLAR[st.m] + ' çıkış">' +
      '<div class="v n ' + (iz ? "iz" : (h && h.normal ? "" : "e")) + '" data-o="n">' + (iz ? "İzinli" : (h && h.normal ? sa(h.normal) : "–")) + "</div>" +
      '<div class="v m ' + (h && h.mesai ? "" : "e") + '" data-o="m">' + (h && h.mesai ? sa(h.mesai) : "–") + "</div></div>" +
      '<div class="izin"><label><input type="checkbox" data-l="1"' + (iz ? " checked" : "") + dis + '> İzinli</label><span class="izn">İşaretlersen o günün saatleri silinir.</span></div>' + tik + "</div>";
  }
  function gunListesi(rows, editable) {
    return '<div class="list"><div class="cols"><span>Gün</span><span>Giriş</span><span>Çıkış</span><span>Normal</span><span>Mesai</span></div>' +
      rows.map(function (x) { return gunSatiri(x, editable); }).join("") + "</div>";
  }
  var pill = function (ok) { return '<span class="pill ' + (ok ? "ok" : "wait") + '">' + (ok ? "Onaylandı" : "Onay bekliyor") + "</span>"; };

  function render() {
    if (!st.user || !st.profile) return authGoster();
    var p = st.profile;
    var ust = '<div class="head"><div class="who"><b>' + esc(p.full_name) + "</b><span>@" + esc(p.username) + " · " + (isControl() ? "kontrol hesabı" : "çalışan") +
      '</span></div><button class="btn sm" id="cik" type="button">Çıkış</button></div><p class="save" id="sv" role="status" aria-live="polite"></p>';
    if (!isControl()) {
      var rows = rowsOf(p.id), ap = !!st.approved[p.id];
      app.innerHTML = ust + aySecici() +
        (ap ? '<div class="note" role="status">Bu ay kontrol tarafından onaylandı. Kayıtlar salt okunur.</div>' : "") +
        '<div id="oz">' + ozet(totalsOf(rows)) + "</div>" + gunListesi(rows, !ap) +
        '<div class="actions"><button class="btn pri" id="onz" type="button">Rapor önizleme</button></div>';
      $("onz").onclick = function () { onizle([p.id]); };
    } else if (st.view) {
      var c = nameOf(st.view), rs = rowsOf(c.id), oy = !!st.approved[c.id];
      app.innerHTML = ust + '<button class="btn sm back" id="geri" type="button">‹ Tüm çalışanlar</button>' + aySecici() +
        '<h3 class="emp">' + esc(c.full_name) + " " + pill(oy) + '</h3><div id="oz">' + ozet(totalsOf(rs)) + "</div>" + gunListesi(rs, false) +
        '<div class="actions"><button class="btn pri" id="onay" type="button">' + (oy ? "Onayı kaldır" : "Bu ayı onayla") + '</button><button class="btn" id="onz" type="button">Rapor önizleme</button></div>';
      $("geri").onclick = function () { st.view = null; render(); };
      $("onay").onclick = function () { toggleApproval(c.id, oy); };
      $("onz").onclick = function () { onizle([c.id]); };
    } else {
      var lines = st.profiles.map(function (c) { return { c: c, t: totalsOf(rowsOf(c.id)), oy: !!st.approved[c.id] }; });
      var S = { normal: 0, mesai: 0, tatilM: 0, gun: 0, izin: 0 }, bek = 0;
      lines.forEach(function (x) { S.normal += x.t.normal; S.mesai += x.t.mesai; S.tatilM += x.t.tatilM; S.gun += x.t.gun; S.izin += x.t.izin; if ((x.t.gun || x.t.izin) && !x.oy) bek++; });
      app.innerHTML = ust + aySecici() +
        '<div class="sum"><div class="s"><small>ÇALIŞAN</small><b>' + lines.length + '</b></div><div class="s m"><small>TOPLAM MESAİ</small><b>' + saUzun(S.mesai) +
        '</b></div><div class="s"><small>ONAY BEKLEYEN</small><b>' + bek + "</b></div></div>" +
        (lines.length ? '<div class="tblw"><table class="tbl"><thead><tr><th>Çalışan</th><th>Gün</th><th>İzin</th><th>Normal</th><th>Mesai</th><th>%100 mesai</th><th>Durum</th><th></th></tr></thead><tbody>' +
          lines.map(function (x) {
            return '<tr><td class="nm"><b>' + esc(x.c.full_name) + "</b><span>@" + esc(x.c.username) + "</span></td><td>" + x.t.gun + "</td><td>" + x.t.izin + "</td><td>" + saUzun(x.t.normal) +
              '</td><td class="mm">' + saUzun(x.t.mesai) + "</td><td>" + saUzun(x.t.tatilM) + "</td><td>" +
              ((x.t.gun || x.t.izin) ? '<span class="pill ' + (x.oy ? "ok" : "wait") + '">' + (x.oy ? "Onaylı" : "Bekliyor") + "</span>" : '<span class="muted">Kayıt yok</span>') +
              '</td><td><button class="btn sm" data-c="' + esc(x.c.id) + '" type="button">Aç</button></td></tr>';
          }).join("") +
          "</tbody><tfoot><tr><td>Toplam</td><td>" + S.gun + "</td><td>" + S.izin + "</td><td>" + saUzun(S.normal) + "</td><td>" + saUzun(S.mesai) + "</td><td>" + saUzun(S.tatilM) + "</td><td></td><td></td></tr></tfoot></table></div>" +
          '<div class="actions"><button class="btn pri" id="onz" type="button">Tüm çalışanlar için rapor önizleme</button></div>'
          : '<p class="muted">Henüz kayıtlı çalışan yok.</p>');
      var tb = app.querySelector("tbody");
      if (tb) tb.onclick = function (e) { var b = e.target.closest("[data-c]"); if (b) { st.view = b.dataset.c; render(); scrollTo(0, 0); } };
      var oz = $("onz"); if (oz) oz.onclick = function () { onizle(st.profiles.map(function (c) { return c.id; })); };
    }
    $("cik").onclick = logout;
    $("pv").onclick = function () { moveMonth(-1); };
    $("nx").onclick = function () { moveMonth(1); };
  }

  async function moveMonth(delta) {
    if (st.busy) return; st.busy = true;
    try {
      await flushAll();
      st.m += delta; if (st.m < 0) { st.m = 11; st.y--; } if (st.m > 11) { st.m = 0; st.y++; }
      await loadMonth(); render();
    } catch (e) {
      st.m -= delta; if (st.m < 0) { st.m = 11; st.y--; } if (st.m > 11) { st.m = 0; st.y++; }   // back to the month whose data is still loaded
      render(); setStatus("Yüklenemedi: " + hataMetni(e), true);
    }
    finally { st.busy = false; }
  }
  async function toggleApproval(uid, isApproved) {
    var r = isApproved
      ? await sb.from("approvals").delete().eq("user_id", uid).eq("month", monthKey()).select("user_id")
      : await sb.from("approvals").insert({ user_id: uid, month: monthKey(), approved_by: st.user.id }).select("user_id");
    if (r.error || !r.data || !r.data.length) { setStatus("Onay işlemi başarısız: " + (r.error ? hataMetni(r.error) : "yetki yok"), true); return; }
    if (isApproved) delete st.approved[uid]; else st.approved[uid] = true;
    render();
  }

  /* row edits: update only the touched row and the summary, keep focus */
  app.addEventListener("input", function (e) {
    var row = e.target.closest(".row");
    if (!row || !st.profile || isControl() || e.target.disabled) return;
    var uid = st.user.id, k = row.dataset.k, D = st.data[uid] || (st.data[uid] = {});
    var v = D[k] || { s: "", e: "", c: null, l: false };
    if (e.target.dataset.f) v[e.target.dataset.f] = e.target.value;
    if (e.target.dataset.c) v.c = e.target.dataset.c;
    if (e.target.dataset.l) {
      v.l = !!e.target.checked;
      if (v.l) { v.s = ""; v.e = ""; v.c = null; }      // leave clears the times and the holiday choice
      row.classList.toggle("izin-on", v.l);
      Array.prototype.forEach.call(row.querySelectorAll('input[type="time"]'), function (i) { if (v.l) i.value = ""; i.disabled = v.l; });
      Array.prototype.forEach.call(row.querySelectorAll('input[type="radio"]'), function (i) { if (v.l) i.checked = false; i.disabled = v.l; });
    }
    if (!v.s && !v.e && !v.c && !v.l) delete D[k]; else D[k] = v;
    var hol = st.holidays[k] || "", w = C.dayOfWeek(k), h = D[k] ? C.calc(k, v.s, v.e, hol, v.c, !!v.l) : null;
    var n = row.querySelector('[data-o="n"]'), m = row.querySelector('[data-o="m"]');
    if (h && h.izin) n.textContent = "İzinli"; else n.textContent = h && h.normal ? sa(h.normal) : "–";
    n.classList.toggle("iz", !!(h && h.izin)); n.classList.toggle("e", !(h && (h.normal || h.izin)));
    m.textContent = h && h.mesai ? sa(h.mesai) : "–"; m.classList.toggle("e", !(h && h.mesai));
    var pk = row.querySelector(".pick"); if (pk) pk.hidden = !pickShown({ w: w, hol: hol, h: h, v: v });
    $("oz").innerHTML = ozet(totalsOf(rowsOf(uid)));
    scheduleSave(k);
  });

  /* ---------- report: A4 preview first, then print -> save as PDF ---------- */
  function waMetni(uid) {
    var c = nameOf(uid), rows = rowsOf(uid), t = totalsOf(rows);
    var lines = rows.filter(function (x) { return x.h; }).map(function (x) {
      if (x.h.izin) return x.d + " " + GUN[x.w] + " İzinli";
      return x.d + " " + GUN[x.w] + " " + x.v.s + "-" + x.v.e + " normal " + sa(x.h.normal) + " mesai " + sa(x.h.mesai);
    });
    return "Mesai raporu - " + c.full_name + " - " + AYLAR[st.m] + " " + st.y + "\n" + lines.join("\n") +
      "\n\nNormal: " + saUzun(t.normal) + "\nMesai: " + saUzun(t.mesai) + " (pazar/tatil %100: " + saUzun(t.tatilM) + ")" +
      "\nİzinli gün: " + t.izin;
  }
  function onizle(ids) {
    var ov = $("ov");
    var pages = ids.map(function (id, i) {
      var c = nameOf(id), g = rowsOf(id), t = totalsOf(g), oy = !!st.approved[id];
      var body = g.filter(function (x) { return x.h; }).map(function (x) {
        var weekday = x.w >= 1 && x.w <= 5;
        if (x.h.izin) {
          return '<tr class="' + (weekday ? "" : "we") + '"><td>' + pad(x.d) + "." + pad(st.m + 1) + "." + st.y + '</td><td class="l">' + GUNUZUN[x.w] +
            (x.hol ? " · " + esc(x.hol) : "") + " · İzinli</td><td>–</td><td>–</td><td>–</td><td>–</td></tr>";
        }
        return '<tr class="' + (weekday ? "" : "we") + '"><td>' + pad(x.d) + "." + pad(st.m + 1) + "." + st.y + '</td><td class="l">' + GUNUZUN[x.w] +
          (x.hol ? " · " + esc(x.hol) + (weekday ? " (" + (x.v.c === "mesai" ? "mesai" : "normal çalışma") + ")" : "") : "") +
          "</td><td>" + esc(x.v.s) + "</td><td>" + esc(x.v.e) + "</td><td>" + (x.h.normal ? sa(x.h.normal) : "–") + "</td><td>" + (x.h.mesai ? sa(x.h.mesai) : "–") + "</td></tr>";
      }).join("") || '<tr><td colspan="6" class="l">Bu ay kayıt yok.</td></tr>';
      return '<div class="page' + (i < ids.length - 1 ? " pb" : "") + '"><h2>Aylık mesai puantajı</h2>' +
        '<div class="meta"><span><b>' + esc(c.full_name) + "</b> (@" + esc(c.username) + ")</span><span>" + AYLAR[st.m] + " " + st.y + "</span><span>Durum: " + (oy ? "Onaylandı" : "Onay bekliyor") + "</span></div>" +
        '<table><thead><tr><th>Tarih</th><th class="l">Gün / not</th><th>Giriş</th><th>Çıkış</th><th>Normal</th><th>Mesai</th></tr></thead><tbody>' + body +
        '</tbody><tfoot><tr><td colspan="4" class="l">Toplam (' + t.gun + " gün)</td><td>" + saUzun(t.normal) + "</td><td>" + saUzun(t.mesai) + "</td></tr>" +
        '<tr><td colspan="4" class="l">Bunun pazar / resmi tatil (%100) mesaisi</td><td></td><td>' + saUzun(t.tatilM) + '</td></tr><tr><td colspan="4" class="l">İzinli gün: ' + t.izin + "</td><td></td><td></td></tr></tfoot></table>" +
        '<p class="tol">Tolerans: 07.45 giriş ve 17.35 çıkışa kadar tolerans.</p>' +
        '<div class="sg"><div>Çalışan: ' + esc(c.full_name) + "</div><div>Kontrol onayı</div></div></div>";
    }).join("");
    var wa = ids.length === 1 ? '<a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(waMetni(ids[0])) + '">WhatsApp ile gönder</a>' : "";
    ov.innerHTML = '<div class="ovbar"><span>Rapor önizleme. Yazdırma penceresinde hedef olarak "PDF olarak kaydet" seç.</span><span class="ovbtns">' + wa +
      '<button class="btn sm pri" id="pdf" type="button">PDF olarak kaydet</button><button class="btn sm" id="kapat" type="button">Kapat</button></span></div>' + pages;
    ov.classList.remove("hide"); ov.scrollTop = 0;
    $("kapat").onclick = function () { ov.classList.add("hide"); };
    $("pdf").onclick = function () {
      var old = document.title;
      document.title = "Mesai-" + (ids.length === 1 ? nameOf(ids[0]).username : "tum-calisanlar") + "-" + monthKey();
      window.print();
      document.title = old;
    };
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") $("ov").classList.add("hide"); });

  /* ---------- start ---------- */
  (async function boot() {
    if (!C) return fatal("calc.js yüklenemedi.");
    if (!window.APP_CONFIG) return fatal("config.js yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.");
    if (!configOk()) return fatal("config.js dosyasında Supabase adresi ve anahtarı henüz girilmemiş. KURULUM.md dosyasındaki adımları izle.");
    if (!window.supabase || !window.supabase.createClient) return fatal("Supabase kütüphanesi yüklenemedi. İnternet bağlantını kontrol et.");
    try {
      sb = window.supabase.createClient(window.APP_CONFIG.SUPABASE_URL, window.APP_CONFIG.SUPABASE_ANON_KEY);
    } catch (e) { return fatal("config.js içindeki Supabase adresi geçersiz."); }
    sb.auth.onAuthStateChange(function (ev) {
      // synchronous only: no supabase calls inside this callback
      if (ev === "SIGNED_OUT" && st.user) { st.user = null; st.profile = null; authGoster("Oturum kapandı. Tekrar giriş yap."); }
    });
    try {
      var s = await sb.auth.getSession();
      if (s.error) throw s.error;
      if (s.data.session) { st.user = s.data.session.user; await loadSession(); render(); }
      else authGoster();
    } catch (e) {
      st.user = null;
      authGoster(hataMetni(e));
    }
  })();

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { }); });
  }
})();
