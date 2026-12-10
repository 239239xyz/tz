(function () {
  'use strict';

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
    if (!v && v !== 0) return '—';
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
    var up = m.uptime || {};
    return '<article class="' + cls + '">' +
      '<div class="card-head">' +
      '<div class="name"><i class="dot ' + st.cls + '"></i><span>' + esc(m.name) + '</span></div>' +
      '<em class="state ' + st.cls + '">' + st.text + '</em>' +
      '</div>' +
      (m.url ? '<a class="url" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">' + esc(m.url) + '</a>' : '<span class="url">—</span>') +
      '<div class="meta">' +
      '<span>响应 <b>' + fmtMs(m.response_ms) + '</b></span>' +
      '<span>间隔 <b>' + (m.interval ? Math.round(m.interval / 60) + ' 分' : '—') + '</b></span>' +
      '</div>' +
      '<div class="bars">' +
      barItem('24h', up.d1) + barItem('7d', up.d7) + barItem('30d', up.d30) +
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

  function render(data) {
    var list = (data.monitors || []).slice().sort(function (a, b) {
      var rank = function (m) { return m.status === 2 ? 0 : (m.status === 8 ? 1 : (m.status === 9 ? 2 : 3)); };
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

    if (!list.length) {
      grid.innerHTML = '<div class="empty"><strong>还没有监控项</strong>在 UptimeRobot 里添加站点后，这里会自动出现。</div>';
      return;
    }

    grid.innerHTML = list.map(card).join('');

    var up = list.filter(function (m) { return m.status === 2; }).length;
    var ratios = list.map(function (m) { return m.uptime && m.uptime.d30; }).filter(function (v) { return typeof v === 'number'; });
    var avg = ratios.length ? ratios.reduce(function (a, b) { return a + b; }, 0) / ratios.length : null;

    pills.innerHTML =
      '<span class="pill"><b>' + up + '/' + list.length + '</b> 在线</span>' +
      (avg !== null ? '<span class="pill">30 天可用率 <b>' + avg.toFixed(2) + '%</b></span>' : '');

    sub.textContent = '最后更新 ' + fmtAgo(data.updated);
    footMeta.textContent = '数据来源 UptimeRobot · 每 15 分钟更新 · ' +
      (data.updated ? new Date(data.updated).toLocaleString('zh-CN', { hour12: false }) : '');
  }

  function fail(msg) {
    grid.innerHTML = '<div class="empty"><strong>读取失败</strong>' + esc(msg) + '</div>';
  }

  function load() {
    btnRefresh.disabled = true;
    fetch('data/status.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(render)
      .catch(function (e) { fail('无法读取 data/status.json（' + e.message + '）'); })
      .finally(function () { btnRefresh.disabled = false; });
  }

  /* 主题 */
  var KEY = 'status-theme';
  var saved = localStorage.getItem(KEY);
  if (saved) document.documentElement.dataset.theme = saved;
  btnTheme.addEventListener('click', function () {
    var root = document.documentElement;
    var dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    var next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem(KEY, next);
  });

  btnRefresh.addEventListener('click', load);

  skeleton();
  load();
  setInterval(load, 5 * 60 * 1000);
})();
