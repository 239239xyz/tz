(function () {
  'use strict';

  var CFG = window.SiteConfig || {};
  var API = 'https://api.uptimerobot.com/v2/getMonitors';
  var CACHE_KEY = 'status-cache-v1';

  var grid = document.getElementById('grid');
  var pills = document.getElementById('pills');
  var sub = document.getElementById('sub');
  var footMeta = document.getElementById('foot-meta');
  var btnRefresh = document.getElementById('refresh');
  var btnTheme = document.getElementById('theme');

  var STATE = {
    0: { cls: 'idle', text: '暂停' },
    1: { cls: 'idle', text: '待检查' },
    2: { cls: 'up', text: '在线' },
    8: { cls: 'warn', text: '异常' },
    9: { cls: 'down', text: '离线' }
  };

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

  function barClass(p) {
    if (p === null || p === undefined) return '';
    return p >= 99.5 ? '' : p >= 98 ? 'mid' : 'low';
  }

  function barItem(label, value) {
    var has = value !== null && value !== undefined && !isNaN(value);
    var pct = has ? Math.max(0, Math.min(100, value)) : 0;
    var shown = has ? (value >= 99.995 ? '100%' : value.toFixed(2) + '%') : '—';
    return '<div class="bar-item">' +
      '<div class="bar-top"><span>' + label + '</span><b>' + shown + '</b></div>' +
      '<div class="bar ' + barClass(value) + '"><i style="width:' + (has ? pct : 0) + '%"></i></div>' +
      '</div>';
  }

  function card(m) {
    var st = STATE[m.status] || { cls: 'idle', text: '未知' };
    var cls = 'card' + (st.cls === 'down' ? ' is-down' : st.cls === 'warn' ? ' is-warn' : '');
    var urlHtml = (CFG.showUrl && m.url)
      ? '<a class="url" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">' + esc(m.url) + '</a>'
      : '<span class="url">—</span>';
    return '<article class="' + cls + '">' +
      '<div class="card-head">' +
      '<div class="name"><i class="dot ' + st.cls + '"></i><span>' + esc(m.name) + '</span></div>' +
      '<em class="state ' + st.cls + '">' + st.text + '</em>' +
      '</div>' + urlHtml +
      '<div class="meta">' +
      '<span>响应 <b>' + fmtMs(m.response_ms) + '</b></span>' +
      '<span>间隔 <b>' + (m.interval ? Math.round(m.interval / 60) + ' 分' : '—') + '</b></span>' +
      '</div>' +
      '<div class="bars">' +
      barItem('24h', m.uptime && m.uptime.d1) +
      barItem('7d', m.uptime && m.uptime.d7) +
      barItem('30d', m.uptime && m.uptime.d30) +
      '</div>' +
      '</article>';
  }

  function skeleton() {
    var out = '';
    for (var i = 0; i < 6; i++) {
      out += '<div class="skeleton">' +
        '<div class="sk-line w40"></div><div class="sk-line w90"></div>' +
        '<div class="sk-line w60"></div></div>';
    }
    grid.innerHTML = out;
  }

  function render(data, stale) {
    var list = (data.monitors || []).slice().sort(function (a, b) {
      var rank = function (m) { return m.status === 2 ? 0 : (m.status === 8 ? 1 : (m.status === 9 ? 2 : 3)); };
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

    if (!list.length) {
      grid.innerHTML = '<div class="empty"><strong>还没有监控项</strong>在 UptimeRobot 里添加站点后，刷新本页就会出现。</div>';
      return;
    }

    grid.innerHTML = list.map(card).join('');

    var up = list.filter(function (m) { return m.status === 2; }).length;
    var ratios = list.map(function (m) { return m.uptime && m.uptime.d30; })
      .filter(function (v) { return typeof v === 'number'; });
    var avg = ratios.length ? ratios.reduce(function (a, b) { return a + b; }, 0) / ratios.length : null;

    pills.innerHTML =
      '<span class="pill"><b>' + up + '/' + list.length + '</b> 在线</span>' +
      (avg !== null ? '<span class="pill">30 天可用率 <b>' + avg.toFixed(2) + '%</b></span>' : '');

    sub.textContent = '最后更新 ' + fmtAgo(data.updated) + (stale ? ' · 显示的是缓存数据' : '');
    footMeta.textContent = '数据来源 UptimeRobot · 每 ' + Math.round((CFG.refreshMs || 300000) / 60000) + ' 分钟自动刷新';
  }

  function fail(msg) {
    grid.innerHTML = '<div class="empty"><strong>读取失败</strong>' + esc(msg) + '</div>';
  }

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

  function load() {
    if (!CFG.apiKey) {
      fail('没有配置 API Key（config.js 里的 apiKey）');
      return;
    }
    btnRefresh.disabled = true;

    var body = 'api_key=' + encodeURIComponent(CFG.apiKey) +
      '&format=json&logs=0&response_times=1&response_times_limit=1&custom_uptime_ratios=1-7-30';

    fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body
    })
      .then(function (r) { return r.json(); })
      .then(function (json) {
        if (json.stat !== 'ok') {
          throw new Error((json.error && json.error.message) || 'API 返回异常');
        }
        var model = toModel(json);
        localStorage.setItem(CACHE_KEY, JSON.stringify(model));
        render(model, false);
      })
      .catch(function (e) {
        var cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
          try { render(JSON.parse(cached), true); } catch (_) { fail(e.message); }
        } else {
          fail('无法读取监控数据（' + e.message + '）');
        }
      })
      .finally(function () { btnRefresh.disabled = false; });
  }

  /* 主题 */
  var THEME_KEY = 'status-theme';
  var saved = localStorage.getItem(THEME_KEY);
  if (saved) document.documentElement.dataset.theme = saved;
  btnTheme.addEventListener('click', function () {
    var root = document.documentElement;
    var dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    var next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem(THEME_KEY, next);
  });

  btnRefresh.addEventListener('click', load);

  document.title = CFG.title || '站点状态';
  var h1 = document.querySelector('h1');
  if (h1) h1.textContent = CFG.title || '站点状态';

  skeleton();
  load();
  setInterval(load, CFG.refreshMs || 300000);
})();
