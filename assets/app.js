(function () {
  'use strict';

  var KEY = 'zahabak.v1';
  var VERSION = '1.0.0';
  var KARATS = ['24', '22', '21', '18', '14'];

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ---------- storage ---------- */
  function defaults() { return { v: 1, items: [], targets: [], cache: null }; }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return defaults();
      var out = defaults();
      out.items = Array.isArray(d.items) ? d.items.filter(function (x) {
        return x && typeof x.grams === 'number' && x.grams > 0 && KARATS.indexOf(String(x.karat)) >= 0;
      }) : [];
      out.targets = Array.isArray(d.targets) ? d.targets.filter(function (x) {
        return x && typeof x.price === 'number' && x.price > 0 && KARATS.indexOf(String(x.karat)) >= 0;
      }) : [];
      out.cache = (d.cache && typeof d.cache.spot === 'number' && typeof d.cache.fx === 'number') ? d.cache : null;
      return out;
    } catch (e) { return defaults(); }
  }

  var state = load();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('مش قادر أحفظ على الجهاز. يمكن التخزين مقفول في المتصفح.'); }
  }

  /* ---------- formatting ---------- */
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function cairoTime(d) {
    var out;
    try {
      out = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: true
      }).format(d);
    } catch (e) { out = d.toISOString().slice(11, 16); }
    return out.replace(/^0/, '');
  }
  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  function arDate(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso);
    return parseInt(m[3], 10) + ' ' + AR_MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1];
  }
  function ago(d) {
    var mins = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
    if (mins < 1) return 'دلوقتي';
    if (mins < 60) return 'منذ ' + mins + ' دقيقة';
    var h = Math.round(mins / 60);
    if (h < 24) return 'منذ ' + h + ' ساعة';
    var days = Math.round(h / 24);
    return days === 1 ? 'من امبارح' : 'منذ ' + days + ' أيام';
  }
  function gram(n) {
    return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  /* ---------- price state ---------- */
  var live = null;        // آخر قراءة ناجحة في الجلسة دي
  var netFailed = false;  // فشل آخر محاولة تحديث
  var refreshing = false;

  function snap() { return live || state.cache; }
  function prices() { var s = snap(); return s ? ZP.karatPrices(s.spot, s.fx) : null; }
  function market() { return ZP.marketState(new Date()); }

  function refresh() {
    if (refreshing) return;
    refreshing = true;
    ZP.fetchLive().then(function (d) {
      live = d;
      state.cache = d;
      netFailed = false;
      save();
      renderAll();
      checkTargets();
    }).catch(function () {
      netFailed = true;
      renderAll();
    }).then(function () { refreshing = false; });
  }

  /* ---------- rendering ---------- */
  function renderAll() {
    renderChip();
    renderHero();
    renderItems();
    renderTargets();
    renderSourceLine();
  }

  function renderChip() {
    var chip = $('market-chip');
    if (!chip) return;
    var s = snap();
    if (!s) { chip.className = 'pill pill-stale'; chip.textContent = 'مفيش سعر'; return; }
    if (netFailed && !live) { chip.className = 'pill pill-stale'; chip.textContent = 'مش متصل'; return; }
    if (market() === 'closed') { chip.className = 'pill pill-closed'; chip.textContent = 'السوق مغلق'; return; }
    chip.className = 'pill pill-live'; chip.textContent = 'السوق مفتوح';
  }

  function renderHero() {
    var p = prices();
    var totalEl = $('total-value');
    var plEl = $('pl-line');
    var p21El = $('p21');
    var freshEl = $('fresh-line');
    var s = snap();

    if (!p) {
      totalEl.textContent = '—';
      plEl.textContent = 'مستني السعر…';
      plEl.className = 'pl flat';
      p21El.textContent = '—';
      freshEl.textContent = 'مفيش سعر محفوظ ومفيش اتصال. القيمة هتظهر أول ما النت يرجع.';
      $('pure-grams').textContent = '—';
      $('total-paid').textContent = '—';
      return;
    }

    var totalValue = 0, pure = 0, paidTotal = 0, paidCount = 0;
    state.items.forEach(function (it) {
      totalValue += it.grams * p[String(it.karat)];
      pure += it.grams * Number(it.karat) / 24;
      if (typeof it.paid === 'number' && it.paid > 0) { paidTotal += it.paid; paidCount++; }
    });

    totalEl.textContent = fmt(totalValue);
    $('pure-grams').textContent = gram(pure);
    $('total-paid').textContent = paidCount ? fmt(paidTotal) : '—';
    p21El.textContent = fmt(p['21']);

    if (!state.items.length) {
      plEl.textContent = '';
      plEl.className = 'pl';
    } else if (!paidCount) {
      plEl.textContent = 'ضيف اللي دفعته في القطع عشان تشوف مكسبك أو خسارتك';
      plEl.className = 'pl flat';
    } else {
      var diff = totalValue - paidTotal;
      var pct = paidTotal > 0 ? (diff / paidTotal) * 100 : 0;
      var label = diff >= 0 ? 'كسبان ' : 'خسران ';
      var sign = diff >= 0 ? '+' : '−';
      plEl.innerHTML = '';
      plEl.appendChild(document.createTextNode(label + fmt(Math.abs(diff)) + ' ج.م '));
      plEl.appendChild(el('span', 'num', '(' + sign + Math.abs(pct).toFixed(1) + '%)'));
      if (paidCount < state.items.length) {
        plEl.appendChild(document.createTextNode(' · على ' + paidCount + ' من ' + state.items.length + ' قطعة'));
      }
      plEl.className = 'pl ' + (Math.abs(diff) < 1 ? 'flat' : (diff > 0 ? 'up' : 'down'));
    }

    var when = s.at ? new Date(s.at) : null;
    if (live) {
      freshEl.textContent = 'آخر تحديث ' + cairoTime(when) + ' بتوقيت القاهرة · السعر محسوب مش سعر محل';
    } else {
      freshEl.textContent = 'مش متصل. آخر سعر معروف من ' + cairoTime(when) + '، ' + ago(when);
    }
  }

  function renderItems() {
    var list = $('items');
    var empty = $('items-empty');
    list.innerHTML = '';
    var p = prices();
    var has = state.items.length > 0;
    empty.hidden = has;
    list.hidden = !has;

    state.items.forEach(function (it) {
      var li = el('li');
      var btn = el('button', 'item');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'تعديل ' + describe(it));

      var main = el('div', 'item-main');
      main.appendChild(el('div', 'item-title', it.name ? it.name : 'عيار ' + it.karat));
      main.appendChild(el('div', 'item-sub', 'عيار ' + it.karat + ' · ' + gram(it.grams) + ' جرام' +
        (typeof it.paid === 'number' && it.paid > 0 ? ' · دفعت ' + fmt(it.paid) : '')));
      btn.appendChild(main);

      var side = el('div', 'item-side');
      if (p) {
        var val = it.grams * p[String(it.karat)];
        side.appendChild(el('div', 'item-value num', fmt(val) + ' ج.م'));
        if (typeof it.paid === 'number' && it.paid > 0) {
          var d = val - it.paid;
          var pl = el('div', 'item-pl num ' + (Math.abs(d) < 1 ? 'flat' : (d > 0 ? 'up' : 'down')),
            (d >= 0 ? '+' : '−') + fmt(Math.abs(d)));
          side.appendChild(pl);
        }
      } else {
        side.appendChild(el('div', 'item-value', '—'));
      }
      btn.appendChild(side);

      btn.addEventListener('click', function () { openItemSheet(it.id); });
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  function describe(it) {
    return (it.name ? it.name : 'عيار ' + it.karat) + '، ' + gram(it.grams) + ' جرام';
  }

  function renderTargets() {
    var list = $('targets');
    var empty = $('targets-empty');
    if (!list) return;
    list.innerHTML = '';
    var has = state.targets.length > 0;
    empty.hidden = has;
    list.hidden = !has;
    var p = prices();

    state.targets.forEach(function (t) {
      var li = el('li');
      var row = el('button', 'item target-item');
      row.type = 'button';
      row.setAttribute('aria-label', 'تعديل تنبيه عيار ' + t.karat);
      row.addEventListener('click', function () { openTargetSheet(t.id); });

      var main = el('div', 'item-main');
      main.appendChild(el('div', 'item-title', 'عيار ' + t.karat + ' ' + (t.dir === 'down' ? 'ينزل لـ' : 'يوصل لـ') + ' ' + fmt(t.price) + ' ج.م'));
      var sub = 'مضاف ' + arDate(t.at);
      if (p) sub += ' · دلوقتي ' + fmt(p[String(t.karat)]) + ' ج.م';
      main.appendChild(el('div', 'item-sub', sub));
      row.appendChild(main);

      var side = el('div', 'item-side');
      if (t.firedAt) side.appendChild(el('span', 'chip hit', 'وصل ' + arDate(t.firedAt)));
      else side.appendChild(el('span', 'chip', 'مستني'));
      row.appendChild(side);

      li.appendChild(row);
      list.appendChild(li);
    });
  }

  function renderSourceLine() {
    var line = $('source-line');
    if (!line) return;
    var s = snap();
    if (!s) { line.textContent = 'المصادر: مفيش قراءة محفوظة لسه.'; return; }
    var spot = 'الأونصة ' + s.spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' دولار';
    if (s.spotAt) spot += '، آخر قراءة ' + cairoTime(new Date(s.spotAt));
    var fx = 'الدولار ' + Number(s.fx).toFixed(2) + ' ج.م';
    if (s.fxDate) fx += '، ' + arDate(s.fxDate);
    line.textContent = 'المصادر: ' + spot + ' · ' + fx + (live ? ' · قراءة مباشرة' : ' · من آخر قراءة محفوظة');
  }

  /* ---------- targets check ---------- */
  function checkTargets() {
    var p = prices();
    if (!p) return;
    var hits = [];
    state.targets.forEach(function (t) {
      if (t.firedAt) return;
      var cur = p[String(t.karat)];
      var reached = t.dir === 'down' ? (cur <= t.price) : (cur >= t.price);
      if (reached) { t.firedAt = new Date().toISOString(); t.firedPrice = cur; hits.push({ t: t, cur: cur }); }
    });
    if (!hits.length) return;
    save();
    renderTargets();

    var body = hits.map(function (h) {
      return 'عيار ' + h.t.karat + ' بقى ' + fmt(h.cur) + ' ج.م، والتنبيه كان على ' + fmt(h.t.price) + '.';
    }).join(' ');
    var banner = $('target-hit');
    $('target-hit-body').textContent = body;
    banner.hidden = false;

    if ('Notification' in window && Notification.permission === 'granted') {
      var title = 'ذهبك — وصل السعر اللي مستنيه';
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready.then(function (reg) {
            reg.showNotification(title, { body: body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'zahabak-target', renotify: true });
          }).catch(function () {});
        } else {
          new Notification(title, { body: body, icon: 'icons/icon-192.png' });
        }
      } catch (e) { /* التنبيه جوه التطبيق كفاية */ }
    }
  }

  /* ---------- item sheet ---------- */
  var editItemId = null;
  var itemKarat = '21';

  function setSeg(container, attr, value) {
    Array.prototype.forEach.call(container.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value)));
    });
  }

  function openItemSheet(id) {
    editItemId = id || null;
    var it = id ? state.items.filter(function (x) { return x.id === id; })[0] : null;
    itemKarat = it ? String(it.karat) : '21';
    $('item-sheet-title').textContent = it ? 'تعديل القطعة' : 'ضيف قطعة';
    $('item-grams').value = it ? String(it.grams) : '';
    $('item-name').value = it ? (it.name || '') : '';
    $('item-paid').value = (it && typeof it.paid === 'number' && it.paid > 0) ? String(it.paid) : '';
    $('item-delete').hidden = !it;
    $('item-error').hidden = true;
    setSeg($('karat-seg'), 'karat', itemKarat);
    updateItemHint();
    var dlg = $('item-sheet');
    if (!dlg.open) dlg.showModal();
    if (!it) setTimeout(function () { $('item-grams').focus(); }, 60);
  }

  function updateItemHint() {
    var p = prices();
    var g = parseFloat($('item-grams').value);
    var hint = $('item-hint');
    if (!p) { hint.textContent = ''; return; }
    if (!g || g <= 0) { hint.textContent = 'سعر جرام عيار ' + itemKarat + ' النهاردة ' + fmt(p[itemKarat]) + ' ج.م'; return; }
    var val = g * p[itemKarat];
    hint.textContent = 'قيمته النهاردة حوالي ' + fmt(val) + ' ج.م (' + fmt(p[itemKarat]) + ' × ' + gram(g) + ')';
  }

  /* ---------- target sheet ---------- */
  var editTargetId = null;
  var targetKarat = '21';
  var targetDir = 'up';

  function openTargetSheet(id) {
    editTargetId = id || null;
    var t = id ? state.targets.filter(function (x) { return x.id === id; })[0] : null;
    targetKarat = t ? String(t.karat) : '21';
    targetDir = t ? (t.dir || 'up') : 'up';
    $('target-price').value = t ? String(t.price) : '';
    $('target-delete').hidden = !t;
    $('target-error').hidden = true;
    setSeg($('target-karat-seg'), 'karat', targetKarat);
    setSeg($('target-dir-seg'), 'dir', targetDir);
    updateTargetHint();
    var dlg = $('target-sheet');
    if (!dlg.open) dlg.showModal();
    if (!t) setTimeout(function () { $('target-price').focus(); }, 60);
  }

  function updateTargetHint() {
    var p = prices();
    var hint = $('target-hint');
    if (!p) { hint.textContent = ''; return; }
    hint.textContent = 'سعر جرام عيار ' + targetKarat + ' دلوقتي ' + fmt(p[targetKarat]) + ' ج.م';
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = document.querySelector('.toast');
    if (!t) { t = el('div', 'toast'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------- views ---------- */
  function setView(name) {
    if (['wallet', 'targets', 'about'].indexOf(name) < 0) name = 'wallet';
    ['wallet', 'targets', 'about'].forEach(function (v) {
      var sec = $('view-' + v);
      if (sec) sec.hidden = (v !== name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      if (b.dataset.view === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    try { history.replaceState(null, '', name === 'wallet' ? location.pathname + location.search : '#' + name); } catch (e) {}
    window.scrollTo(0, 0);
  }

  /* ---------- notifications ---------- */
  function renderNotifState() {
    var elx = $('notif-state');
    var btn = $('btn-allow-notif');
    if (!elx) return;
    if (!('Notification' in window)) {
      elx.textContent = 'المتصفح ده مش بيدعم الإشعارات. التنبيه هيظهر جوه التطبيق.';
      btn.hidden = true;
      return;
    }
    if (Notification.permission === 'granted') {
      elx.textContent = 'الإشعارات مسموحة.';
      btn.hidden = true;
    } else if (Notification.permission === 'denied') {
      elx.textContent = 'المتصفح رافض الإشعارات. تقدر تسمح بيها من إعدادات الموقع في المتصفح. التنبيه هيظهر جوه التطبيق على أي حال.';
      btn.hidden = true;
    } else {
      elx.textContent = '';
      btn.hidden = false;
    }
  }

  /* ---------- boot ---------- */
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function boot() {
    // tabs
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () { setView(b.dataset.view); });
    });

    // add buttons
    $('btn-add-item').addEventListener('click', function () { openItemSheet(null); });
    $('btn-add-first').addEventListener('click', function () { openItemSheet(null); });
    $('btn-add-target').addEventListener('click', function () { openTargetSheet(null); });
    $('btn-add-first-target').addEventListener('click', function () { openTargetSheet(null); });

    // item sheet
    $('item-cancel').addEventListener('click', function () { $('item-sheet').close(); });
    $('karat-seg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-karat]');
      if (!b) return;
      itemKarat = b.dataset.karat;
      setSeg($('karat-seg'), 'karat', itemKarat);
      updateItemHint();
    });
    $('item-grams').addEventListener('input', updateItemHint);
    $('item-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var g = parseFloat($('item-grams').value);
      var err = $('item-error');
      if (!g || g <= 0) { err.textContent = 'اكتب الوزن بالجرام.'; err.hidden = false; return; }
      if (g > 100000) { err.textContent = 'الرقم كبير أوي. راجع الوزن.'; err.hidden = false; return; }
      var paidRaw = $('item-paid').value.trim();
      var paid = paidRaw === '' ? null : parseFloat(paidRaw);
      if (paidRaw !== '' && (!isFinite(paid) || paid < 0)) { err.textContent = 'اللي دفعته لازم يكون رقم صحيح.'; err.hidden = false; return; }
      var name = $('item-name').value.trim().slice(0, 40);
      err.hidden = true;

      if (editItemId) {
        state.items.forEach(function (it) {
          if (it.id !== editItemId) return;
          it.karat = Number(itemKarat); it.grams = g; it.name = name; it.paid = paid;
        });
      } else {
        state.items.push({ id: uid(), karat: Number(itemKarat), grams: g, name: name, paid: paid, at: new Date().toISOString() });
      }
      save(); renderAll(); $('item-sheet').close(); toast('اتحفظت');
    });
    $('item-delete').addEventListener('click', function () {
      if (!editItemId) return;
      if (!confirm('تمسح القطعة دي؟')) return;
      state.items = state.items.filter(function (x) { return x.id !== editItemId; });
      save(); renderAll(); $('item-sheet').close(); toast('اتمسحت');
    });

    // target sheet
    $('target-cancel').addEventListener('click', function () { $('target-sheet').close(); });
    $('target-karat-seg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-karat]');
      if (!b) return;
      targetKarat = b.dataset.karat;
      setSeg($('target-karat-seg'), 'karat', targetKarat);
      updateTargetHint();
    });
    $('target-dir-seg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-dir]');
      if (!b) return;
      targetDir = b.dataset.dir;
      setSeg($('target-dir-seg'), 'dir', targetDir);
    });
    $('target-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var price = parseFloat($('target-price').value);
      var err = $('target-error');
      if (!price || price <= 0) { err.textContent = 'اكتب السعر اللي عايز تتنبه عنده.'; err.hidden = false; return; }
      err.hidden = true;
      if (editTargetId) {
        state.targets.forEach(function (t) {
          if (t.id !== editTargetId) return;
          t.karat = Number(targetKarat); t.dir = targetDir; t.price = price; t.firedAt = null; t.firedPrice = null;
        });
      } else {
        state.targets.push({ id: uid(), karat: Number(targetKarat), dir: targetDir, price: price, at: new Date().toISOString(), firedAt: null });
      }
      save(); renderTargets(); $('target-sheet').close(); toast('التنبيه اتحفظ');
      checkTargets();
    });
    $('target-delete').addEventListener('click', function () {
      if (!editTargetId) return;
      state.targets = state.targets.filter(function (x) { return x.id !== editTargetId; });
      save(); renderTargets(); $('target-sheet').close(); toast('اتمسح');
    });

    $('btn-target-ok').addEventListener('click', function () { $('target-hit').hidden = true; });

    // notifications
    $('btn-allow-notif').addEventListener('click', function () {
      if (!('Notification' in window)) return;
      Notification.requestPermission().then(function () { renderNotifState(); });
    });

    var startView = (location.hash || '').replace('#', '');
    if (startView) setView(startView);
    window.addEventListener('hashchange', function () {
      setView((location.hash || '').replace('#', '') || 'wallet');
    });

    $('version-line').textContent = 'ذهبك · نسخة ' + VERSION;
    renderNotifState();
    renderAll();

    // أول تحميل: اعرض المحفوظ فورًا، وحدّث من النت
    refresh();

    // رجوع للنت أو رجوع للتطبيق بعد شوية
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      var s = snap();
      var age = s && s.at ? Date.now() - new Date(s.at).getTime() : Infinity;
      if (age > 5 * 60 * 1000) refresh();
    });

    // التنبيهات بتتراجع كل دقيقة والتطبيق مفتوح
    setInterval(function () { checkTargets(); }, 60 * 1000);

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
