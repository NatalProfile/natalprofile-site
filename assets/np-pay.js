/* NatalProfile — paying for a report by card on the site (YooKassa on the Russian pages, Robokassa on the others). The bot is not involved:
   in Telegram digital goods are sold for Stars only, so a report paid by card is delivered here.
   1) Report page: "Pay by card" opens a form with the details the report needs (the same fields as in
      the bot's Mini App). The server checks them, creates a payment and we go to YooKassa's page.
      Card details are entered there, never on this site.
   2) Return page (/paid/?c=…): asks the server whether the payment went through, waits while the report
      is being made and shows the "Download PDF" button. Payments started before the form existed get
      the link into the Telegram bot, as before. */
(function () {
  'use strict';
  if (!window.fetch) return;

  /* owner's check price: a secret word in the address (?test=…) is read once and removed from the address
     at once, so it stays neither in the browser history nor in a screenshot; the server ignores it unless
     it matches its own setting */
  var testKey = '';
  try {
    var params = new URLSearchParams(window.location.search);
    testKey = params.get('test') || '';
    if (testKey) {
      params.delete('test');
      history.replaceState(null, '', window.location.pathname + (params.toString() ? '?' + params : '') + window.location.hash);
    }
  } catch (e) {}

  function setPath(obj, path, value) {
    var parts = path.split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]] = o[parts[i]] || {};
    o[parts[parts.length - 1]] = value;
  }

  /* city suggestions — the same server endpoint as the chart calculator */
  function cityWidget(wrap, api, lang, T, onPick) {
    var input = wrap.querySelector('input'), list = wrap.querySelector('ul'), timer = 0, seq = 0;
    function close() { list.hidden = true; list.textContent = ''; input.setAttribute('aria-expanded', 'false'); }
    input.addEventListener('input', function () {
      onPick(null);
      clearTimeout(timer); seq++;   /* an answer to the previous text must not open the list */
      var q = input.value.trim();
      if (q.length < 2) { close(); return; }
      timer = setTimeout(function () {
        var mine = ++seq;
        fetch(api + '/api/site/geocode?lang=' + encodeURIComponent(lang) + '&q=' + encodeURIComponent(q))
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (mine !== seq) return;
            list.textContent = '';
            (d.results || []).forEach(function (r) {
              var li = document.createElement('li'), b = document.createElement('button');
              b.type = 'button'; b.setAttribute('role', 'option'); b.textContent = r.display;
              b.addEventListener('click', function () { clearTimeout(timer); seq++; onPick(r); input.value = r.display; close(); });
              li.appendChild(b); list.appendChild(li);
            });
            if (!list.children.length) {
              var none = document.createElement('li');
              none.className = 'ch-none'; none.textContent = d.error === 'rate_limited' ? T.limit : T.noCity;
              list.appendChild(none);
            }
            list.hidden = false; input.setAttribute('aria-expanded', 'true');
          })
          .catch(function () { if (mine === seq) close(); });
      }, 350);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { clearTimeout(timer); seq++; close(); }
      if (e.key === 'ArrowDown' && !list.hidden) { var first = list.querySelector('button'); if (first) { e.preventDefault(); first.focus(); } }
    });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
  }

  /* the owner's /stats in the bot: only "event + report", no cookies, nothing about the visitor */
  function count(api, event, product) {
    try { if (navigator.sendBeacon) navigator.sendBeacon(api + '/api/site/event', JSON.stringify({ e: event, p: product })); } catch (e) {}
  }

  /* reads a details form (fields [data-f], city widgets) into the object the server expects; null + a message if not filled */
  function collect(form, cities, T, say) {
    var data = {}, missing = null, badDate = null;
    Array.prototype.forEach.call(form.querySelectorAll('[data-f]'), function (el) {
      var v = (el.value || '').trim();
      if (!v && !missing) missing = el;
      if (el.type === 'date' && v && !el.validity.valid && !badDate) badDate = el;   /* in the future or before 1900 */
      if (el.type === 'date' && v) { var p = v.split('-'); v = p[2] + '.' + p[1] + '.' + p[0]; }
      if (el.type === 'time') v = v.slice(0, 5);
      setPath(data, el.getAttribute('data-f'), v);
    });
    if (missing) { say(T.need, true); missing.focus(); return null; }
    if (badDate) { say(badDate.validationMessage || T.need, true); badDate.focus(); return null; }
    for (var key in cities) {
      var c = cities[key];
      if (!c) { say(T.needCity, true); form.querySelector('[data-city="' + key + '"] input').focus(); return null; }
      /* "birth" / "current" — fields of the solar return and the daily forecast; otherwise <person.>city */
      var two = key === 'birth' || key === 'current';
      var base = two ? key + '_' : key.replace(/city$/, '');
      setPath(data, two ? key + '_city' : key, c.display);
      setPath(data, base + 'lat', c.lat); setPath(data, base + 'lon', c.lon); setPath(data, base + 'tz', c.tz);
    }
    if (!form.querySelector('[data-pay-consent]').checked) { say(T.needConsent, true); return null; }
    return data;
  }

  /* the free chapter's details stay only in this browser (localStorage), so "Get the full report" after the chapter
     opens the card form already filled in. Removed after 7 days (np.js does it on every page) or once a report is paid; nothing about the visitor is kept on the server for this */
  var FREE_KEY = 'np_free_form';
  function saveFree(form, city) {
    try {
      var v = {};
      Array.prototype.forEach.call(form.querySelectorAll('[data-f]'), function (el) { v[el.getAttribute('data-f')] = el.value; });
      localStorage.setItem(FREE_KEY, JSON.stringify({ v: v, city: city, t: Date.now() }));
    } catch (e) {}
  }
  function loadFree() {
    try {
      var s = JSON.parse(localStorage.getItem(FREE_KEY) || 'null');
      if (s && Date.now() - s.t < 7 * 864e5) return s;
      localStorage.removeItem(FREE_KEY); return null;
    } catch (e) { return null; }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-pay]'), function (box) {
    var T = JSON.parse(box.getAttribute('data-i18n'));
    var api = box.getAttribute('data-api'), lang = box.getAttribute('data-lang');
    count(api, 'report_view', box.getAttribute('data-product'));
    /* non-Russian pages (Robokassa): the box appears only when the server says card payment is switched on */
    if (box.hasAttribute('data-pay-gate')) {
      fetch(api + '/api/site/pay/methods?lang=' + encodeURIComponent(lang))
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && d.card) box.hidden = false; })
        .catch(function () {});
    }
    var open = box.querySelector('[data-pay-open]'), form = box.querySelector('form'), status = form.querySelector('.pay-status');
    var submit = form.querySelector('button[type="submit"]'), cities = {};
    function say(text, bad) { status.textContent = text || ''; status.classList.toggle('bad', !!bad); }

    open.addEventListener('click', function () {
      form.hidden = false; open.hidden = true; open.setAttribute('aria-expanded', 'true');
      count(api, 'pay_open', box.getAttribute('data-product'));
      var first = form.querySelector('input, select'); if (first) first.focus();
    });
    Array.prototype.forEach.call(form.querySelectorAll('[data-city]'), function (wrap) {
      var key = wrap.getAttribute('data-city');
      cities[key] = null;
      cityWidget(wrap, api, lang, T, function (r) { cities[key] = r; });
    });
    /* came from the free chapter ("Get the full report", …#pay): open the form already filled in */
    var fromFree = false, saved = window.location.hash === '#pay' && box.getAttribute('data-product') === 'natal_full' ? loadFree() : null;
    if (saved) {
      fromFree = true;
      Array.prototype.forEach.call(form.querySelectorAll('[data-f]'), function (el) {
        var v = saved.v[el.getAttribute('data-f')]; if (v != null) el.value = v;
      });
      if (saved.city && 'city' in cities) { cities.city = saved.city; form.querySelector('[data-city="city"] input').value = saved.city.display; }
      form.hidden = false; open.hidden = true; open.setAttribute('aria-expanded', 'true');
      var showPay = function () { try { box.scrollIntoView({ block: 'center' }); } catch (e) {} };
      if (box.hidden) { var obs = new MutationObserver(function () { if (!box.hidden) { obs.disconnect(); showPay(); } }); obs.observe(box, { attributes: true }); }
      else showPay();
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = collect(form, cities, T, say);
      if (!data) return;
      var mail = form.querySelector('[data-pay-email]');
      if (mail && !mail.checkValidity()) { say(mail.validationMessage || T.need, true); mail.focus(); return; }
      submit.disabled = true; say(T.wait);
      fetch(api + '/api/site/pay', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: box.getAttribute('data-product'), lang: lang, consent: true, data: data, test: testKey || undefined, src: fromFree ? 'free' : undefined,
                               email: (form.querySelector('[data-pay-email]') || {}).value || undefined })
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (d.url) { window.location.href = d.url; return; }
        submit.disabled = false;
        say(d.error === 'rate_limited' ? T.limit : /^invalid_/.test(d.error || '') ? T.need : T.failed, true);
      }).catch(function () { submit.disabled = false; say(T.failed, true); });
    });
  });

  /* Natal report page: free first chapter (/api/site/free). The server answers {code} -> the return page waits for the PDF,
     {closed} -> the free chapter is not given now (switched off / budget / daily limit) -> into the bot. */
  Array.prototype.forEach.call(document.querySelectorAll('[data-free]'), function (box) {
    var T = JSON.parse(box.getAttribute('data-i18n'));
    var api = box.getAttribute('data-api'), lang = box.getAttribute('data-lang'), bot = box.getAttribute('data-bot');
    var open = box.querySelector('[data-free-open]'), form = box.querySelector('form'), status = form.querySelector('.pay-status');
    var submit = form.querySelector('button[type="submit"]'), cities = { city: null };
    function say(text, bad) { status.textContent = text || ''; status.classList.toggle('bad', !!bad); }
    /* the server already says it is closed: the button simply leads into the bot */
    fetch(api + '/api/site/pay/methods?lang=' + encodeURIComponent(lang))
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.free === false) box.setAttribute('data-closed', ''); })
      .catch(function () {});
    function openForm() {
      if (box.hasAttribute('data-closed')) { window.open(bot, '_blank', 'noopener'); return; }
      form.hidden = false; open.hidden = true; open.setAttribute('aria-expanded', 'true');
      count(api, 'free_open', 'natal_full');
      var first = form.querySelector('input, select'); if (first) first.focus();
    }
    open.addEventListener('click', openForm);
    cityWidget(form.querySelector('[data-city="city"]'), api, lang, T, function (r) { cities.city = r; });
    if (window.location.hash === '#free') {
      try { box.scrollIntoView({ block: 'center' }); } catch (e) {}
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (box.hasAttribute('data-closed')) { window.open(bot, '_blank', 'noopener'); return; }
      var data = collect(form, cities, T, say);
      if (!data) return;
      submit.disabled = true; say(T.wait);
      fetch(api + '/api/site/free', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: lang, consent: true, data: data })
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (d.code) { saveFree(form, cities.city); window.location.href = box.getAttribute('data-paid') + '?c=' + encodeURIComponent(d.code); return; }
        submit.disabled = false;
        if (d.closed) { say(T.closed); box.setAttribute('data-closed', ''); window.open(bot, '_blank', 'noopener'); return; }
        say(d.error === 'free_used' ? T.used : d.error === 'rate_limited' ? T.limit : /^invalid_/.test(d.error || '') ? T.need : T.failed, true);
      }).catch(function () { submit.disabled = false; say(T.failed, true); });
    });
  });

  var paid = document.getElementById('paid-box');
  if (paid) {
    var P = JSON.parse(paid.getAttribute('data-i18n')), api = paid.getAttribute('data-api');
    var code = (new URLSearchParams(window.location.search).get('c') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    var title = paid.querySelector('h1'), text = paid.querySelector('.paid-text'), tries = 0;
    function show(h, p) { title.textContent = h; text.textContent = p; }
    /* The "Download PDF" button is on the page from the start (greyed, with a spinner) so the buyer sees where the
       report will appear; it becomes clickable when the PDF is ready and is removed for every other outcome. */
    var pdf = paid.querySelector('.paid-pdf');
    pdf.addEventListener('click', function (e) { if (pdf.classList.contains('is-wait')) e.preventDefault(); });
    function pdfOff() { pdf.hidden = true; }
    function what(d) {
      /* say plainly what the money was for: the bank notice shows only the shop name */
      var el = paid.querySelector('.paid-what');
      if (el && d.product) {
        el.textContent = P.what.replace('{product}', P.products[d.product] || d.product).replace('{sum}', d.amount != null ? String(d.amount).replace(/\.0+$/, '') : '');
        el.hidden = false;
      }
    }
    function check() {
      tries++;
      fetch(api + '/api/site/pay/status?c=' + encodeURIComponent(code))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var F = d.free && P.free;   /* the free chapter: its own words, no "payment received", a button to the full report */
          if (F) {
            P.genH = F.genH; P.genP = F.genP; P.readyH = F.readyH; P.readyP = F.readyP; P.failH = F.failH; P.failP = F.failP;
            var help = paid.querySelector('.paid-help'); if (help) help.textContent = F.help;   /* not "questions about the payment" */
            if (d.report === 'generating') document.title = F.genH;
          }
          if (d.status === 'paid' && !F) { what(d); try { localStorage.removeItem(FREE_KEY); } catch (e) {} }
          if (d.status === 'paid' && d.report === 'ready' && d.download) {
            show(P.readyH, P.readyP);
            pdf.href = api + d.download; pdf.hidden = false;
            pdf.classList.remove('is-wait'); pdf.removeAttribute('aria-disabled');
            document.title = '✅ ' + P.readyH;
            if (F) { var buy = paid.querySelector('.paid-buy'); buy.textContent = F.buy; buy.href = F.buyHref; buy.hidden = false; }
            try { pdf.scrollIntoView({ block: 'center', behavior: 'smooth' }); pdf.focus({ preventScroll: true }); } catch (e) {}
          } else if (d.status === 'paid' && d.report === 'generating') {
            show(P.genH, P.genP);
            setTimeout(check, 5000);           /* a report takes a few minutes: keep waiting */
          } else if (d.status === 'paid' && d.report === 'failed') {
            pdfOff(); show(P.failH, P.failP);
            if (F) { var link = paid.querySelector('.paid-link'); link.href = F.bot; link.textContent = F.botBtn; link.hidden = false; }
          }
          else if (d.status === 'paid' && d.report === 'expired') { pdfOff(); show(P.expH, P.expP); }
          else if (d.status === 'paid' && d.link) {
            pdfOff(); show(P.paidH, P.paidP);
            var link = paid.querySelector('.paid-link'); link.href = d.link; link.hidden = false;
            paid.querySelector('.paid-keep').hidden = false;
          } else if (d.status === 'canceled') { pdfOff(); show(P.cancelH, P.cancelP); paid.querySelector('.paid-back').hidden = false; }
          else if (d.status === 'unknown' || d.status === 'mismatch') { pdfOff(); show(P.unknownH, P.unknownP); }
          else if (tries < 40) { setTimeout(check, 3000); }
          else { show(P.slowH, P.slowP); }
        })
        .catch(function () { if (tries < 200) setTimeout(check, 5000); else show(P.slowH, P.slowP); });
    }
    if (code) check(); else { pdfOff(); show(P.unknownH, P.unknownP); }
  }
})();
