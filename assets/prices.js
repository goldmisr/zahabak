/* ذهبك — محرك السعر، نفس حساب صفحة سعر الذهب في مصر.
   المصدر: gold-api.com لسعر الأونصة، وopen.er-api.com لسعر الدولار المرجعي اليومي.
   كل الأرقام محسوبة؛ مفيش أي سعر محلي مسحوب من أي جهة. */
(function () {
  'use strict';

  var OZ = 31.1034768;
  var API_SPOT = 'https://api.gold-api.com/price/XAU';
  var API_FX = 'https://open.er-api.com/v6/latest/USD';
  var FRESH_MS = 30 * 60 * 1000;

  // fetch أول، ولو المتصفح رفض (زي WebView بيفتح الملفات المحلية) بنجرب XHR
  function fetchJSON(url) {
    if (typeof fetch === 'function') {
      return fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error(url + ' ' + r.status);
        return r.json();
      }).catch(function (e) { return xhrJSON(url, e); });
    }
    return xhrJSON(url);
  }

  function xhrJSON(url, firstError) {
    return new Promise(function (resolve, reject) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', url, true);
        x.timeout = 12000;
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) {
            try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(e); }
          } else { reject(new Error(url + ' ' + x.status)); }
        };
        x.onerror = function () { reject(firstError || new Error('network')); };
        x.ontimeout = function () { reject(firstError || new Error('timeout')); };
        x.send();
      } catch (e) { reject(firstError || e); }
    });
  }

  // سوق الذهب العالمي: مقفول من الجمعة 5 العصر نيويورك لحد الأحد 6 المغرب
  function marketState(now) {
    var parts;
    try {
      parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
      }).formatToParts(now);
    } catch (e) { return 'open'; }
    var wd = '', hh = 0, mm = 0;
    parts.forEach(function (p) {
      if (p.type === 'weekday') wd = p.value;
      if (p.type === 'hour') hh = parseInt(p.value, 10) % 24;
      if (p.type === 'minute') mm = parseInt(p.value, 10);
    });
    var mins = hh * 60 + mm;
    if (wd === 'Fri' && mins >= 17 * 60) return 'closed';
    if (wd === 'Sat') return 'closed';
    if (wd === 'Sun' && mins < 18 * 60) return 'closed';
    return 'open';
  }

  function fetchLive() {
    return Promise.all([
      fetchJSON(API_SPOT),
      fetchJSON(API_FX).catch(function () { return null; })
    ]).then(function (res) {
      var spot = res[0], fxres = res[1];
      if (!spot || typeof spot.price !== 'number') throw new Error('no spot');
      var out = {
        spot: spot.price,
        spotAt: spot.updatedAt ? new Date(spot.updatedAt).toISOString() : new Date().toISOString(),
        fx: null,
        fxDate: null,
        at: new Date().toISOString()
      };
      if (fxres && fxres.rates && typeof fxres.rates.EGP === 'number') {
        out.fx = fxres.rates.EGP;
        var d = fxres.time_last_update_utc ? new Date(fxres.time_last_update_utc) : null;
        out.fxDate = (d && !isNaN(d)) ? d.toISOString().slice(0, 10) : null;
      }
      if (!out.fx) throw new Error('no fx');
      return out;
    });
  }

  function karatPrices(spot, fx) {
    if (!spot || !fx) return null;
    var g24 = (spot / OZ) * fx;
    return {
      '24': g24,
      '22': g24 * 22 / 24,
      '21': g24 * 21 / 24,
      '18': g24 * 18 / 24,
      '14': g24 * 14 / 24
    };
  }

  window.ZP = {
    OZ: OZ, FRESH_MS: FRESH_MS,
    marketState: marketState,
    fetchLive: fetchLive,
    karatPrices: karatPrices
  };
})();
