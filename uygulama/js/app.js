/*
 * Alvoo Player — Hisense VIDAA sürümü. Tizen sürümünden (2.2.0) türetilmiştir; VIDAA'ya özgü yerler "VIDAA:" ile işaretlidir.
 * Eski TV tarayıcıları için ES5 ile yazılmıştır (var, function, XMLHttpRequest).
 * Özellikler: Xtream Codes / M3U, canlı kanallar (kategori, favori, EPG), filmler, diziler, arama,
 * 16 dil, uzaktan kumanda ile gezinme, oynatıcı (TV'nin kendi <video> oynatıcısı → hls.js / mpegts.js).
 */
(function () {
  'use strict';

  var VERSION = '2.2.0';
  var DISCLAIMER = 'Alvoo Player bir medya oynatıcısı ve liste yöneticisidir; kanal, film veya dizi içeriği sağlamaz, satmaz ve önermez. Yalnızca yasal olarak erişim hakkınız bulunan kaynakları (kendi sağlayıcınızın listesi, kendi sunucunuz, kendi arşiviniz) ekleyin.';

  // ------------------------------------------------------------------ Platform
  var PLATFORM = window.ALVOO_PLATFORM || (function () {   // VIDAA: index.html belirler
    var ua = navigator.userAgent || '';
    if (window.tizen || /Tizen/i.test(ua)) return 'tizen';
    if (window.PalmSystem || window.webOS || /Web0S|webOS/i.test(ua)) return 'webos';
    if (/VIDAA|Hisense/i.test(ua)) return 'vidaa';
    return 'browser';
  })();

  var KEYS = {
    LEFT: [37], UP: [38], RIGHT: [39], DOWN: [40], ENTER: [13],
    BACK: [10009, 461, 8, 27],
    CH_UP: [427, 33], CH_DOWN: [428, 34],
    PLAY_PAUSE: [10252, 463, 179, 32], PLAY: [415], PAUSE: [19], REWIND: [412], FORWARD: [417],
    IME_DONE: [65376], IME_CANCEL: [65385],
    RED: [403], STOP: [413]
  };
  function isKey(code, group) { return KEYS[group].indexOf(code) >= 0; }

  if (PLATFORM === 'tizen') {
    try {
      ['ChannelUp', 'ChannelDown', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'ColorF0Red'].forEach(function (k) {
        try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* desteklenmeyen tuş */ }
      });
    } catch (e) { /* eski Tizen */ }
  }

  // ------------------------------------------------------------------ Depolama
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('kode.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('kode.' + k, JSON.stringify(v)); } catch (e) { /* dolu */ } }
  };

  // ------------------------------------------------------------------ Dil
  var I18N = window.KODE_I18N || { keys: {}, langs: {} };
  var LANGS = [
    ['tr', 'Türkçe'], ['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français'], ['nl', 'Nederlands'],
    ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['pl', 'Polski'], ['ro', 'Română'],
    ['ru', 'Русский'], ['uk', 'Українська'], ['az', 'Azərbaycanca'], ['ar', 'العربية'], ['fa', 'فارسی'], ['zh', '中文']
  ];
  function systemLang() {
    var l = ((navigator.language || 'tr') + '').toLowerCase().split('-')[0];
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === l) return l;
    return 'en';
  }
  var lang = store.get('lang', '') || systemLang();
  /** Türkçe kaynak metin → seçili dil (yoksa İngilizce, o da yoksa Türkçe). %1$s, %2$s… yer tutucuları doldurulur. */
  function t(src) {
    var id = I18N.keys[src];
    var out = src, used = 'tr';
    if (id && lang !== 'tr') {
      var table = I18N.langs[lang] || {};
      if (table[id]) { out = table[id]; used = lang; } else if ((I18N.langs.en || {})[id]) { out = I18N.langs.en[id]; used = 'en'; }
    }
    if (out.indexOf('|') >= 0) {
      var forms = out.split('|');
      out = forms[Math.min(forms.length - 1, pluralIndex(used, countOf(arguments)))];
    }
    for (var i = 1; i < arguments.length; i++) out = out.split('%' + i + '$s').join(String(arguments[i]));
    return out.split('%%').join('%');
  }
  /** Çoğul biçimi için ilk sayısal argüman (Android sürümüyle aynı kural). */
  function countOf(args) {
    for (var i = 1; i < args.length; i++) {
      var a = args[i];
      if (typeof a === 'number') return Math.abs(Math.floor(a));
      var s = String(a);
      if (/\d/.test(s) && !/[A-Za-zÀ-ɏЀ-ӿ]/.test(s)) return parseInt(s.replace(/\D/g, ''), 10) || 0;
    }
    return 0;
  }
  /** CLDR çoğul kuralları; çeviri dosyalarındaki biçim sırası Android'deki I18n.pluralIndex ile aynıdır. */
  function pluralIndex(tag, n) {
    var m10 = n % 10, m100 = n % 100;
    switch (tag) {
      case 'tr': case 'az': case 'fa': case 'zh': return 0;
      case 'fr': return n <= 1 ? 0 : 1;
      case 'ro': return n === 1 ? 0 : (n === 0 || (m100 >= 1 && m100 <= 19)) ? 1 : 2;
      case 'pl': return n === 1 ? 0 : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? 1 : 2;
      case 'ru': case 'uk': return (m10 === 1 && m100 !== 11) ? 0 : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? 1 : 2;
      case 'ar': return n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : (m100 >= 3 && m100 <= 10) ? 3 : (m100 >= 11 && m100 <= 99) ? 4 : 5;
      default: return n === 1 ? 0 : 1;
    }
  }
  function applyDirection() {
    document.documentElement.lang = lang;
    document.documentElement.dir = (lang === 'ar' || lang === 'fa') ? 'rtl' : 'ltr';
  }

  // ------------------------------------------------------------------ Yardımcılar
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    return (h > 0 ? h + ':' + pad(m) : m) + ':' + pad(s);
  }
  function initials(name) {
    var w = String(name || '?').replace(/[^\wÇĞİÖŞÜçğıöşü ]/g, ' ').trim().split(/\s+/);
    return ((w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : '')).toUpperCase();
  }
  function b64(s) {
    try { return decodeURIComponent(escape(atob(s))); } catch (e) { return s || ''; }
  }
  var toastTimer = null;
  /** TV menü ayarı (sesli kılavuz, altyazı); TV dışında undefined. */
  function tvMenu(key) { try { return webapis.tvinfo.getMenuValue(webapis.tvinfo.TvInfoMenuKey[key]); } catch (e) { return undefined; } }
  /** Sesli kılavuz: DOM odağı olmayan iletiler ve giriş kutuları bu görünmez öğeden okunur. */
  function say(text, takeFocus) {
    var el = $('tts');
    el.textContent = text || '';
    if (takeFocus) { try { el.focus({ preventScroll: true }); } catch (e) { /* */ } }
  }
  function toast(msg) {
    say(msg);
    var el = $('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, 3500);
  }
  function loading(on, text) {
    $('loading').className = on ? 'on' : '';
    $('loading-text').textContent = text || '';
  }
  function http(url, asText, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = timeoutMs || 30000;
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) {
          if (asText) return resolve(x.responseText);
          try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(new Error(t('Sunucu yanıtı okunamadı.'))); }
        } else if (x.status === 401 || x.status === 403) {
          reject(new Error(t('Sunucu kullanıcı adı veya şifreyi kabul etmedi (HTTP %1$s). Göz simgesiyle şifreyi kontrol edin; hesabın aktif olduğundan emin olun.', x.status)));
        } else {
          reject(new Error(t('Sunucuya bağlanılamadı. Adresi ve internet bağlantısını kontrol edin.') + ' (HTTP ' + x.status + ')'));
        }
      };
      // VIDAA: uygulama https sayfasından açılır; tarayıcı http sunucuyu sebep bildirmeden engelleyebilir.
      x.onerror = function () { reject(new Error(t(location.protocol === 'https:' && /^http:/i.test(url) && online() ? 'Bu TV, şifresiz (http) adreslere izin vermiyor olabilir. Sağlayıcınızın https adresi varsa onu kullanın.' : 'Sunucuya bağlanılamadı. Adresi ve internet bağlantısını kontrol edin.'))); };
      x.ontimeout = function () { reject(new Error(t('Sunucu yanıt vermedi (zaman aşımı).'))); };
      x.send();
    });
  }

  // ------------------------------------------------------------------ Kaynak (Xtream / M3U)
  var account = store.get('account', null);   // {type:'xtream', server, user, pass} | {type:'m3u', url}
  var data = { liveCats: [], live: [], radio: [], vodCats: {}, seriesCats: {}, vodCatList: [], seriesCatList: [], loaded: false };
  var favorites = store.get('favorites', {});  // id → true
  var recent = store.get('recent', []);        // [{id, kind}]
  var settings = store.get('settings', { liveFormat: 'm3u8' });

  function cleanServer(s) {
    s = String(s || '').replace(/\s+/g, '').replace(/\/+$/, '');
    if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
    return s.replace(/\/(player_api\.php|get\.php).*$/i, '');
  }
  function api(action, extra) {
    var a = account;
    var url = a.server + '/player_api.php?username=' + encodeURIComponent(a.user) + '&password=' + encodeURIComponent(a.pass);
    if (action) url += '&action=' + action;
    if (extra) url += '&' + extra;
    return http(url);
  }
  function liveUrl(ch, other) {
    if (ch.url) return other ? '' : ch.url;
    var a = account;
    return a.server + '/live/' + encodeURIComponent(a.user) + '/' + encodeURIComponent(a.pass) + '/' + ch.sid + '.' + (((settings.liveFormat || 'm3u8') === 'm3u8') === !other ? 'm3u8' : 'ts');
  }
  function isFile(ch) { return !!ch.url && /\.(mp4|m4v|mkv|mov|avi|webm|mp3)(\?|$)/i.test(ch.url); }
  function vodUrl(item) {
    if (item.url) return item.url;
    var a = account;
    return a.server + '/movie/' + encodeURIComponent(a.user) + '/' + encodeURIComponent(a.pass) + '/' + item.sid + '.' + (item.ext || 'mp4');
  }
  function episodeUrl(ep) {
    var a = account;
    return a.server + '/series/' + encodeURIComponent(a.user) + '/' + encodeURIComponent(a.pass) + '/' + ep.id + '.' + (ep.ext || 'mp4');
  }

  function parseM3U(text) {
    var lines = text.split(/\r?\n/), out = [], cur = null, cats = {}, seen = {}, n = 0;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (l.indexOf('#EXTINF') === 0) {
        var m = /^#EXTINF:(?:[^,"]|"[^"]*")*,(.*)$/.exec(l);   // ad, tırnak dışındaki ilk virgülden sonradır
        var name = (m ? m[1] : l.substring(l.lastIndexOf(',') + 1)).trim();
        var logo = (/tvg-logo="([^"]*)"/i.exec(l) || [])[1] || '';
        var group = (/group-title="([^"]*)"/i.exec(l) || [])[1] || t('Diğer');
        var radio = /radio="?true"?/i.test(l);
        cur = { name: name, logo: logo, cat: group, radio: radio };
      } else if (l && l.charAt(0) !== '#' && cur) {
        n++;
        // Kimlik satır sırasına bağlı değildir: listeye kanal eklenince favoriler kaymaz.
        var key = cur.cat + '|' + cur.name;
        seen[key] = (seen[key] || 0) + 1;
        cur.id = 'm' + key + (seen[key] > 1 ? '|' + seen[key] : '');
        cur.num = n;
        cur.url = l;
        if (/\/movie\/|\/series\//i.test(l)) { cur = null; continue; }
        out.push(cur);
        cats[cur.cat] = true;
        cur = null;
      }
    }
    var catList = Object.keys(cats).map(function (c) { return { id: c, name: c }; });
    return { cats: catList, channels: out };
  }

  var loadSeq = 0, abortLoad = null;
  /** Yükleme sürerken Geri: bekleyen işlem bırakılır, geç gelen yanıt yok sayılır. */
  function cancelLoad() { if (abortLoad) { loadSeq++; abortLoad({ cancelled: true }); } }
  function loadLibrary() {
    var seq = ++loadSeq;
    function check() { if (seq !== loadSeq) throw { cancelled: true }; }
    loading(true, t('Kanal listeleri senkronize ediliyor…'));
    var p;
    if (account.type === 'm3u') {
      p = http(account.url, true, 90000).then(function (text) {
        check();
        if (text.indexOf('#EXTM3U') < 0 && text.indexOf('#EXTINF') < 0) throw new Error(t('Geçerli bir M3U listesi değil.'));
        var r = parseM3U(text);
        data.liveCats = r.cats;
        data.live = r.channels.filter(function (c) { return !c.radio; });
        data.radio = r.channels.filter(function (c) { return c.radio; });
      });
    } else {
      p = api('', '').then(function (info) {
        check();
        if (info && info.user_info && String(info.user_info.auth) === '0') {
          throw new Error(t('Sunucu kullanıcı adı veya şifreyi kabul etmedi (HTTP %1$s). Göz simgesiyle şifreyi kontrol edin; hesabın aktif olduğundan emin olun.', 401));
        }
        return Promise.all([api('get_live_categories'), api('get_live_streams')]);
      }).then(function (res) {
        check();
        var cats = res[0] || [], streams = res[1] || [];
        var catName = {};
        data.liveCats = cats.map(function (c) { catName[c.category_id] = c.category_name; return { id: String(c.category_id), name: c.category_name }; });
        var list = streams.map(function (s, i) {
          return {
            id: 'x' + s.stream_id, sid: s.stream_id, num: s.num || (i + 1), name: s.name || '', logo: s.stream_icon || '',
            cat: String(s.category_id), catName: catName[s.category_id] || '', radio: s.stream_type === 'radio_streams' || /radyo|radio/i.test(catName[s.category_id] || ''),
            epgId: s.epg_channel_id || ''
          };
        });
        data.live = list.filter(function (c) { return !c.radio; });
        data.radio = list.filter(function (c) { return c.radio; });
      });
    }
    return new Promise(function (resolve, reject) { abortLoad = reject; p.then(resolve, reject); }).then(function () {
      abortLoad = null;
      data.vodCats = {}; data.seriesCats = {}; data.vodCatList = []; data.seriesCatList = []; vodCat = null; seriesCat = null; epgCache = {};
      data.loaded = true;
      loading(false);
      toast(t('%1$s kanal eklendi: %2$s.', data.live.length + data.radio.length, accountLabel()));
    }, function (e) { abortLoad = null; loading(false); throw e; });
  }
  function accountLabel() { return account.type === 'm3u' ? 'M3U' : account.server.replace(/^https?:\/\//, ''); }
  function findChannel(id) {
    var all = data.live.concat(data.radio);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  /** film: ana sayfada gösterilip oynatılabilmesi için saklanan film bilgisi; kanallarda yalnız true tutulur. */
  function toggleFav(id, film) {
    if (favorites[id]) delete favorites[id]; else favorites[id] = film ? { src: accountLabel(), sid: film.sid, name: film.name, logo: film.cover, ext: film.ext } : true;
    store.set('favorites', favorites);
    toast(favorites[id] ? t('Favorilere Ekle') + ' ✓' : t('Favorilerden Çıkar') + ' ✓');
  }
  function pushRecent(id, kind) {
    recent = recent.filter(function (r) { return r.id !== id; });
    recent.unshift({ id: id, kind: kind });
    recent = recent.slice(0, 20);
    store.set('recent', recent);
  }

  // ------------------------------------------------------------------ Odak yönetimi (uzaktan kumanda)
  var focused = null;
  var lastFocus = {};
  function scope() {
    if (dialogBack) return $('dialog');
    if (current === 'player') return $('screen-player');
    var detail = document.querySelector('#screen-' + current + ' .detail.on');
    return detail || $('app');
  }
  function focusables() {
    var nodes = scope().querySelectorAll('.f');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && nodes[i].offsetParent !== null) out.push(nodes[i]);
    }
    return out;
  }
  function setFocus(el) {
    if (!el) return;
    if (focused && focused !== el) focused.className = focused.className.replace(/\s?focus\b/g, '');
    focused = el;
    if (el.className.indexOf('focus') < 0) el.className += ' focus';
    // TV klavyesi yalnız Tamam'a basınca açılır; alan üzerinden geçmek klavyeyi açmaz.
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement !== el) { document.activeElement.blur(); }
    // Sesli kılavuz yalnız gerçek DOM odağını okur. Giriş kutusuna odak vermek klavyeyi açacağı için etiketi okunur.
    if (el.tagName === 'INPUT') {
      if (document.activeElement !== el) {
        var lb = el.id === 'in-pass' ? t('Şifre') : (el.getAttribute('aria-label') || '');
        say(lb + (el.type === 'password' || el.id === 'in-pass' ? '' : ' ' + el.value), true);
      }
    } else { el.tabIndex = -1; if (!el.getAttribute('role')) el.setAttribute('role', 'button'); try { el.focus({ preventScroll: true }); } catch (e) { /* */ } }
    ensureVisible(el);
    scrollBar(el);
    if (dialogBack) return;
    lastFocus[current] = el.getAttribute('data-key') || null;
    if (el.getAttribute('data-onfocus')) handlers.focus(el);
  }
  /** Sayfadan uzun listelerde konum göstergesi. */
  function scrollBar(el) {
    var bar = $('scroll'), p = el.parentNode;
    while (p && p !== document.body) {
      if (p.clientHeight > 150 && p.scrollHeight > p.clientHeight + 40 && window.getComputedStyle(p).overflowY === 'hidden') {
        var b = p.getBoundingClientRect(), o = document.body.getBoundingClientRect(), k = (o.width / 1920) || 1;
        var h = Math.max(40, p.clientHeight * p.clientHeight / p.scrollHeight);
        bar.style.left = ((b.right - o.left) / k + 4) + 'px';
        bar.style.top = ((b.top - o.top) / k + (p.clientHeight - h) * p.scrollTop / (p.scrollHeight - p.clientHeight)) + 'px';
        bar.style.height = h + 'px';
        bar.style.display = 'block';
        return;
      }
      p = p.parentNode;
    }
    bar.style.display = 'none';
  }
  function ensureVisible(el) {
    var p = el.parentNode;
    while (p && p !== document.body) {
      var st = window.getComputedStyle(p);
      if ((st.overflowY === 'hidden' || st.overflowY === 'auto') && p.scrollHeight > p.clientHeight + 2) {
        var top = el.offsetTop - p.offsetTop, bottom = top + el.offsetHeight;
        if (el.offsetParent !== p) { top = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop; bottom = top + el.offsetHeight; }
        if (top < p.scrollTop + 10) p.scrollTop = Math.max(0, top - 20);
        else if (bottom > p.scrollTop + p.clientHeight - 10) p.scrollTop = bottom - p.clientHeight + 20;
      }
      if ((st.overflowX === 'hidden' || st.overflowX === 'auto') && p.scrollWidth > p.clientWidth + 2) {
        var left = el.getBoundingClientRect().left - p.getBoundingClientRect().left + p.scrollLeft, right = left + el.offsetWidth;
        if (left < p.scrollLeft + 10) p.scrollLeft = Math.max(0, left - 20);
        else if (right > p.scrollLeft + p.clientWidth - 10) p.scrollLeft = right - p.clientWidth + 20;
      }
      p = p.parentNode;
    }
  }
  function move(dir) {
    var list = focusables();
    if (!list.length) return;
    if (!focused || list.indexOf(focused) < 0) { setFocus(list[0]); return; }
    var a = focused.getBoundingClientRect();
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = Infinity, bestOverlap = null, bestOverlapScore = Infinity;
    var bar = $('topbar');
    var fromBar = bar.contains(focused);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === focused) continue;
      // Sağ/sol tuşuyla içerikten üst sekmelere atlanmaz.
      if ((dir === 'left' || dir === 'right') && !fromBar && bar.contains(el)) continue;
      var b = el.getBoundingClientRect();
      var bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var dx = bx - ax, dy = by - ay, primary, cross;
      if (dir === 'left') { if (b.right > a.left + 4 && bx >= ax) continue; primary = -dx; cross = Math.abs(dy); }
      else if (dir === 'right') { if (b.left < a.right - 4 && bx <= ax) continue; primary = dx; cross = Math.abs(dy); }
      else if (dir === 'up') { if (b.bottom > a.top + 4 && by >= ay) continue; primary = -dy; cross = Math.abs(dx); }
      else { if (b.top < a.bottom - 4 && by <= ay) continue; primary = dy; cross = Math.abs(dx); }
      if (primary <= 0) continue;
      var score = primary + cross * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
      // Aynı sıradaki (dikey/yatay örtüşen) öğeler önceliklidir.
      var overlap = (dir === 'left' || dir === 'right') ? (b.top < a.bottom && b.bottom > a.top) : (b.left < a.right && b.right > a.left);
      // Geniş alanlar (giriş kutuları) merkezleri uzak diye atlanmaz.
      var near = primary + cross * 0.1;
      if (overlap && near < bestOverlapScore) { bestOverlapScore = near; bestOverlap = el; }
    }
    // Yan yana düğme sırasının sonunda sağ/sol başka satıra atlamaz.
    if (!bestOverlap && (dir === 'left' || dir === 'right') && /(^|\s)chip(\s|$)/.test(focused.className)) return;
    if (bestOverlap || best) setFocus(bestOverlap || best);
  }
  function restoreFocus() {
    var key = lastFocus[current];
    var list = focusables();
    var el = null;
    if (key) for (var i = 0; i < list.length; i++) if (list[i].getAttribute('data-key') === key) { el = list[i]; break; }
    if (!el) {
      // Önce ekranın içeriği (sekmeler değil).
      var screen = $('screen-' + current);
      for (var j = 0; j < list.length; j++) if (screen && screen.contains(list[j])) { el = list[j]; break; }
    }
    setFocus(el || list[0]);
  }

  // ------------------------------------------------------------------ Pencere (çıkış onayı, ağ ve açılış hatası)
  var dialogBack = null, dialogActs = [], dialogKind = '';
  /** buttons: [[metin, işlev]]; Geri tuşu onBack'i çalıştırır. Aynı anda tek pencere açıktır. */
  function openDialog(kind, title, text, buttons, onBack) {
    dialogKind = kind;
    dialogBack = onBack || function () {};
    dialogActs = buttons.map(function (b) { return b[1]; });
    $('dialog-box').innerHTML = '<div class="title">' + esc(title) + '</div>' + (text ? '<div class="dialog-text">' + esc(text) + '</div>' : '') +
      buttons.map(function (b, i) { return '<div class="btn f' + (i || kind === 'tracks' ? ' alt' : '') + '" data-act="dialog" data-arg="' + i + '">' + esc(b[0]) + '</div>'; }).join('');
    $('dialog').className = kind === 'tracks' ? 'on column' : 'on';
    var first = focusables()[0];
    first.setAttribute('aria-label', title + '. ' + (text || '') + ' ' + first.textContent);   // sesli kılavuz başlığı da okur
    setFocus(first);
  }
  function dialogMove(step) {
    var list = focusables(), i = list.indexOf(focused) + step;
    if (i >= 0 && i < list.length) setFocus(list[i]);
  }
  function closeDialog() {
    if (!dialogBack) return;
    dialogBack = null; dialogActs = []; dialogKind = '';
    $('dialog').className = '';
    if (current && current !== 'player') restoreFocus(); else if (current) say('', true);
  }
  function confirmExit() {
    openDialog('exit', t('Çıkmak istediğinize emin misiniz?'), '', [[t('Vazgeç'), closeDialog], [t('Çık'), exitApp]], closeDialog);
  }

  // ------------------------------------------------------------------ Ekranlar
  var current = null;
  var history = [];
  var TABS = [
    ['home', 'Ana Sayfa'], ['live', 'Kanallar'], ['vod', 'Filmler'], ['series', 'Diziler'],
    ['radio', 'Radyolar'], ['search', 'Ara'], ['settings', 'Ayarlar']
  ];
  function renderTabs() {
    var html = '';
    if (account && izinli()) {
      for (var i = 0; i < TABS.length; i++) {
        var on = (TABS[i][0] === current && !(current === 'live' && liveMode === 'radio')) || (TABS[i][0] === 'radio' && current === 'live' && liveMode === 'radio' );
        html += '<div class="tab f' + (on ? ' active' : '') + '" data-key="tab-' + TABS[i][0] + '" data-act="tab" data-arg="' + TABS[i][0] + '">' + esc(t(TABS[i][1])) + '</div>';
      }
    }
    $('tabs').innerHTML = html;
  }
  /** Abonelik kilidi (js/odeme.js); ödeme kapalıyken her zaman true. */
  function izinli() { return !odeme || odeme.acikMi(); }
  function show(name, noHistory) {
    if (name !== 'odeme' && !izinli()) { name = 'odeme'; noHistory = true; }
    if (current && current !== name && !noHistory && current !== 'player') history.push(current);
    var fromPlayer = current === 'player';   // ayrıntı sayfasından açılan film bitince ayrıntıya dönülür
    if (name === 'home') history = [];   // Ana sayfada Geri her zaman çıkış onayıdır
    current = name;
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].className = screens[i].className.replace(/\s?active\b/g, '');
    var el = $('screen-' + name);
    el.className += ' active';
    if (name !== 'player') { renderTabs(); if (!(fromPlayer && el.querySelector('.detail.on'))) RENDER[name](); setTimeout(restoreFocus, 0); }
  }
  function back() {
    if (current === 'player') { Player.stop(); setPlaying(false); show(history.pop() || 'home', true); return; }
    var detail = document.querySelector('#screen-' + current + ' .detail.on');
    if (detail) { detail.className = 'detail'; lastFocus[current] = detailFrom; restoreFocus(); return; }
    if (!izinli()) { confirmExit(); return; }
    if (history.length) { show(history.pop(), true); return; }
    if (current !== 'home' && account && data.loaded) { show('home', true); return; }
    confirmExit();
  }
  function setPlaying(on) { if (on) $('scroll').style.display = 'none'; document.documentElement.className = document.body.className = on ? 'playing' : ''; }
  function exitApp() {
    Player.stop();
    try { if (PLATFORM === 'tizen') tizen.application.getCurrentApplication().exit(); } catch (e) { /* */ }
    try { if (PLATFORM === 'webos' && window.webOS && webOS.platformBack) webOS.platformBack(); else if (window.PalmSystem) window.PalmSystem.platformBack(); } catch (e) { /* */ }
    // VIDAA: pencere kapanmazsa kullanıcı pencerede takılı kalmaz.
    if (PLATFORM === 'vidaa') { closeDialog(); try { window.close(); } catch (e) { /* */ } }
  }

  var RENDER = {};

  // Giriş
  var loginMode = 'xtream';
  RENDER.login = function () {
    var a = account || {};
    var html = '<div class="panel"><div class="title">' + esc(t('Yeni Kaynak Ekle')) + '</div>' +
      '<div><span class="chip f' + (loginMode === 'xtream' ? ' on' : '') + '" data-key="mode-x" data-act="loginMode" data-arg="xtream">Xtream Codes</span>' +
      '<span class="chip f' + (loginMode === 'm3u' ? ' on' : '') + '" data-key="mode-m" data-act="loginMode" data-arg="m3u">M3U</span></div><br>';
    if (loginMode === 'xtream') {
      html += '<label class="lbl">' + esc(t('Sunucu adresi')) + '</label><input class="field f" id="in-server" aria-label="' + esc(t('Sunucu adresi')) + '" data-key="in-server" placeholder="http://example.com:8080" value="' + esc(a.server || '') + '">' +
        '<label class="lbl">' + esc(t('Kullanıcı adı')) + '</label><input class="field f" id="in-user" aria-label="' + esc(t('Kullanıcı adı')) + '" data-key="in-user" value="' + esc(a.user || '') + '">' +
        '<label class="lbl">' + esc(t('Şifre')) + '</label><div class="pass-row"><input class="field f" id="in-pass" data-key="in-pass" type="password" value="' + esc(a.pass || '') + '"><span class="chip f" data-key="eye" data-act="eye" aria-label="' + esc(t('Şifre')) + '">' + icon('eye') + '</span></div>';
    } else {
      html += '<label class="lbl">' + esc(t('Playlist URL')) + '</label><input class="field f" id="in-m3u" aria-label="' + esc(t('Playlist URL')) + '" data-key="in-m3u" placeholder="http://…/get.php?…&type=m3u_plus" value="' + esc(a.url || '') + '">';
    }
    html += '<div class="btn f" data-key="connect" data-act="connect">' + esc(t('Kaydet ve Senkronize Et')) + '</div>' +
      '<div class="muted" style="margin-top:20px;font-size:22px">' + esc(t(DISCLAIMER)) + '</div></div>';
    $('screen-login').innerHTML = html;
  };
  function connect() {
    var acc;
    if (loginMode === 'xtream') {
      var server = cleanServer($('in-server').value);
      var user = $('in-user').value.trim(), pass = $('in-pass').value.trim();
      if (!/^https?:\/\/[^\s/]+/i.test(server)) { toast(t('Adres http:// veya https:// ile başlamalıdır.')); return; }
      if (!user || !pass) { toast(t('Kullanıcı adı ve şifre gerekli.')); return; }
      acc = { type: 'xtream', server: server, user: user, pass: pass };
    } else {
      var url = $('in-m3u').value.replace(/\s+/g, '');
      if (!/^https?:\/\//i.test(url)) { toast(t('Adres http:// veya https:// ile başlamalıdır.')); return; }
      acc = { type: 'm3u', url: url };
    }
    var previous = account;
    account = acc;
    loadLibrary().then(function () {
      store.set('account', account);
      history = [];
      show('home', true);
    }, function (e) {
      account = previous;
      if (!e.cancelled) toast(e.message);
    });
  }

  var ICONS = {
    live: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M8 2l4 4 4-4M8 22h8"/>',
    vod: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16M16 4v16M3 12h18"/>',
    series: '<rect x="6" y="7" width="16" height="13" rx="2"/><path d="M2 16V5a2 2 0 0 1 2-2h13"/>',
    radio: '<rect x="2" y="8" width="20" height="13" rx="2"/><path d="M5 8l13-5M13 13h6M13 17h6"/><circle cx="7.5" cy="14.5" r="2.5"/>',
    eye: '<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L22 22"/>'
  };
  function icon(name) { return '<svg class="svg" viewBox="0 0 24 24">' + ICONS[name] + '</svg>'; }

  // Ana sayfa
  RENDER.home = function () {
    var favs = data.live.concat(data.radio).filter(function (c) { return favorites[c.id]; });
    var films = Object.keys(favorites).filter(function (k) { return favorites[k].src === accountLabel(); }).map(function (k) {
      var f = favorites[k]; return { id: k, name: f.name, logo: f.logo, act: 'playFav' };
    });
    var rec = recent.map(function (r) { return r.kind === 'live' ? findChannel(r.id) : null; }).filter(Boolean);
    var tiles = [
      ['live', icon('live'), t('Kanallar'), t('%1$s kanal', data.live.length)],
      ['vod', icon('vod'), t('Filmler'), t('Film kataloğu ve izleme durumu')],
      ['series', icon('series'), t('Diziler'), t('Diziler, sezonlar ve bölümler')],
      ['radio', icon('radio'), t('Radyolar'), t('%1$s kanal', data.radio.length)],
      ['search', icon('search'), t('Ara'), t('Kanal, film, dizi veya radyo ara…')]
    ];
    var html = '<div class="home-tiles">';
    tiles.forEach(function (x) {
      if (account.type === 'm3u' && (x[0] === 'vod' || x[0] === 'series')) return;
      html += '<div class="tile f" data-key="tile-' + x[0] + '" data-act="tab" data-arg="' + x[0] + '"><div class="ic">' + x[1] + '</div><div class="nm">' + esc(x[2]) + '</div><div class="ct">' + esc(x[3]) + '</div></div>';
    });
    html += '</div>';
    html += channelRow(t('Son izlenenler'), rec, 'rec');
    html += channelRow(t('Favoriler'), films.concat(favs), 'fav');
    $('screen-home').innerHTML = html;
  };
  function logoBox(url, name) {
    return '<div class="logo-box">' + (url ? '<img src="' + esc(url) + '" onerror="this.parentNode.innerHTML=\'<span class=ini>' + esc(initials(name)) + '</span>\'">' : '<span class="ini">' + esc(initials(name)) + '</span>') + '</div>';
  }
  function channelRow(title, list, prefix) {
    if (!list.length) return '';
    var html = '<div class="row-title">' + esc(title) + '</div><div class="row">';
    list.slice(0, 20).forEach(function (c) {
      html += '<div class="row-item f" data-key="' + prefix + '-' + esc(c.id) + '" data-act="' + (c.act || 'playLive') + '" data-arg="' + esc(c.id) + '">' + logoBox(c.logo, c.name) + '<div class="nm">' + esc(c.name) + '</div></div>';
    });
    return html + '</div>';
  }

  // Canlı kanallar / radyo
  var liveMode = 'live';
  var liveCat = '__all';
  var epgCache = {};
  function liveSource() { return liveMode === 'radio' ? data.radio : data.live; }
  function liveFiltered() {
    var src = liveSource();
    if (liveCat === '__fav') return src.filter(function (c) { return favorites[c.id]; });
    if (liveCat === '__all') return src;
    return src.filter(function (c) { return c.cat === liveCat; });
  }
  RENDER.live = function () {
    var src = liveSource();
    var counts = {};
    src.forEach(function (c) { counts[c.cat] = (counts[c.cat] || 0) + 1; });
    var cats = [{ id: '__all', name: t('Tümü') }, { id: '__fav', name: '★ ' + t('Favoriler') }].concat(
      data.liveCats.filter(function (c) { return counts[c.id]; }));
    var html = '<div class="cols"><div class="col-cats panel"><div class="list" id="live-cats">';
    cats.forEach(function (c) {
      html += '<div class="it f" data-key="cat-' + esc(c.id) + '" data-act="liveCat" data-arg="' + esc(c.id) + '"><span class="tx">' + esc(c.name) + '</span>' +
        (counts[c.id] ? '<span class="cnt">' + counts[c.id] + '</span>' : '') + (c.id === liveCat ? '<span class="gold">●</span>' : '') + '</div>';
    });
    html += '</div></div><div class="col-main panel"><div class="list" id="live-list">';
    var list = liveFiltered().slice(0, 600);
    if (!list.length) html += '<div class="it muted">' + esc(t('Bu kategoride kanal yok.')) + '</div>';
    list.forEach(function (c) {
      html += '<div class="it f" data-key="ch-' + esc(c.id) + '" data-act="playLive" data-arg="' + esc(c.id) + '" data-onfocus="epg">' +
        '<span class="n">' + esc(c.num) + '</span><span class="lg">' + (c.logo ? '<img src="' + esc(c.logo) + '" onerror="this.style.display=\'none\'">' : '') + '</span>' +
        '<span class="tx">' + esc(c.name) + '<span class="epg" id="epg-' + esc(c.id) + '">' + esc(epgCache[c.id] || '') + '</span></span>' +
        (favorites[c.id] ? '<span class="fav">★</span>' : '') + '</div>';
    });
    html += '</div></div></div>';
    $('screen-live').innerHTML = html;
  };
  function loadEpg(ch, cb) {
    if (!ch || !ch.sid || account.type !== 'xtream') return;
    if (epgCache[ch.id] !== undefined) { if (cb) cb(epgCache[ch.id]); return; }
    epgCache[ch.id] = '';
    api('get_short_epg', 'stream_id=' + ch.sid + '&limit=2').then(function (r) {
      var l = (r && r.epg_listings) || [];
      var parts = l.map(function (e) {
        var start = new Date((e.start_timestamp || 0) * 1000);
        return pad(start.getHours()) + ':' + pad(start.getMinutes()) + ' ' + b64(e.title);
      });
      epgCache[ch.id] = parts.join('  ›  ');
      var el = $('epg-' + ch.id);
      if (el) el.textContent = epgCache[ch.id];
      if (cb) cb(epgCache[ch.id]);
    }, function () { /* EPG yok */ });
  }

  // Filmler ve diziler
  var vodCat = null, seriesCat = null;
  RENDER.vod = function () { renderCatalog('vod'); };
  RENDER.series = function () { renderCatalog('series'); };
  function renderCatalog(kind) {
    var el = $('screen-' + kind);
    if (account.type !== 'xtream') {
      el.innerHTML = '<div class="cols"><div class="col-main panel" style="padding:40px">' + esc(t('Film ve dizi için Xtream Codes kaynağı gerekir.')) + '</div></div>';
      return;
    }
    var list = kind === 'vod' ? data.vodCatList : data.seriesCatList;
    if (!list.length) {
      el.innerHTML = '<div class="cols"><div class="col-main panel" style="padding:40px">' + esc(t('Katalog indiriliyor…')) + '</div></div>';
      api(kind === 'vod' ? 'get_vod_categories' : 'get_series_categories').then(function (cats) {
        var mapped = (cats || []).map(function (c) { return { id: String(c.category_id), name: c.category_name }; });
        if (!mapped.length) mapped = [{ id: '', name: t('Tümü') }];
        if (kind === 'vod') data.vodCatList = mapped; else data.seriesCatList = mapped;
        if (current === kind) { RENDER[kind](); restoreFocus(); }
      }, function (e) { el.innerHTML = '<div class="cols"><div class="col-main panel" style="padding:40px">' + esc(e.message) + '</div></div>'; });
      return;
    }
    var sel = kind === 'vod' ? vodCat : seriesCat;
    if (sel === null) { sel = list[0].id; if (kind === 'vod') vodCat = sel; else seriesCat = sel; }
    var html = '<div class="cols"><div class="col-cats panel"><div class="list">';
    list.forEach(function (c) {
      html += '<div class="it f" data-key="' + kind + 'cat-' + esc(c.id) + '" data-act="catalogCat" data-arg="' + kind + '|' + esc(c.id) + '"><span class="tx">' + esc(c.name) + '</span>' + (c.id === sel ? '<span class="gold">●</span>' : '') + '</div>';
    });
    html += '</div></div><div class="col-main"><div class="grid" id="' + kind + '-grid"></div><div class="detail" id="' + kind + '-detail"></div></div></div>';
    el.innerHTML = html;
    var cache = kind === 'vod' ? data.vodCats : data.seriesCats;
    if (cache[sel]) fillGrid(kind, cache[sel]);
    else {
      $(kind + '-grid').innerHTML = '<div class="muted" style="padding:30px">' + esc(t('Katalog indiriliyor…')) + '</div>';
      api(kind === 'vod' ? 'get_vod_streams' : 'get_series', sel ? 'category_id=' + encodeURIComponent(sel) : '').then(function (items) {
        cache[sel] = (items || []).map(function (s) {
          return kind === 'vod'
            ? { id: 'v' + s.stream_id, sid: s.stream_id, name: s.name, cover: s.stream_icon, rating: s.rating, ext: s.container_extension }
            : { id: 's' + s.series_id, sid: s.series_id, name: s.name, cover: s.cover, rating: s.rating, plot: s.plot };
        });
        if (current === kind) { fillGrid(kind, cache[sel]); }
      }, function (e) { $(kind + '-grid').innerHTML = '<div class="muted" style="padding:30px">' + esc(e.message) + '</div>'; });
    }
  }
  function fillGrid(kind, items) {
    var grid = $(kind + '-grid');
    if (!grid) return;
    if (!items.length) { grid.innerHTML = '<div class="muted" style="padding:30px">' + esc(t('Bu kaynakta film/dizi bulunamadı.')) + '</div>'; return; }
    var html = '';
    items.slice(0, 400).forEach(function (it) {
      html += '<div class="poster f" data-key="' + esc(it.id) + '" data-act="openItem" data-arg="' + kind + '|' + esc(it.id) + '">' +
        '<div class="img" style="' + (it.cover ? "background-image:url('" + esc(it.cover).replace(/'/g, '%27') + "')" : '') + '">' + (it.cover ? '' : icon(kind)) + '</div>' +
        '<div class="nm">' + esc(it.name) + '</div><div class="rt">' + (Number(it.rating) > 0 ? '★ ' + Number(it.rating).toFixed(1) : '&nbsp;') + '</div></div>';
    });
    grid.innerHTML = html;
  }
  function findItem(kind, id) {
    var cache = kind === 'vod' ? data.vodCats : data.seriesCats;
    for (var k in cache) {
      if (!cache.hasOwnProperty(k)) continue;
      for (var i = 0; i < cache[k].length; i++) if (cache[k][i].id === id) return cache[k][i];
    }
    for (var j = 0; j < searchExtra.length; j++) if (searchExtra[j].id === id) return searchExtra[j];
    return null;
  }
  var openSeries = null, detailFrom = null;
  function openItem(kind, id) {
    var item = findItem(kind, id);
    if (!item) return;
    // Aramadan açılan ayrıntı arama ekranının üstünde durur; Geri aynı sonuca döner.
    var d = $((current === 'search' ? 'search' : kind) + '-detail');
    if (!d) return;
    var others = document.querySelectorAll('.detail');
    for (var i = 0; i < others.length; i++) { others[i].className = 'detail'; others[i].innerHTML = ''; }
    detailFrom = lastFocus[current];
    var head = '<div class="cover" style="' + (item.cover ? "background-image:url('" + esc(item.cover).replace(/'/g, '%27') + "')" : '') + '"></div><div class="info"><div class="title">' + esc(item.name) + '</div>';
    if (kind === 'vod') {
      d.innerHTML = head + '<div class="plot" id="vod-plot">' + esc(t('Konu yükleniyor…')) + '</div>' +
        '<div class="btn f" data-key="vplay" data-act="playVod" data-arg="' + esc(item.id) + '">▶ ' + esc(t('İzle')) + '</div>' +
        '<div class="btn alt f" data-key="vfav" data-act="favItem" data-arg="' + esc(item.id) + '">★ ' + esc(favorites[item.id] ? t('Favorilerden Çıkar') : t('Favorilere Ekle')) + '</div></div>';
      d.className = 'detail on';
      api('get_vod_info', 'vod_id=' + item.sid).then(function (r) {
        var info = (r && r.info) || {};
        var el = $('vod-plot');
        if (el) el.textContent = info.plot || info.description || t('Film konusu bulunamadı.');
        if (info.duration) item.duration = info.duration;
      }, function () { var el = $('vod-plot'); if (el) el.textContent = t('Film konusu bulunamadı.'); });
    } else {
      d.innerHTML = head + '<div class="plot">' + esc(item.plot || t('Konu yükleniyor…')) + '</div><div id="seasons"></div><div class="episodes list" id="episodes"></div></div>';
      d.className = 'detail on';
      api('get_series_info', 'series_id=' + item.sid).then(function (r) {
        var eps = (r && r.episodes) || {};
        openSeries = { item: item, seasons: Object.keys(eps).sort(function (a, b) { return a - b; }), episodes: eps, season: null };
        if (!item.plot && r && r.info && r.info.plot) d.querySelector('.plot').textContent = r.info.plot;
        renderSeason(openSeries.seasons[0]);
      }, function (e) { toast(e.message); });
    }
    setTimeout(function () { var l = focusables(); setFocus(l[0]); }, 0);
  }
  function renderSeason(season) {
    if (!openSeries) return;
    openSeries.season = season;
    var html = '';
    openSeries.seasons.forEach(function (s) {
      html += '<span class="chip f' + (s === season ? ' on' : '') + '" data-key="season-' + s + '" data-act="season" data-arg="' + s + '">' + esc(t('%1$s. Sezon', s)) + '</span>';
    });
    $('seasons').innerHTML = html;
    var eh = '';
    (openSeries.episodes[season] || []).forEach(function (e) {
      eh += '<div class="it f" data-key="ep-' + e.id + '" data-act="playEpisode" data-arg="' + esc(season) + '|' + esc(e.id) + '"><span class="n">' + esc(e.episode_num) + '</span><span class="tx">' + esc(e.title || t('%1$s. Bölüm', e.episode_num)) + '</span></div>';
    });
    $('episodes').innerHTML = eh || '<div class="it muted">' + esc(t('Bu kaynakta film/dizi bulunamadı.')) + '</div>';
    var detail = document.querySelector('.detail.on');
    if (detail && (!focused || !detail.contains(focused))) {
      var first = detail.querySelector('#episodes .f') || detail.querySelector('.f');
      if (first) setFocus(first);
    }
  }

  // Arama
  var searchQuery = '';
  var searchExtra = [];
  RENDER.search = function () {
    var html = '<div style="padding:40px 64px"><div class="title">' + esc(t('Genel Arama')) + '</div>' +
      '<input class="field f" id="in-search" data-key="in-search" placeholder="' + esc(t('Kanal, film, dizi veya radyo ara…')) + '" value="' + esc(searchQuery) + '">' +
      '<div class="btn f" data-key="do-search" data-act="search">' + esc(t('Ara')) + '</div><div class="list" id="search-results" style="height:620px"></div></div><div class="detail" id="search-detail"></div>';
    $('screen-search').innerHTML = html;
    if (searchQuery) runSearch(searchQuery);
  };
  function norm(s) { return String(s || '').toLocaleLowerCase('tr'); }
  function runSearch(q) {
    searchQuery = q;
    var box = $('search-results');
    if (norm(q).length < 2) { box.innerHTML = '<div class="it muted">' + esc(t('En az 2 harf yazın: kanallar, radyolar, filmler ve diziler birlikte aranır.')) + '</div>'; return; }
    var nq = norm(q);
    var ch = data.live.concat(data.radio).filter(function (c) { return norm(c.name).indexOf(nq) >= 0; }).slice(0, 60);
    var html = '';
    ch.forEach(function (c) {
      html += '<div class="it f" data-key="sr-' + esc(c.id) + '" data-act="playLive" data-arg="' + esc(c.id) + '"><span class="tx">' + icon(c.radio ? 'radio' : 'live') + esc(c.name) + '</span></div>';
    });
    box.innerHTML = html || '<div class="it muted">' + esc(t('Katalog indiriliyor…')) + '</div>';
    if (account.type !== 'xtream') { if (!html) box.innerHTML = '<div class="it muted">' + esc(t('"%1$s" için eşleşme yok. Farklı bir yazım deneyin.', q)) + '</div>'; return; }
    Promise.all([api('get_vod_streams').then(null, function () { return []; }), api('get_series').then(null, function () { return []; })]).then(function (r) {
      if (searchQuery !== q || current !== 'search') return;
      var movies = (r[0] || []).filter(function (s) { return norm(s.name).indexOf(nq) >= 0; }).slice(0, 60)
        .map(function (s) { return { id: 'v' + s.stream_id, sid: s.stream_id, name: s.name, cover: s.stream_icon, rating: s.rating, ext: s.container_extension, kind: 'vod' }; });
      var series = (r[1] || []).filter(function (s) { return norm(s.name).indexOf(nq) >= 0; }).slice(0, 60)
        .map(function (s) { return { id: 's' + s.series_id, sid: s.series_id, name: s.name, cover: s.cover, rating: s.rating, plot: s.plot, kind: 'series' }; });
      searchExtra = movies.concat(series);
      var extra = '';
      searchExtra.forEach(function (it) {
        extra += '<div class="it f" data-key="sr-' + esc(it.id) + '" data-act="openItem" data-arg="' + it.kind + '|' + esc(it.id) + '"><span class="tx">' + icon(it.kind) + esc(it.name) + '</span></div>';
      });
      var all = html + extra;
      box.innerHTML = all || '<div class="it muted">' + esc(t('"%1$s" için eşleşme yok. Farklı bir yazım deneyin.', q)) + '</div>';
    });
  }

  // Ayarlar
  RENDER.settings = function () {
    var html = '<div style="padding:40px 64px;height:100%;overflow:hidden"><div class="title">' + esc(t('Ayarlar')) + '</div>' +
      '<div class="row-title" style="padding-left:0">' + esc(t('Dil')) + (lang === 'en' ? '' : ' · Language') + '</div><div>';
    LANGS.forEach(function (l) {
      html += '<span class="chip f' + (l[0] === lang ? ' on' : '') + '" data-key="lang-' + l[0] + '" data-act="lang" data-arg="' + l[0] + '">' + esc(l[1]) + '</span>';
    });
    html += '</div><div class="row-title" style="padding-left:0">' + esc(t('Canlı yayın biçimi')) + '</div><div>' +
      '<span class="chip f' + (settings.liveFormat === 'm3u8' ? ' on' : '') + '" data-key="fmt-hls" data-act="fmt" data-arg="m3u8">HLS (m3u8)</span>' +
      '<span class="chip f' + (settings.liveFormat === 'ts' ? ' on' : '') + '" data-key="fmt-ts" data-act="fmt" data-arg="ts">MPEG-TS (ts)</span></div>' +
      '<div class="row-title" style="padding-left:0">' + esc(t('Kaynaklar')) + '</div><div class="muted">' + esc(accountLabel()) + '</div><br>' +
      '<div class="btn f" data-key="resync" data-act="resync">' + esc(t('Tümünü Yenile')) + '</div>' +
      '<div class="btn alt f" data-key="logout" data-act="logout">' + esc(t('Kaynağı Değiştir')) + '</div>' +
      (odeme ? '<div class="btn alt f" data-key="abonelik" data-act="tab" data-arg="odeme">' + esc(t('Abonelik')) + '</div>' : '') +
      '<div class="muted" style="margin-top:24px;font-size:22px">' + esc(t(DISCLAIMER)) + '</div>' +
      '<div class="muted" style="margin-top:14px;font-size:22px">Alvoo Player ' + VERSION + ' · ' + esc(PLATFORM) + '</div></div>';
    $('screen-settings').innerHTML = html;
  };

  // ------------------------------------------------------------------ Oynatıcı
  /** Video oynarken ekran koruyucu kapalı, duraklatınca ve çıkınca açıktır. */
  function screenSaver(on) {
    try {
      var S = webapis.appcommon.AppCommonScreenSaverState;
      webapis.appcommon.setScreenSaver(on ? S.SCREEN_SAVER_ON : S.SCREEN_SAVER_OFF, function () {}, function () {});
    } catch (e) { /* tarayıcı */ }
    // VIDAA: bilinen bir ekran koruyucu arayüzü yok; tarayıcı destekliyorsa ekran açık tutulur.
    wakeOn = !on;
    if (!navigator.wakeLock) return;
    if (on) { if (wakeLock) { wakeLock.release(); wakeLock = null; } return; }
    if (!wakeLock) navigator.wakeLock.request('screen').then(function (w) { if (wakeOn && !wakeLock) { wakeLock = w; w.onrelease = function () { if (wakeLock === w) wakeLock = null; }; } else w.release(); }, function () { /* izin yok */ });
  }
  var wakeLock = null, wakeOn = false;
  var Player = (function () {
    var video = $('video');
    var mode = null;
    var avState = { pos: 0, dur: 0 };
    var token = 0;            // eski yayından geç gelen geri çağrılar yok sayılır
    var watchdog = null, retryTimer = null;
    var job = null;           // {url, alt, live, startAt, tries, playedAt, engines, engine}
    var lib = null;           // VIDAA: etkin hls.js / mpegts.js nesnesi
    var FAIL = 'Yayın açılamadı. Canlı yayın biçimini Ayarlar\'dan değiştirmeyi deneyin.';
    var UNSUPPORTED = 'Yayın açılamadı. Kanal bu cihazda desteklenmeyen bir biçimde olabilir.';
    var textOn = -1, audioOn = -1;
    function hasAv() { return PLATFORM === 'tizen' && window.webapis && webapis.avplay; }
    function msg(text) { if (text) say(text); var el = $('player-msg'); el.textContent = text || ''; el.style.display = text ? 'block' : 'none'; }
    function guard(ms) { clearTimeout(watchdog); if (ms) { var my = token; watchdog = setTimeout(function () { if (my === token) fail(); }, ms); } }

    function release() {
      token++;
      clearTimeout(watchdog);
      clearTimeout(retryTimer);
      if (mode === 'avplay') {
        try { webapis.avplay.stop(); } catch (e) { /* */ }
        try { webapis.avplay.close(); } catch (e2) { /* */ }
      }
      video.onplaying = video.onwaiting = video.onerror = video.onended = null;
      if (lib) { try { lib.destroy(); } catch (e4) { /* */ } lib = null; }
      if (mode === 'video') { try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e3) { /* */ } }
      video.className = '';
      if ($('av-player')) $('av-player').className = '';
      textOn = audioOn = -1;
      subtitle('');
      mode = null;
    }
    function stop() { release(); job = null; msg(''); screenSaver(true); }

    function play(url, isLive, startAt, alt) {
      job = { url: url, alt: alt || '', live: isLive, startAt: startAt || 0, tries: 0, playedAt: 0, engines: engines(url, isLive), engine: 0 };
      avState = { pos: startAt || 0, dur: 0 };
      open(t('Bağlanıyor…'));
    }
    /** VIDAA: bir adres için sırayla denenecek oynatıcılar. TV'nin kendi oynatıcısı önce gelir: CORS izni gerektirmez. */
    function engines(url, isLive) {
      var hls = /\.m3u8(\?|$)/i.test(url), ts = /\.ts(\?|$)/i.test(url), out = [];
      var unknown = isLive && !hls && !ts;
      if (!hls || video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL')) out.push('native');
      if ((hls || unknown) && window.Hls && Hls.isSupported()) out.push('hls');
      if ((ts || unknown) && window.mpegts && mpegts.getFeatureList().mseLivePlayback) out.push('ts');
      return out.length ? out : ['native'];
    }
    function started() { if (!job.playedAt) { job.playedAt = Date.now(); if (mode === 'video') selectText(-1); } guard(0); msg(''); screenSaver(false); }
    /** Hata, zaman aşımı ve canlı yayının kesilmesi: sınırlı sayıda yeniden dener, sonra açık mesaj gösterir. */
    function fail(err) {
      if (!job) return;
      var unsupported = /NOT_SUPPORTED|UNSUPPORTED/i.test(String((err && err.name) || err || ''));
      if (!job.playedAt && job.engine < job.engines.length - 1) { job.engine++; open(t('Yeniden bağlanılıyor…')); return; }
      // Xtream canlı yayını: ilk açılışta biçim tutmazsa öteki biçim (HLS / TS) denenir.
      if (!job.playedAt && job.alt) { job.url = job.alt; job.alt = ''; job.engines = engines(job.url, job.live); job.engine = 0; open(t('Yeniden bağlanılıyor…')); return; }
      var pos = position().pos;
      if (job.playedAt && Date.now() - job.playedAt > 30000) job.tries = 0;
      var limit = job.playedAt ? 3 : 1;
      release();
      if (unsupported || job.tries >= limit) { job.tries = job.tries || 1; msg(t(unsupported || !job.live || account.type === 'm3u' ? UNSUPPORTED : FAIL)); screenSaver(true); return; }   // biçim ayarı yalnız Xtream canlı yayınında işe yarar
      job.tries++;
      if (!job.playedAt) job.engine = 0;
      if (!job.live && pos > 0) job.startAt = pos;
      msg(t('Yeniden bağlanılıyor…'));
      retryTimer = setTimeout(function () { if (job) open(t('Yeniden bağlanılıyor…')); }, 2000);
    }
    function ended() { if (job && job.live) fail(); else setTimeout(back, 0); }

    function open(text) {
      release();
      var my = token, live = job.live;
      function mine(f) { return function (x) { if (my === token && job) f(x); }; }
      msg(text);
      guard(!job.playedAt && (job.engine < job.engines.length - 1 || job.alt) ? 12000 : 25000);   // sırada başka oynatıcı varsa kısa bekle
      if (hasAv()) {
        mode = 'avplay';
        $('av-player').className = 'on';
        try {
          webapis.avplay.open(job.url);
          webapis.avplay.setListener({
            onbufferingstart: mine(function () { msg(t('Arabelleğe alınıyor…')); guard(25000); }),
            onbufferingcomplete: mine(function () { msg(''); guard(0); }),
            oncurrentplaytime: mine(function (ms) { avState.pos = ms / 1000; }),
            onsubtitlechange: function (ms, text) { if (my === token && textOn >= 0) subtitle(text, Number(ms)); },
            onstreamcompleted: mine(ended),
            onerror: mine(fail)
          });
          webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
          try { webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) { /* */ }
          webapis.avplay.prepareAsync(mine(function () {
            try { avState.dur = live ? 0 : webapis.avplay.getDuration() / 1000; } catch (e) { avState.dur = 0; }
            try {
              webapis.avplay.play();
              if (!live && job.startAt > 0) webapis.avplay.seekTo(Math.floor(job.startAt * 1000), function () {}, function () {});
              started();
              setTimeout(mine(setupTracks), 800);
            } catch (e2) { fail(); }
          }), mine(fail));
        } catch (e) { fail(e); }
        return;
      }
      mode = 'video';
      video.className = 'on';
      video.onplaying = mine(started);
      video.onwaiting = mine(function () { msg(t('Arabelleğe alınıyor…')); guard(25000); });
      video.onerror = mine(function () { fail(video.error && video.error.code === 4 ? 'NOT_SUPPORTED' : ''); });
      video.onended = mine(ended);
      var engine = job.engines[job.engine];
      if (engine === 'hls') {
        lib = new Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 30, backBufferLength: 30, startPosition: !live && job.startAt > 0 ? job.startAt : -1 });
        var recovered = false;
        lib.on(Hls.Events.ERROR, function (ev, d) {
          if (my !== token || !job || !d || !d.fatal) return;
          if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) { recovered = true; lib.recoverMediaError(); return; }
          fail(d.details === 'manifestIncompatibleCodecsError' ? 'NOT_SUPPORTED' : '');
        });
        lib.loadSource(job.url);
        lib.attachMedia(video);
      } else if (engine === 'ts') {
        lib = mpegts.createPlayer({ type: 'mpegts', isLive: live, url: job.url }, { enableStashBuffer: true, autoCleanupSourceBuffer: true });
        lib.on(mpegts.Events.ERROR, mine(function () { fail(); }));
        lib.attachMediaElement(video);
        lib.load();
      } else video.src = job.url;
      if (!live && job.startAt > 0 && engine === 'native') { try { video.currentTime = job.startAt; } catch (e) { /* */ } }
      var p = video.play();
      if (p && p.catch) p.catch(function () { /* onerror ya da Tamam tuşu */ });
    }

    // --- Ses ve altyazı izleri (AVPlay)
    function meta(tr) { try { return JSON.parse(tr.extra_info) || {}; } catch (e) { return {}; } }
    function isDts(m) { return /dts|dca/i.test(String(m.fourCC || '')); }
    function tracks() {
      var out = { audio: [], text: [], video: false, curAudio: -1, curText: textOn };
      if (mode === 'video' && job && job.playedAt) return webTracks(out);
      if (mode !== 'avplay' || !job || !job.playedAt) return out;
      try {
        webapis.avplay.getTotalTrackInfo().forEach(function (tr) {
          var m = meta(tr), kind = tr.type === 'AUDIO' ? 'audio' : tr.type === 'TEXT' ? 'text' : null;
          if (tr.type === 'VIDEO') out.video = true;
          if (!kind) return;
          var lng = String(m.language || m.track_lang || '').replace(/[^\w-]/g, '');
          if (/^(und|notset|null)$/i.test(lng)) lng = '';
          out[kind].push({ index: tr.index, dts: isDts(m), label: (lng ? lng.toUpperCase() : '#' + (out[kind].length + 1)) + (kind === 'audio' && m.fourCC ? ' · ' + m.fourCC : '') });
        });
        out.curAudio = audioOn >= 0 ? audioOn : currentTrack('AUDIO');
      } catch (e) { /* iz bilgisi henüz hazır değil */ }
      return out;
    }
    /** VIDAA: hls.js izleri ya da TV oynatıcısının audioTracks / textTracks listesi (TV desteklemiyorsa boş kalır). */
    function webTracks(out) {
      var hls = lib && lib.audioTracks && lib.subtitleTracks, i;
      var a = (hls ? lib.audioTracks : video.audioTracks) || [], s = (hls ? lib.subtitleTracks : video.textTracks) || [];
      function label(x, n) { return x.name || x.label || (x.lang || x.language || '').toUpperCase() || '#' + (n + 1); }
      for (i = 0; i < a.length; i++) {
        out.audio.push({ index: i, dts: false, label: label(a[i], i) });
        if (hls ? lib.audioTrack === i : a[i].enabled) out.curAudio = i;
      }
      for (i = 0; i < s.length; i++) if (hls || /^(subtitles|captions)$/.test(s[i].kind)) out.text.push({ index: i, label: label(s[i], i) });
      return out;
    }
    function currentTrack(type) {
      var n = -1;
      try { webapis.avplay.getCurrentStreamInfo().forEach(function (tr) { if (tr.type === type) n = tr.index; }); } catch (e) { /* */ }
      return n;
    }
    /** Zaten etkin olan izi yeniden seçmek Samsung'da hata verir (InvalidValuesError); bu bir hata sayılmaz. */
    function selectTrack(type, i) {
      try { webapis.avplay.setSelectTrack(type, i); return true; } catch (e) { return currentTrack(type) === i; }
    }
    function selectAudio(i) {
      if (mode === 'video') {
        if (lib && lib.audioTracks) lib.audioTrack = i;
        else if (video.audioTracks) for (var k = 0; k < video.audioTracks.length; k++) video.audioTracks[k].enabled = k === i;
        return;
      }
      if (selectTrack('AUDIO', i)) audioOn = i; else toast(t('Desteklenmiyor'));
    }
    function selectText(i) {
      textOn = i;
      subtitle('');
      if (mode === 'video') {
        if (lib && lib.subtitleTracks) lib.subtitleTrack = i;
        else for (var k = 0; k < (video.textTracks || []).length; k++) video.textTracks[k].mode = k === i ? 'showing' : 'disabled';
        return;
      }
      if (i < 0) { try { webapis.avplay.setSilentSubtitle(true); } catch (e) { /* */ } return; }
      try { webapis.avplay.setSilentSubtitle(false); } catch (e2) { /* */ }
      if (!selectTrack('TEXT', i)) { textOn = -1; toast(t('Desteklenmiyor')); }
    }
    /** 2020 ve sonrası Samsung TV'ler DTS çözmez: varsa başka ses izi seçilir. TV'de altyazı açıksa ilk iz açılır. */
    function setupTracks() {
      var tr = tracks(), cur = null, other = null;
      tr.audio.forEach(function (a) { if (a.index === tr.curAudio) cur = a; if (!a.dts && !other) other = a; });
      if (cur && cur.dts) { if (other) selectAudio(other.index); else toast(t('Ses izi') + ': DTS – ' + t('Desteklenmiyor')); }
      if (!tr.audio.length && !job.live) setTimeout(noAudio(token), 2500);
      if (tr.text.length && tvMenu('CAPTION_ONOFF_KEY') === 1) selectText(tr.text[0].index);
      else if (tr.text.length) selectText(-1);
    }
    /** 2021 TV, çözemediği ses izini (DTS) hiç bildirmeden filmi sessiz oynatıyor: kullanıcıya söylenir. */
    function noAudio(my) {
      return function () {
        if (my !== token || !job) return;
        var tr = tracks();
        if (tr.video && !tr.audio.length) toast(t('Ses izi') + ': ' + t('Desteklenmiyor'));
      };
    }
    var subTimer = null;
    function subtitle(text, ms) {
      var el = $('subs');
      clearTimeout(subTimer);
      text = String(text || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
      el.innerHTML = text ? '<span>' + esc(text).replace(/\n/g, '<br>') + '</span>' : '';
      if (!text) return;
      captionStyle(el.firstChild);
      if (ms > 0) subTimer = setTimeout(function () { el.innerHTML = ''; }, ms);
    }
    /** Altyazı görünümü TV'nin erişilebilirlik ayarlarından gelir. */
    function captionStyle(el) {
      var C = [null, '255,255,255', '0,0,0', '255,0,0', '0,255,0', '0,0,255', '255,255,0', '255,0,255', '0,255,255'];
      var O = { 0: 1, 1: 1, 2: .5, 3: 0, 5: .25, 6: .75 };
      function rgba(c, o, dc, dop) { var op = O[tvMenu(o)]; return 'rgba(' + (C[tvMenu(c)] || dc) + ',' + (op === undefined ? dop : op) + ')'; }
      el.style.color = rgba('CAPTION_FG_COLOR_KEY', 'CAPTION_FG_OPACITY_KEY', '255,255,255', 1);
      el.style.backgroundColor = rgba('CAPTION_BG_COLOR_KEY', 'CAPTION_BG_OPACITY_KEY', '0,0,0', .75);
      el.style.fontSize = ({ 1: 34, 3: 64, 4: 92, 5: 24 }[tvMenu('CAPTION_FONT_SIZE_KEY')] || 46) + 'px';
      var ec = 'rgb(' + (C[tvMenu('CAPTION_EDGE_COLOR_KEY')] || '0,0,0') + ')';
      el.style.textShadow = { 1: '-2px -2px 0 ' + ec, 2: '2px 2px 0 ' + ec, 3: '-2px 0 ' + ec + ',2px 0 ' + ec + ',0 -2px ' + ec + ',0 2px ' + ec, 4: '4px 4px 5px ' + ec }[tvMenu('CAPTION_EDGE_TYPE_KEY')] || 'none';
    }

    function isPaused() {
      if (mode === 'avplay') { try { return webapis.avplay.getState() === 'PAUSED'; } catch (e) { return false; } }
      return video.paused;
    }
    function pause() {
      if (!job || !job.playedAt || !mode) return;
      try { if (mode === 'avplay') webapis.avplay.pause(); else video.pause(); guard(0); screenSaver(true); } catch (e) { /* */ }
    }
    function resume() {
      if (!job) return;
      if (!mode) { if (job.tries) { job.tries = 0; open(t('Bağlanıyor…')); } return; }   // hata mesajından sonra yeniden dene
      if (!isPaused()) return;
      try { if (mode === 'avplay') webapis.avplay.play(); else video.play(); screenSaver(false); } catch (e) { /* */ }
    }
    function toggle() { if (mode && !isPaused()) pause(); else resume(); }
    function seek(delta) {
      if (!job || !mode || job.live) return;
      var p = position();
      if (!p.dur) return;
      if (delta > 0 && p.pos + delta > p.dur - 1) return;   // sona yakın: AVPlay önceki ana kareye, yani geriye atlıyor
      if (mode === 'avplay') avSeek(p.pos, delta, 3, Math.abs(delta) / 2);
      else video.currentTime = Math.max(0, p.pos + delta);
    }
    /** AVPlay yalnızca ana karelere atlar: 2020 TV öncekine, 2021 TV sonrakine. Ana kareleri seyrek
     *  dosyada istenen yöne en az need saniye gidilemediyse adım iki katına çıkarılıp yeniden denenir. */
    var seekNo = 0;
    function avSeek(from, delta, tries, need) {
      var my = token, no = ++seekNo, to = Math.max(0, from + delta);
      if (delta > 0 && to > avState.dur - 1) return;
      function check() {
        if (my !== token || no !== seekNo || !job) return;
        var now;
        try { now = webapis.avplay.getCurrentTime() / 1000; } catch (e) { return; }
        if (tries && to > 0 && (delta > 0 ? now < from + need : now > from - need)) avSeek(from, delta * 2, tries - 1, need);
      }
      try { webapis.avplay.seekTo(Math.floor(to * 1000), function () { setTimeout(check, 150); }, function () {}); avState.pos = to; } catch (e) { /* */ }
    }
    function position() {
      if (mode !== 'video') return { pos: avState.pos, dur: avState.dur };
      return { pos: video.currentTime || 0, dur: isFinite(video.duration) ? video.duration : 0 };
    }
    return { play: play, stop: stop, toggle: toggle, pause: pause, resume: resume, seek: seek, position: position, tracks: tracks, selectAudio: selectAudio, selectText: selectText };
  })();

  var playing = null;   // {kind:'live'|'vod'|'episode', list, index, item}
  var osdTimer = null;
  function showOsd() {
    $('osd').className = 'on';
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () { $('osd').className = ''; }, 5000);
    updateOsd();
  }
  function updateOsd() {
    if (!playing) return;
    var it = playing.item;
    $('osd-title').textContent = (playing.kind === 'live' ? it.num + '  ' : '') + it.name;
    $('osd-sub').textContent = playing.kind === 'live' ? (it.catName || '') : (playing.sub || '');
    $('osd-epg').textContent = playing.kind === 'live' ? (epgCache[it.id] || '') : '';
    var live = playing.kind === 'live';
    $('osd-progress').style.display = live ? 'none' : 'block';
    var p = Player.position();
    $('osd-bar').style.width = (!live && p.dur ? Math.min(100, p.pos / p.dur * 100) : 0) + '%';
    $('osd-time').textContent = live ? '' : fmtTime(p.pos) + ' / ' + fmtTime(p.dur);
    $('osd-hint').textContent = live
      ? t('▲▼ kanal değiştir · OK bilgi · ★ (kırmızı) favori · Geri çık') + ' · ◀▶ ' + t('Ses ve altyazı')
      : t('◀▶ 10 sn ileri/geri · OK duraklat · Geri çık') + ' · ▲▼ ' + t('Ses ve altyazı');
  }
  setInterval(function () { if (current === 'player' && $('osd').className === 'on') updateOsd(); }, 1000);

  function startPlayback(kind, item, list, sub) {
    if (!izinli()) { show('odeme'); return; }
    playing = { kind: kind, item: item, list: list || [item], index: Math.max(0, (list || [item]).indexOf(item)), sub: sub || '' };
    setPlaying(true);
    if (current !== 'player') history.push(current);
    current = 'player';
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].className = screens[i].className.replace(/\s?active\b/g, '');
    $('screen-player').className += ' active';
    Player.play(currentUrl(), kind === 'live', 0, altUrl());
    if (kind === 'live') { pushRecent(item.id, 'live'); loadEpg(item, function () { updateOsd(); }); }
    showOsd();
    say(item.name, true);
  }
  function altUrl() { return playing.kind === 'live' ? liveUrl(playing.item, true) : ''; }
  /** Ses, altyazı ve favori menüsü: renkli tuşu olmayan kumandalarda da çalışır. */
  function trackMenu() {
    var tr = Player.tracks(), list = [];
    function mark(on) { return on ? '✓ ' : ''; }
    tr.audio.forEach(function (a) { list.push([mark(a.index === tr.curAudio) + t('Ses izi') + ': ' + a.label, function () { closeDialog(); Player.selectAudio(a.index); }]); });
    if (tr.text.length) list.push([mark(tr.curText < 0) + t('Altyazı') + ': ' + t('Kapalı'), function () { closeDialog(); Player.selectText(-1); }]);
    tr.text.forEach(function (a) { list.push([mark(a.index === tr.curText) + t('Altyazı') + ': ' + a.label, function () { closeDialog(); Player.selectText(a.index); }]); });
    if (playing.kind === 'live') list.push([t(favorites[playing.item.id] ? 'Favorilerden Çıkar' : 'Favorilere Ekle'), function () { closeDialog(); toggleFav(playing.item.id); }]);
    list.push([t('Vazgeç'), closeDialog]);
    openDialog('tracks', t('Ses ve altyazı'), tr.text.length ? '' : t('Bu yayında altyazı yok.'), list, closeDialog);
  }
  function currentUrl() {
    var it = playing.item;
    return playing.kind === 'live' ? liveUrl(it) : playing.kind === 'vod' ? vodUrl(it) : episodeUrl(it);
  }
  /** Arka plandan ya da ağ kesintisinden dönüş: canlı yayın yeniden açılır, film kaldığı yerden sürer. */
  function resumePlayback(pos) {
    if (current === 'player' && playing) { Player.play(currentUrl(), playing.kind === 'live', playing.kind === 'live' ? 0 : pos, altUrl()); showOsd(); }
  }
  var zapTimer = null;
  function zap(step) {
    if (!playing || playing.kind !== 'live' || playing.list.length < 2) return;
    var n = playing.list.length;
    playing.index = (playing.index + step + n) % n;
    playing.item = playing.list[playing.index];
    showOsd();
    say(playing.item.name);
    // Hızlı kanal geçişinde yalnız son seçilen kanal açılır.
    clearTimeout(zapTimer);
    zapTimer = setTimeout(function () {
      if (current !== 'player' || !playing || playing.kind !== 'live') return;
      Player.play(liveUrl(playing.item), true, 0, altUrl());
      pushRecent(playing.item.id, 'live');
      loadEpg(playing.item, function () { updateOsd(); });
    }, 300);
  }

  // ------------------------------------------------------------------ Eylemler
  var handlers = {
    eye: function () { var el = $('in-pass'); el.type = el.type === 'password' ? 'text' : 'password'; focused.className = 'chip f focus' + (el.type === 'text' ? ' on' : ''); },
    dialog: function (arg) { var f = dialogActs[Number(arg)]; if (f) f(); },
    tab: function (arg) {
      if (arg === 'radio') { liveMode = 'radio'; liveCat = '__all'; show('live'); return; }
      if (arg === 'live') { liveMode = 'live'; }
      show(arg);
    },
    loginMode: function (arg) { loginMode = arg; RENDER.login(); restoreFocus(); },
    connect: connect,
    liveCat: function (arg) { liveCat = arg; RENDER.live(); restoreFocus(); },
    playLive: function (arg) {
      var ch = findChannel(arg);
      if (!ch) return;
      var list = current === 'live' ? liveFiltered() : (ch.radio ? data.radio : data.live);
      if (isFile(ch)) { pushRecent(ch.id, 'live'); startPlayback('vod', ch); return; }
      startPlayback('live', ch, list.filter(function (c) { return !isFile(c); }));
    },
    catalogCat: function (arg) {
      var p = arg.split('|');
      if (p[0] === 'vod') vodCat = p[1]; else seriesCat = p[1];
      RENDER[p[0]]();
      restoreFocus();
    },
    openItem: function (arg) { var p = arg.split('|'); openItem(p[0], p[1]); },
    playVod: function (arg) { var it = findItem('vod', arg); if (it) startPlayback('vod', it); },
    favItem: function (arg) { toggleFav(arg, findItem('vod', arg)); focused.textContent = '★ ' + t(favorites[arg] ? 'Favorilerden Çıkar' : 'Favorilere Ekle'); },
    playFav: function (arg) { startPlayback('vod', favorites[arg]); },
    season: function (arg) { renderSeason(arg); restoreFocus(); },
    playEpisode: function (arg) {
      var p = arg.split('|');
      var eps = (openSeries.episodes[p[0]] || []).map(function (e) {
        return { id: e.id, name: e.title || t('%1$s. Bölüm', e.episode_num), ext: e.container_extension, num: e.episode_num };
      });
      var ep = null;
      for (var i = 0; i < eps.length; i++) if (String(eps[i].id) === p[1]) ep = eps[i];
      if (ep) startPlayback('episode', ep, eps, openSeries.item.name + ' · ' + t('%1$s. Sezon', p[0]));
    },
    search: function () { var el = $('in-search'); runSearch(el ? el.value : ''); },
    lang: function (arg) { lang = arg; store.set('lang', lang); applyDirection(); RENDER.settings(); renderTabs(); restoreFocus(); },
    fmt: function (arg) { settings.liveFormat = arg; store.set('settings', settings); RENDER.settings(); restoreFocus(); },
    resync: function () { loadLibrary().then(function () { show('home', true); }, function (e) { if (!e.cancelled) toast(e.message); }); },
    logout: function () { history = []; show('login', true); },
    focus: function (el) {
      if (el.getAttribute('data-onfocus') === 'epg') {
        var id = el.getAttribute('data-arg');
        clearTimeout(handlers._epgTimer);
        handlers._epgTimer = setTimeout(function () { loadEpg(findChannel(id)); }, 350);
      }
    }
  };
  function activate(el) {
    if (!el) return;
    if (el.tagName === 'INPUT') {
      try { el.focus(); } catch (e) { /* */ }
      return;
    }
    var act = el.getAttribute('data-act');
    if (act && handlers[act]) handlers[act](el.getAttribute('data-arg'));
  }

  // ------------------------------------------------------------------ Tuşlar
  document.addEventListener('keydown', function (e) {
    var code = e.keyCode;
    if (dialogBack) {
      e.preventDefault();
      if (isKey(code, 'BACK')) dialogBack();
      else if (isKey(code, 'UP')) dialogMove(-1);
      else if (isKey(code, 'DOWN')) dialogMove(1);
      else if (isKey(code, 'LEFT')) dialogMove(document.documentElement.dir === 'rtl' ? 1 : -1);
      else if (isKey(code, 'RIGHT')) dialogMove(document.documentElement.dir === 'rtl' ? -1 : 1);
      else if (isKey(code, 'ENTER')) activate(focused);
      return;
    }
    if (abortLoad) { e.preventDefault(); if (isKey(code, 'BACK')) cancelLoad(); return; }
    if (current === 'player') {
      if (isKey(code, 'BACK') || isKey(code, 'STOP')) { e.preventDefault(); back(); return; }
      if (isKey(code, 'PLAY')) { Player.resume(); showOsd(); return; }
      if (isKey(code, 'PAUSE')) { Player.pause(); showOsd(); return; }
      if (isKey(code, 'PLAY_PAUSE')) { Player.toggle(); showOsd(); return; }
      if (playing && playing.kind === 'live') {
        if (isKey(code, 'UP') || isKey(code, 'CH_UP')) { zap(1); e.preventDefault(); return; }
        if (isKey(code, 'DOWN') || isKey(code, 'CH_DOWN')) { zap(-1); e.preventDefault(); return; }
        if (isKey(code, 'LEFT') || isKey(code, 'RIGHT')) { e.preventDefault(); trackMenu(); return; }
        if (isKey(code, 'RED')) { toggleFav(playing.item.id); return; }
        if (isKey(code, 'ENTER')) { showOsd(); return; }
      } else {
        if (isKey(code, 'LEFT') || isKey(code, 'REWIND')) { Player.seek(-10); showOsd(); return; }
        if (isKey(code, 'RIGHT') || isKey(code, 'FORWARD')) { Player.seek(10); showOsd(); return; }
        if (isKey(code, 'UP') || isKey(code, 'DOWN')) { e.preventDefault(); trackMenu(); return; }
        if (isKey(code, 'ENTER')) { Player.toggle(); showOsd(); return; }
      }
      showOsd();
      return;
    }
    var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (isKey(code, 'BACK')) {
      if (inInput && code === 8) return;   // metin silme
      e.preventDefault();
      if (inInput) { document.activeElement.blur(); return; }
      back();
      return;
    }
    if (inInput) {
      var input = document.activeElement;
      if (isKey(code, 'ENTER') || isKey(code, 'IME_DONE')) { e.preventDefault(); input.blur(); if (input.id === 'in-search') handlers.search(); move('down'); return; }
      if (isKey(code, 'IME_CANCEL')) { e.preventDefault(); input.blur(); return; }
      if (isKey(code, 'UP')) { e.preventDefault(); move('up'); return; }
      if (isKey(code, 'DOWN')) { e.preventDefault(); move('down'); return; }
      return;   // sol/sağ: imleç
    }
    if (isKey(code, 'LEFT')) { e.preventDefault(); move(document.documentElement.dir === 'rtl' ? 'right' : 'left'); }
    else if (isKey(code, 'RIGHT')) { e.preventDefault(); move(document.documentElement.dir === 'rtl' ? 'left' : 'right'); }
    else if (isKey(code, 'UP')) { e.preventDefault(); move('up'); }
    else if (isKey(code, 'DOWN')) { e.preventDefault(); move('down'); }
    else if (isKey(code, 'ENTER')) { e.preventDefault(); activate(focused); }
    else if (isKey(code, 'RED') && focused && /^(ch|rec|fav|sr)-/.test(focused.getAttribute('data-key') || '')) {
      var id = focused.getAttribute('data-arg').split('|');   // aramada film ve dizi "tür|kimlik" taşır
      if (id[0] === 'series') return;                           // dizi favorisi yoktur
      if (id[0] === 'vod') toggleFav(id[1], findItem('vod', id[1])); else toggleFav(focused.getAttribute('data-arg'));
      if (current === 'live' || current === 'home') { RENDER[current](); restoreFocus(); }
    }
  });
  // Dokunmatik / fare (tarayıcıda deneme ve LG Magic Remote işaretçisi)
  document.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== document.body && (!el.className || String(el.className).indexOf('f') < 0 || !/(^|\s)f(\s|$)/.test(el.className))) el = el.parentNode;
    if (el && el !== document.body) { setFocus(el); activate(el); }
  });
  var pointerActive = false;
  document.addEventListener('mousemove', function () { pointerActive = true; });
  document.addEventListener('keydown', function () { pointerActive = false; }, true);
  document.addEventListener('mouseover', function (e) {
    if (!pointerActive) return;
    var el = e.target;
    while (el && el !== document.body && !/(^|\s)f(\s|$)/.test(el.className || '')) el = el.parentNode;
    if (el && el !== document.body && el !== focused) setFocus(el);
  });
  // ------------------------------------------------------------------ Yaşam döngüsü ve ağ
  var parked = null;   // arka planda ya da ağ kesikken bırakılan yayının konumu
  function park() { if (current === 'player' && playing && parked === null) { parked = Player.position().pos; clearTimeout(zapTimer); Player.stop(); } }
  function unpark() { if (parked !== null && !document.hidden && online()) { var p = parked; parked = null; resumePlayback(p); } }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { park(); return; }
    if (!online()) { netDown(); return; }
    netUp();
    unpark();
  });

  function online() {
    try { if (PLATFORM === 'tizen') return webapis.network.isConnectedToGateway(); } catch (e) { /* */ }
    return navigator.onLine !== false;
  }
  function netDown() {
    if (document.hidden) return;
    park();
    if (dialogKind === 'net') return;
    openDialog('net', t('Bağlantı yok'), t('Sunucuya bağlanılamadı. Adresi ve internet bağlantısını kontrol edin.'),
      [[t('Tekrar Dene'), netRetry], [t('Çık'), exitApp]], function () {
        parked = null;
        closeDialog();
        if (current === 'player') back();
      });
  }
  function netRetry() { if (online()) netUp(); else toast(t('Bağlantı yok')); }
  function netUp() {
    if (dialogKind !== 'net') return;
    closeDialog();
    if (!izinli()) { odeme.kapi(basla); return; }
    if (account && !data.loaded && !abortLoad) { boot(); return; }
    unpark();
  }
  function watchNetwork() {
    try {
      if (PLATFORM === 'tizen') webapis.network.addNetworkStateChangeListener(function () { setTimeout(function () { if (online()) netUp(); else netDown(); }, 500); });
    } catch (e) { /* tarayıcı */ }
    window.addEventListener('offline', netDown);
    window.addEventListener('online', netUp);
    if (!online()) netDown();
  }
  /** Kayıtlı kaynakla açılış; başarısızsa kaynak silinmez, yeniden deneme sunulur. */
  function boot() {
    loadLibrary().then(function () { show('home', true); }, function (e) {
      if (current !== 'login') show('login', true);
      if (e.cancelled) return;
      if (!online()) { netDown(); return; }
      openDialog('boot', accountLabel(), e.message, [[t('Tekrar Dene'), function () { closeDialog(); boot(); }], [t('Kaynağı Değiştir'), closeDialog]], closeDialog);
    });
  }

  // ------------------------------------------------------------------ Saat ve ölçek
  function tick() {
    var d = new Date();
    $('clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  setInterval(tick, 10000);
  // VIDAA: görüntü her pencere oranında ortalanır. TV klavyesi pencereyi kısaltırsa ekran küçültülmez, yazılan kutu görünecek kadar yukarı kaydırılır.
  var fitBase = null;
  function fit() {
    var w = window.innerWidth, h = window.innerHeight, a = document.activeElement;
    var typing = a && a.tagName === 'INPUT';
    if (!typing || !fitBase || fitBase.w !== w || h > fitBase.h) fitBase = { w: w, h: h };
    var s = Math.min(w / 1920, fitBase.h / 1080);
    if (!s) return;
    var x = Math.round((w - 1920 * s) / 2), y = Math.round((fitBase.h - 1080 * s) / 2);
    function put(top) { document.body.style.transform = Math.abs(s - 1) > 0.001 || x || top ? 'translate(' + x + 'px,' + top + 'px) scale(' + s + ')' : ''; }
    put(y);
    if (typing && h < fitBase.h) put(y - Math.max(0, Math.round(a.getBoundingClientRect().bottom + 40 * s - h)));
  }
  window.addEventListener('resize', fit);

  // ------------------------------------------------------------------ Başlat
  function basla() { if (account) boot(); else show('login', true); }
  var odeme = window.AlvooOdeme ? window.AlvooOdeme({
    $: $, t: t, esc: esc, store: store, show: show, toast: toast, loading: loading, openDialog: openDialog, closeDialog: closeDialog, confirmExit: confirmExit,
    geri: back, odakla: restoreFocus, ekran: function () { return current; }, dil: function () { return lang; }
  }) : null;
  if (odeme) { RENDER.odeme = odeme.ekran; handlers.odeme = odeme.eylem; }
  applyDirection();
  tick();
  fit();
  if (odeme) odeme.kapi(basla); else basla();
  watchNetwork();
  window.KodeTV = { version: VERSION, platform: PLATFORM, t: t };
})();
