/* NatalProfile — site behaviour (menu, the two in-browser calculators, PWA). This file sends nothing anywhere:
   the chart calculation and card payment talk to our server from np-chart.js and np-pay.js. */
(function () {
  'use strict';

  /* dropdown menus + language switcher: one open at a time, Esc and outside click close */
  var toggles = Array.prototype.slice.call(document.querySelectorAll('[data-dd]'));
  function closeAll(except) {
    toggles.forEach(function (b) { if (b !== except) b.setAttribute('aria-expanded', 'false'); });
  }
  toggles.forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = btn.getAttribute('aria-expanded') === 'true';
      closeAll(btn);
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
  });
  document.addEventListener('click', function () { closeAll(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var opened = toggles.filter(function (b) { return b.getAttribute('aria-expanded') === 'true'; })[0];
      closeAll();
      if (opened) opened.focus();
    }
  });

  var burger = document.querySelector('.burger');
  var nav = document.querySelector('.nav');
  if (burger && nav) {
    burger.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  /* carousel: buttons scroll the track by one card; the track itself is natively scrollable and focusable */
  Array.prototype.forEach.call(document.querySelectorAll('.carousel'), function (c) {
    var track = c.querySelector('.car-track');
    function step(dir) {
      var card = track.querySelector('figure');
      var w = card ? card.getBoundingClientRect().width + 18 : 300;
      var rtl = getComputedStyle(track).direction === 'rtl';
      track.scrollBy({ left: (rtl ? -dir : dir) * w, behavior: 'smooth' });
    }
    var prev = c.querySelector('[data-car="prev"]'), next = c.querySelector('[data-car="next"]');
    if (prev) prev.addEventListener('click', function () { step(-1); });
    if (next) next.addEventListener('click', function () { step(1); });
  });

  /* birth dates: up to today by the visitor's clock (a date written at build time goes stale) */
  var now = new Date(), today = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
  Array.prototype.forEach.call(document.querySelectorAll('input[data-past]'), function (el) { el.max = today; });

  /* details of the free chapter kept by np-pay.js: removed after 7 days on any page, not only on the report page */
  try {
    var kept = localStorage.getItem('np_free_form');
    if (kept && !(Date.now() - JSON.parse(kept).t < 7 * 864e5)) localStorage.removeItem('np_free_form');
  } catch (e) { try { localStorage.removeItem('np_free_form'); } catch (e2) {} }

  /* tool 1 — Sun sign and element from the day and month (conventional tropical dates) */
  var SIGN_FROM = [[1, 20, 10], [2, 19, 11], [3, 21, 0], [4, 20, 1], [5, 21, 2], [6, 21, 3], [7, 23, 4], [8, 23, 5], [9, 23, 6], [10, 23, 7], [11, 22, 8], [12, 22, 9]];
  var ELEMENT = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]; /* fire, earth, air, water */
  function sunSign(month, day) {
    var idx = 9; /* Capricorn before 20 January */
    for (var i = 0; i < SIGN_FROM.length; i++) {
      if (month > SIGN_FROM[i][0] || (month === SIGN_FROM[i][0] && day >= SIGN_FROM[i][1])) idx = SIGN_FROM[i][2];
    }
    var cusp = SIGN_FROM.some(function (s) { return s[0] === month && Math.abs(s[1] - day) <= 1; });
    return { idx: idx, cusp: cusp };
  }
  var sunTool = document.getElementById('tool-sun');
  if (sunTool) {
    var sData = JSON.parse(sunTool.getAttribute('data-i18n'));
    var sIn = sunTool.querySelector('input'), sOut = sunTool.querySelector('.out');
    sIn.addEventListener('input', function () {
      var p = sIn.value.split('-');
      if (p.length !== 3 || !+p[1] || !+p[2]) { sOut.hidden = true; return; }
      var r = sunSign(+p[1], +p[2]);
      sOut.hidden = false;
      sOut.innerHTML = '';
      var gl = document.createElement('span');
      gl.className = 'gl';
      gl.textContent = sData.glyphs[r.idx] + '︎'; /* text, not emoji */
      sOut.appendChild(gl);
      var b = document.createElement('b');
      b.textContent = sData.signs[r.idx];
      var el = document.createElement('small');
      el.textContent = sData.elementLabel + ': ' + sData.elements[ELEMENT[r.idx]];
      sOut.appendChild(b); sOut.appendChild(el);
      if (r.cusp) { var n = document.createElement('small'); n.textContent = sData.cusp; sOut.appendChild(n); }
    });
  }

  /* tool 2 — Life Path number: day, month and year reduced separately, then summed and reduced, 11/22/33 kept
     (same arithmetic as the bot, numerology.py) */
  function reduce(n) {
    while (n > 9 && n !== 11 && n !== 22 && n !== 33) {
      n = String(n).split('').reduce(function (a, d) { return a + (+d); }, 0);
    }
    return n;
  }
  var lpTool = document.getElementById('tool-lifepath');
  if (lpTool) {
    var lData = JSON.parse(lpTool.getAttribute('data-i18n'));
    var lIn = lpTool.querySelector('input'), lOut = lpTool.querySelector('.out');
    lIn.addEventListener('input', function () {
      var p = lIn.value.split('-');
      if (p.length !== 3 || p[0].length !== 4 || !+p[1] || !+p[2]) { lOut.hidden = true; return; }
      var parts = [+p[2], +p[1], +p[0]].map(function (v) { return [v, reduce(v)]; });
      var sum = parts.reduce(function (a, x) { return a + x[1]; }, 0);
      var n = reduce(sum);
      lOut.hidden = false;
      lOut.innerHTML = '';
      var b = document.createElement('b');
      b.textContent = lData.label + ': ' + n;
      var how = document.createElement('small');
      how.textContent = parts.map(function (x) { return x[0] !== x[1] ? x[0] + '→' + x[1] : String(x[1]); }).join(' + ')
        + ' = ' + sum + (sum !== n ? ' → ' + n : '');
      lOut.appendChild(b); lOut.appendChild(how);
      if (n > 9) { var m = document.createElement('small'); m.textContent = lData.master; lOut.appendChild(m); }
    });
  }

  /* Telegram links on a computer: t.me does not open in some networks (Russia), so the installed app is opened directly
     (tg://). If nothing took the focus from the page (no app), t.me opens as before. Phones open the app from t.me by themselves. */
  var tgBusy = false;
  function openTelegram(url) {
    var m = /^https:\/\/t\.me\/([A-Za-z0-9_]+)(?:\?start=([A-Za-z0-9_-]+))?$/.exec(url);
    if (!m || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) return false;
    if (tgBusy) return true;
    tgBusy = true;
    var left = false;
    function gone() { left = true; }
    window.addEventListener('blur', gone);
    document.addEventListener('visibilitychange', gone);
    window.location.href = 'tg://resolve?domain=' + m[1] + (m[2] ? '&start=' + m[2] : '');
    setTimeout(function () {
      window.removeEventListener('blur', gone);
      document.removeEventListener('visibilitychange', gone);
      tgBusy = false;
      if (left) return;
      var w = window.open(url, '_blank');
      if (w) w.opener = null; else window.location.href = url;
    }, 2000);
    return true;
  }
  window.npOpenBot = function (url) { if (!openTelegram(url)) window.open(url, '_blank', 'noopener'); };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://t.me/"]');
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (openTelegram(a.href)) e.preventDefault();
  });

  /* PWA: register the service worker, show the install button only when the browser offers installation */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register(document.documentElement.getAttribute('data-root') + 'sw.js').catch(function () {});
  }
  var installBtn = document.querySelector('.install-btn'), deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) installBtn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt(); deferred = null; installBtn.hidden = true;
  });
})();
