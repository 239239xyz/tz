(function () {
  'use strict';

  var CFG = window.SiteConfig || {};
  var API = 'https://api.uptimerobot.com/v2/getMonitors';
  var CERT_API = 'https://api.certspotter.com/v1/issuances';
  var CACHE_KEY = 'status-cache-v2';
  var CERT_KEY = 'cert-cache-v1';
  var CERT_TTL = 6 * 60 * 60 * 1000; // 证书结果缓存 6 小时

  var el = {
    grid: document.getElementById('grid'),
    stats: document.getElementById('stats'),
    sub: document.getElementById('sub'),
    footMeta: document.getElementById('foot-meta'),
    footTime: document.getElementById('foot-time'),
    q: document.getElementById('q'),
    chips: document.getElementById('chips'),
    refresh: document.getElementById('refresh'),
    theme: document.getElementById('theme')
  };

  var STATE = {
    0: { cls: 'idle', text: '暂停' },
    1: { cls: 'idle', text: '待检查' },
    2: { cls: 'up', text: '在线' },
    8: { cls: 'warn', text: '异常' },
    9: { cls: 'down', text: '离线' }
  };

  var view = { data: null, filter: 'all', query: '', certs: {} };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function fmtMs(v) {
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (isNaN(n)) return '—';
    return n >= 1000 ? (n / 1000).toFixed(2) + ' s' : Math.round(n) + ' ms';
  }

  function fmtAgo(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '未知';
    var min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' 小时前';
    return Math.floor(h / 24) + ' 天前';
  }

  function num(v) {
    var n = parseFloat(v);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }

  function speedClass(ms) {
    if (ms === null || ms === undefined) return '';
    return ms < 300 ? 'fast' : ms < 800 ? 'mid' : 'slow';
  }

  function barClass(p) {
    if (p === null || p === undefined) return '';
    return p >= 99.5 ? '' : p >= 98 ? 'mid' : 'low';
  }

  function hostOf(url) {
    if (!url) return null;
    try {
      var u = new URL(url);
      return u.protocol === 'https:' ? u.hostname : null;
    } catch (e) { return null; }
  }

  /* ---------------- 证书检查 ---------------- */
  function certCache() {
    try { return JSON.parse(localStorage.getItem(CERT_KEY)) || {}; } catch (e) { return {}; }
  }

  function certSave(c) {
    try { localStorage.setItem(CERT_KEY, JSON.stringify(c)); } catch (e) {}
  }

  function certFetch(host) {
    return fetch(CERT_API + '?domain=' + encodeURIComponent(host) + '&include_subdomains=false')
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) {
        if (!Array.isArray(list) || !list.length) return null;
        var best = null;
        list.forEach(function (c) {
          if (!c.not_after) return;
          if (!best || Date.parse(c.not_after) > Date.parse(best.not_after)) best = c;
        });
        if (!best) return null;
        var days = Math.floor((Date.parse(best.not_after) - Date.now()) / 86400000);
        return { not_after: best.not_after, days: days };
      });
  }

  function checkCerts(hosts) {
    var cache = certCache();
    var now = Date.now();
    var todo = hosts.filter(function (h) {
      var c = cache[h];
      return !c || (now - (c.at || 0)) > CERT_TTL;
    });

    // 先用手头缓存渲染
    hosts.forEach(function (h) {
      if (cache[h]) view.certs[h] = cache[h];
    });
    paintCerts();

    var i = 0;
    function next() {
      if (i >= todo.length) { certSave(cache); return; }
      var host = todo[i++];
      certFetch(host).then(function (res) {
        if (res) {
          cache[host] = { days: res.days, not_after: res.not_after, at: Date.now() };
          view.certs[host] = cache[host];
          paintCerts();
        }
        certSave(cache);
        setTimeout(next, 350); // 轻一点，别把免费接口打爆
      }).catch(function () {
        certSave(cache);
        setTimeout(next, 350);
      });
    }
    next();
  }

  function certText(host) {
    var c = view.certs[host];
    if (!c) return { text: '证书 —', cls: '', title: '未获取到证书信息' };
    var d = c.days;
    var date = new Date(c.not_after).toLocaleDateString('zh-CN');
    if (d < 0) return { text: '证书已过期', cls: 'bad', title: '到期 ' + date };
    var cls = d <= 14 ? 'bad' : d <= 30 ? 'warn' : 'ok';
    return { text: '证书 ' + d + ' 天', cls: cls, title: '到期 ' + date };
  }

  function paintCerts() {
    var nodes = el.grid.querySelectorAll('[data-host]');
    for (var i = 0; i < nodes.length; i++) {
      var host = nodes[i].getAttribute('data-host');
      var span = nodes[i].querySelector('.cert');
      if (!span) continue;
      var t = certText(host);
      span.className = 'cert ' + t.cls;
      span.textContent = t.text;
      span.title = t.title;
    }
  }

  /* ---------------- 渲染 ---------------- */
  function barItem(label, value) {
    var has = value !== null && value !== undefined && !isNaN(value);
    var pct = has ? Math.max(0, Math.min(100, value)) : 0;
    var shown = has ? (value >= 99.995 ? '100%' : value.toFixed(2) + '%') : '—';
    return '<div class="bar-item">' +
      '<div class="bar-top"><span>' + label + '</span><b>' + shown + '</b></div>' +
      '<div class="bar ' + barClass(value) + '"><i style="width:' + (has ? pct : 0) + '%"></i></div>' +
      '</div>';
  }

  function card(m, idx) {
    var st = STATE[m.status] || { cls: 'idle', text: '未知' };
    var host = hostOf(m.url);
    var cls = 'card';
    if (st.cls === 'down') cls += ' is-down';
    else if (st.cls === 'warn') cls += ' is-warn';
    else if (st.cls === 'idle') cls += ' is-idle';

    var urlHtml = (CFG.showUrl !== false && m.url)
      ? '<a class="url" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">' + esc(m.url) + '</a>'
      : '<span class="url">—</span>';

    return '<article class="' + cls + '" data-host="' + esc(host || '') + '" style="animation-delay:' + Math.min(idx * 40, 320) + 'ms">' +
      '<div class="card-head">' +
      '<div class="name"><i class="dot ' + st.cls + '"></i><span title="' + esc(m.name) + '">' + esc(m.name) + '</span></div>' +
      '<em class="state ' + st.cls + '">' + st.text + '</em>' +
      '</div>' + urlHtml +
      '<div class="meta">' +
      '<span>响应 <b class="' + speedClass(m.response_ms) + '">' + fmtMs(m.response_ms) + '</b></span>' +
      '<span>间隔 <b>' + (m.interval ? Math.round(m.interval / 60) + ' 分' : '—') + '</b></span>' +
      (host ? '<span class="cert ok">证书 —</span>' : '') +
      '</div>' +
      '<div class="bars">' +
      barItem('24h', m.uptime && m.uptime.d1) +
      barItem('7d', m.uptime && m.uptime.d7) +
      barItem('30d', m.uptime && m.uptime.d30) +
      '</div>' +
      '</article>';
  }

  function skeleton(n) {
    var out = '';
    for (var i = 0; i < (n || 6); i++) {
      out += '<div class="skeleton">' +
        '<div class="sk-line w40"></div><div class="sk-line w90"></div>' +
        '<div class="sk-line w60"></div></div>';
    }
    el.grid.innerHTML = out;
    el.grid.setAttribute('aria-busy', 'true');
  }

  function counts(list) {
    var c = { up: 0, warn: 0, down: 0, idle: 0 };
    list.forEach(function (m) {
      var st = STATE[m.status];
      if (!st) { c.idle++; return; }
      c[st.cls] = (c[st.cls] || 0) + 1;
    });
    return c;
  }

  function renderStats(list) {
    var c = counts(list);
    el.stats.innerHTML =
      '<div class="stat is-up"><div class="stat-label">在线</div>' +
      '<div class="stat-value">' + c.up + '<small> / ' + list.length + '</small></div></div>' +
      '<div class="stat is-warn"><div class="stat-label">异常</div>' +
      '<div class="stat-value">' + c.warn + '</div></div>' +
      '<div class="stat is-down"><div class="stat-label">离线</div>' +
      '<div class="stat-value">' + c.down + '</div></div>' +
      '<div class="stat"><div class="stat-label">平均可用率</div>' +
      '<div class="stat-value">' + avgUptime(list) + '<small> 30 天</small></div></div>';
  }

  function avgUptime(list) {
    var r = list.map(function (m) { return m.uptime && m.uptime.d30; })
      .filter(function (v) { return typeof v === 'number'; });
    if (!r.length) return '—';
    return (r.reduce(function (a, b) { return a + b; }, 0) / r.length).toFixed(2) + '%';
  }

  function applyFilter() {
    var q = view.query.trim().toLowerCase();
    var out = [];
    (view.data.monitors || []).forEach(function (m) {
      var st = STATE[m.status] || { cls: 'idle' };
      if (view.filter === 'up' && st.cls !== 'up') return;
      if (view.filter === 'warn' && st.cls !== 'warn') return;
      if (view.filter === 'down' && st.cls !== 'down') return;
      if (q && (m.name + ' ' + (m.url || '')).toLowerCase().indexOf(q) < 0) return;
      out.push(m);
    });
    return out;
  }

  function render(stale) {
    var list = view.data.monitors || [];
    renderStats(list);

    var shown = applyFilter();
    if (!list.length) {
      el.grid.innerHTML = '<div class="empty"><strong>还没有监控项</strong>在 UptimeRobot 里添加站点后，刷新本页就会出现。</div>';
      return;
    }
    if (!shown.length) {
      el.grid.innerHTML = '<div class="empty"><strong>没有匹配的站点</strong>换个关键词或切回「全部」。</div>';
      return;
    }

    var sorted = shown.slice().sort(function (a, b) {
      var rank = function (m) { return m.status === 2 ? 0 : (m.status === 8 ? 1 : (m.status === 9 ? 2 : 3)); };
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

    el.grid.innerHTML = sorted.map(card).join('');
    el.grid.setAttribute('aria-busy', 'false');

    var hosts = sorted.map(function (m) { return hostOf(m.url); }).filter(Boolean);
    var uniq = hosts.filter(function (h, i) { return hosts.indexOf(h) === i; });
    if (uniq.length) checkCerts(uniq);
    else paintCerts();

    el.sub.textContent = '最后更新 ' + fmtAgo(view.data.updated) + (stale ? ' · 显示缓存数据' : '');
  }

  function fail(msg) {
    el.grid.setAttribute('aria-busy', 'false');
    el.grid.innerHTML = '<div class="empty"><strong>读取失败</strong>' + esc(msg) +
      '<br><button class="btn" id="retry">重试</button></div>';
    var r = document.getElementById('retry');
    if (r) r.addEventListener('click', load);
  }

  /* ---------------- 数据 ---------------- */
  function toModel(json) {
    var monitors = (json.monitors || []).map(function (m) {
      var r = (m.custom_uptime_ratio || '').split('-');
      var resp = null;
      if (m.response_times && m.response_times.length) {
        resp = num(m.response_times[m.response_times.length - 1].value);
      }
      if (resp === null) resp = num(m.average_response_time);
      return {
        name: m.friendly_name || '',
        url: m.url || '',
        status: m.status,
        interval: m.interval,
        response_ms: resp,
        uptime: { d1: num(r[0]), d7: num(r[1]), d30: num(r[2]) }
      };
    });
    return { updated: new Date().toISOString(), monitors: monitors };
  }

  function setBusy(on) {
    el.refresh.disabled = on;
    el.refresh.classList.toggle('busy', on);
  }

  function load() {
    if (!CFG.apiKey) { fail('没有配置 API Key（config.js 里的 apiKey）'); return; }
    setBusy(true);

    var body = 'api_key=' + encodeURIComponent(CFG.apiKey) +
      '&format=json&logs=0&response_times=1&response_times_limit=1&custom_uptime_ratios=1-7-30';

    fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body
    })
      .then(function (r) { return r.json(); })
      .then(function (json) {
        if (json.stat !== 'ok') throw new Error((json.error && json.error.message) || 'API 返回异常');
        view.data = toModel(json);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(view.data)); } catch (e) {}
        render(false);
        el.footTime.textContent = '更新于 ' + new Date().toLocaleString('zh-CN', { hour12: false });
      })
      .catch(function (e) {
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (_) {}
        if (cached && cached.monitors) {
          view.data = cached;
          render(true);
          el.footTime.textContent = '更新于 ' + new Date(cached.updated).toLocaleString('zh-CN', { hour12: false }) + '（缓存）';
        } else {
          fail('无法读取监控数据（' + e.message + '）');
        }
      })
      .finally(function () { setBusy(false); });
  }

  /* ---------------- 交互 ---------------- */
  el.q.addEventListener('input', function () {
    view.query = el.q.value;
    if (view.data) render(false);
  });

  el.chips.addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    Array.prototype.forEach.call(el.chips.querySelectorAll('.chip'), function (c) {
      c.classList.toggle('on', c === b);
    });
    view.filter = b.dataset.filter;
    if (view.data) render(false);
  });

  var THEME_KEY = 'status-theme';
  var saved = localStorage.getItem(THEME_KEY);
  if (saved) document.documentElement.dataset.theme = saved;

  el.theme.addEventListener('click', function () {
    var root = document.documentElement;
    var dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    var next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  });

  el.refresh.addEventListener('click', load);

  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement !== el.q) {
      e.preventDefault();
      el.q.focus();
    }
  });

  /* ---------------- 启动 ---------------- */
  document.title = CFG.title || '站点状态';
  var h1 = document.getElementById('site-title');
  if (h1) h1.textContent = CFG.title || '站点状态';
  el.footMeta.innerHTML =
    '数据来源 <a href="https://uptimerobot.com/" target="_blank" rel="noopener noreferrer">UptimeRobot</a>' +
    ' · 证书数据 <a href="https://sslmate.com/certspotter/" target="_blank" rel="noopener noreferrer">CertSpotter</a>' +
    ' · 源码 <a href="https://github.com/239239xyz/tz" target="_blank" rel="noopener noreferrer">GitHub</a>';

  skeleton(6);
  load();
  setInterval(load, CFG.refreshMs || 300000);
})();
