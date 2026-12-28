/* NatalProfile — chart calculation on the page. Sends the birth date, time and the chosen city to the
   bot's server (data-api), gets back a picture of the wheel and the signs of the Sun, the Moon and the
   Ascendant. The server keeps nothing and limits the number of calculations per hour. */
(function () {
  'use strict';
  var box = document.getElementById('chart-tool');
  if (!box || !window.fetch) return;
  var API = box.getAttribute('data-api'), LANG = box.getAttribute('data-lang');
  var T = JSON.parse(box.getAttribute('data-i18n'));
  var form = box.querySelector('form');
  var dateIn = box.querySelector('#ch-date'), timeIn = box.querySelector('#ch-time'), noTime = box.querySelector('#ch-notime');
  var cityIn = box.querySelector('#ch-city'), list = box.querySelector('#ch-list');
  var status = box.querySelector('.ch-status'), button = form.querySelector('button[type="submit"]');
  var img = box.querySelector('#ch-img'), placeholder = box.querySelector('.ch-placeholder');
  var three = box.querySelector('.ch-three'), after = box.querySelector('.ch-after');
  var tableBox = box.querySelector('.ch-table');
  var city = null, timer = 0, seq = 0, run = 0;

  function say(text, bad) { status.textContent = text || ''; status.classList.toggle('bad', !!bad); }
  function closeList() { list.hidden = true; list.textContent = ''; cityIn.setAttribute('aria-expanded', 'false'); }

  /* the picture on the page always belongs to the details in the form: any change removes it and drops a pending answer */
  function clearResult() {
    run++; button.disabled = false;
    img.hidden = true; img.removeAttribute('src');
    if (placeholder) placeholder.hidden = false;
    three.hidden = true; after.hidden = true;
    if (tableBox) tableBox.hidden = true;
  }
  form.addEventListener('input', function () { clearResult(); say(''); });

  noTime.addEventListener('change', function () { timeIn.disabled = noTime.checked; if (noTime.checked) timeIn.value = ''; });

  /* city suggestions: a short pause after typing, the latest answer wins */
  cityIn.addEventListener('input', function () {
    city = null;
    clearTimeout(timer); seq++;   /* an answer to the previous text must not open the list */
    var q = cityIn.value.trim();
    if (q.length < 2) { closeList(); return; }
    timer = setTimeout(function () {
      var mine = ++seq;
      fetch(API + '/api/site/geocode?lang=' + encodeURIComponent(LANG) + '&q=' + encodeURIComponent(q))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (mine !== seq) return;
          list.textContent = '';
          (d.results || []).forEach(function (r) {
            var li = document.createElement('li');
            var b = document.createElement('button');
            b.type = 'button'; b.setAttribute('role', 'option'); b.textContent = r.display;
            b.addEventListener('click', function () { clearTimeout(timer); seq++; city = r; cityIn.value = r.display; closeList(); say(''); });
            li.appendChild(b); list.appendChild(li);
          });
          if (!list.children.length) {
            var none = document.createElement('li');
            none.className = 'ch-none'; none.textContent = d.error === 'rate_limited' ? T.limit : T.noCity;
            list.appendChild(none);
          }
          list.hidden = false; cityIn.setAttribute('aria-expanded', 'true');
        })
        .catch(function () { if (mine === seq) closeList(); });
    }, 350);
  });
  document.addEventListener('click', function (e) { if (!box.querySelector('.ch-city').contains(e.target)) closeList(); });
  cityIn.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { clearTimeout(timer); seq++; closeList(); }
    if (e.key === 'ArrowDown' && !list.hidden) { var first = list.querySelector('button'); if (first) { e.preventDefault(); first.focus(); } }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var p = dateIn.value.split('-');
    if (p.length !== 3 || p[0].length !== 4 || !dateIn.validity.valid) { say(T.needDate, true); dateIn.focus(); return; }
    if (!noTime.checked && !/^\d{2}:\d{2}/.test(timeIn.value)) { say(T.needTime, true); timeIn.focus(); return; }
    if (!city) { say(T.needCity, true); cityIn.focus(); return; }
    clearResult();
    var mine = run;
    button.disabled = true; say(T.wait);
    fetch(API + '/api/site/chart', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: p[2] + '.' + p[1] + '.' + p[0], time: noTime.checked ? '' : timeIn.value.slice(0, 5), time_known: !noTime.checked,
                             city: city.display, lat: city.lat, lon: city.lon, tz: city.tz })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (mine !== run) return;
        button.disabled = false;
        var d = res.d;
        if (!res.ok) {
          say(d.error === 'rate_limited' ? T.limit : d.error === 'invalid_date' ? T.needDate : d.error === 'invalid_time' ? T.needTime :
              d.error === 'invalid_city' ? T.needCity : T.failed, true);
          return;
        }
        img.src = d.image; img.alt = T.wheelAlt; img.hidden = false;
        if (placeholder) placeholder.hidden = true;
        three.textContent = '';
        [['sun', T.sun], ['moon', T.moon], ['asc', T.asc]].forEach(function (row) {
          var key = d[row[0]], i = T.keys.indexOf(key);
          var li = document.createElement('li');
          var label = document.createElement('span'); label.className = 'ch-label'; label.textContent = row[1];
          var val = document.createElement('b');
          if (i >= 0) {
            var gl = document.createElement('span'); gl.className = 'sky-gl'; gl.textContent = T.glyphs[i] + '︎';
            val.appendChild(gl); val.appendChild(document.createTextNode(T.signs[i]));
            /* no birth time and the Moon changed sign that day: show both signs */
            var two = row[0] === 'moon' && d.moon_range ? d.moon_range.map(function (s) { return T.signs[T.keys.indexOf(s)]; }) : null;
            if (two && two[0] && two[1]) val.textContent = two.join(' / ');
          } else { val.textContent = T.noAsc; val.className = 'ch-muted'; }
          li.appendChild(label); li.appendChild(val); three.appendChild(li);
        });
        /* without a birth time there is no Ascendant: say so instead of promising three signs */
        after.querySelector('p').textContent = d.asc ? T.after : T.afterNoTime;
        /* the free chapter needs a birth time: without it the button leads to the report that does not */
        var cta = after.querySelector('a');
        if (!cta.hasAttribute('data-href')) { cta.setAttribute('data-href', cta.getAttribute('href')); cta.setAttribute('data-text', cta.textContent); }
        cta.setAttribute('href', d.asc ? cta.getAttribute('data-href') : cta.getAttribute('data-notime-href'));
        cta.textContent = d.asc ? cta.getAttribute('data-text') : cta.getAttribute('data-notime-text');
        three.hidden = false; after.hidden = false;
        /* positions table: sign, degree and house of every point (an older server sends no table: keep it hidden) */
        if (tableBox && d.table && d.table.length) {
          var tbl = tableBox.querySelector('table');
          tbl.textContent = '';
          var head = tbl.createTHead().insertRow();
          T.th.forEach(function (h) { var th = document.createElement('th'); th.scope = 'col'; th.textContent = h; head.appendChild(th); });
          var body = tbl.createTBody();
          d.table.forEach(function (r) {
            var tr = body.insertRow(), i = T.keys.indexOf(r.sign);
            var name = document.createElement('th'); name.scope = 'row'; name.textContent = T.rows[r.key] || r.key;
            if (r.retro) { var rt = document.createElement('small'); rt.textContent = ' ' + T.retro; name.appendChild(rt); }
            tr.appendChild(name);
            var sign = tr.insertCell();
            if (i >= 0) { var g = document.createElement('span'); g.className = 'sky-gl'; g.textContent = T.glyphs[i] + '\uFE0E'; sign.appendChild(g); sign.appendChild(document.createTextNode(T.signs[i])); }
            tr.insertCell().textContent = r.deg;
            tr.insertCell().textContent = r.house || '—';
          });
          tableBox.hidden = false;
        } else if (tableBox) { tableBox.hidden = true; }
        say(typeof d.left === 'number' ? T.left.replace('{n}', d.left) : '');
        if (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) box.querySelector('.ch-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function () { if (mine !== run) return; button.disabled = false; say(T.failed, true); });
  });
})();
