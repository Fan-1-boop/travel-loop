/* ============================================================
   Travel Loop · 应用主逻辑
   多行程管理 / 行程编辑 / 打卡记账 / 复盘 / BYOK 大模型对话
   ============================================================ */
(function () {
  'use strict';

  const Sc = window.TL.schema;
  const Store = window.TL.store;
  const LLM = window.TL.llm;
  const esc = Sc.esc;
  const at = Sc.escAttr;
  const money = Sc.fmtMoney;

  const TABS = [
    { id: 'overview', label: '行前准备' },
    { id: 'plan', label: '每日行程' },
    { id: 'during', label: '旅途打卡' },
    { id: 'after', label: '复盘花费' },
    { id: 'ai', label: 'AI 助手' },
  ];

  const App = {
    route: { view: 'list' },
    trip: null,
    settings: null,
    pending: null,
    chatBusy: false,
    chatStream: '',
    chatError: '',
    abort: null,
    prefill: '',
    confirmCb: null,
    saveTimer: null,
  };

  /* ---------- 小工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function toast(msg, ms) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 2400);
  }
  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function safeFilename(name) {
    return String(name || 'trip').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'trip';
  }
  function mdLite(src) {
    let s = esc(String(src || ''));
    s = s.replace(/```(json)?\s*\n?([\s\S]*?)```/g, function (m, lang, code) {
      const c = code.trim();
      if (c.charAt(0) === '{' || (lang && lang.toLowerCase() === 'json')) {
        return '<details class="ai-json"><summary>行程 JSON（' + c.length + ' 字符，已识别为可应用的修改）</summary><pre>' + c + '</pre></details>';
      }
      return '<pre class="code">' + c + '</pre>';
    });
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/\n/g, '<br>');
    return s;
  }
  function mdLiteStream(text) {
    const idx = String(text).search(/```json/i);
    if (idx >= 0) {
      return mdLite(String(text).slice(0, idx)) + '<div class="stream-note">正在生成行程 JSON…</div>';
    }
    return mdLite(text);
  }
  function splitLines(text) {
    return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function parsePicks(text) {
    return splitLines(text).map(function (line) {
      const p = line.split('|').map(function (s) { return s.trim(); });
      return { name: p[0] || '', addr: p[1] || '', cost: p[2] || '', why: p[3] || '' };
    }).filter(function (p) { return p.name; });
  }
  function picksToText(picks) {
    return (picks || []).map(function (p) { return [p.name, p.addr, p.cost, p.why].join(' | '); }).join('\n');
  }
  function parseLinks(text) {
    return splitLines(text).map(function (line) {
      const p = line.split('|').map(function (s) { return s.trim(); });
      let t = p.length > 1 ? p[0] : '';
      let u = Sc.safeUrl(p.length > 1 ? p[1] : p[0]);
      if (!u) return null;
      return { t: t || u, u: u };
    }).filter(Boolean);
  }
  function linksToText(links) {
    return (links || []).map(function (l) { return [l.t, l.u].join(' | '); }).join('\n');
  }

  /* ---------- 路由 ---------- */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    if (!h) return { view: 'list' };
    const parts = h.split('/');
    if (parts[0] === 'trip' && parts[1]) {
      const id = decodeURIComponent(parts[1]);
      const tab = TABS.some(function (t) { return t.id === parts[2]; }) ? parts[2] : 'overview';
      return { view: 'trip', id: id, tab: tab };
    }
    return { view: 'list' };
  }
  function syncRoute() {
    App.route = parseHash();
    if (App.route.view === 'trip') {
      App.trip = Store.loadTrip(App.route.id);
    } else {
      App.trip = null;
    }
    App.pending = null;
    App.chatError = '';
  }
  function nav(hash) {
    if (location.hash === hash) {
      syncRoute();
      render();
    } else {
      location.hash = hash;
    }
  }
  function onHashChange() {
    flushSave();
    syncRoute();
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- 保存 ---------- */
  function persist() {
    if (!App.trip) return;
    try {
      App.trip = Store.saveTrip(App.trip);
    } catch (e) {
      toast((e && e.message) || '保存失败');
    }
  }
  function scheduleSave() {
    clearTimeout(App.saveTimer);
    App.saveTimer = setTimeout(function () {
      App.saveTimer = null;
      if (App.trip) {
        try { App.trip = Store.saveTrip(App.trip); }
        catch (e) { toast((e && e.message) || '保存失败'); }
      }
    }, 450);
  }
  function flushSave() {
    if (App.saveTimer) {
      clearTimeout(App.saveTimer);
      App.saveTimer = null;
      if (App.trip) {
        try { App.trip = Store.saveTrip(App.trip); }
        catch (e) { toast((e && e.message) || '保存失败'); }
      }
    }
  }
  function checkinOf(id, create) {
    let c = App.trip.checkins[id];
    if (!c && create) {
      c = App.trip.checkins[id] = { checked: false, note: '', actualCost: null, hasIssue: false, updatedAt: '' };
    }
    return c || {};
  }
  function patchCheckin(id, patch) {
    const c = checkinOf(id, true);
    Object.assign(c, patch);
    c.updatedAt = new Date().toISOString();
  }

  /* ---------- 渲染入口 ---------- */
  function render() {
    const root = document.getElementById('app');
    if (!root) return;
    if (App.route.view === 'trip') {
      if (!App.trip) {
        location.replace('#/');
        return;
      }
      root.innerHTML = tripHtml();
      document.title = App.trip.title + ' · 旅行闭环';
    } else {
      root.innerHTML = listHtml();
      document.title = '旅行闭环 · Travel Loop';
    }
    afterRender();
  }
  function afterRender() {
    if (App.route.view === 'trip' && App.route.tab === 'ai') {
      const sc = document.getElementById('chatScroll');
      if (sc) sc.scrollTop = sc.scrollHeight;
    }
  }

  /* ---------- 行程列表页 ---------- */
  function listHtml() {
    const trips = Store.listTrips();
    const llm = App.settings.llm;
    const llmOk = LLM.isConfigured(App.settings);
    const cards = trips.map(function (t) {
      const st = Sc.computeStats(t);
      const pct = st.itemCount ? Math.round((st.checkedCount / st.itemCount) * 100) : 0;
      return '<article class="trip-card">' +
        '<div class="trip-card-head"><span class="chip">' + (t.isSample ? '示例' : '行程') + '</span>' +
        (st.budgetTotal ? '<span class="chip">' + (st.budgetDelta > 0 ? '测算超预算 ' + money(st.budgetDelta) : '预算内') + '</span>' : '') +
        '</div>' +
        '<h3>' + esc(t.title) + '</h3>' +
        '<p class="muted">' + esc(Sc.fmtDateRange(t.startDate, t.endDate)) + ' · ' + t.people + ' 人</p>' +
        (t.destination ? '<p class="trip-dest">' + esc(t.destination) + '</p>' : '') +
        '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
        '<div class="trip-stats">' +
          '<span>打卡 ' + st.checkedCount + '/' + st.itemCount + '</span>' +
          '<span>逐条测算 ' + money(st.plannedTotal) + '</span>' +
          '<span>已记实际 ' + (st.costFilled ? money(st.actualRecorded) : '—') + '</span>' +
        '</div>' +
        '<div class="trip-card-actions">' +
          '<button class="btn primary sm" data-act="open-trip" data-id="' + at(t.id) + '">打开</button>' +
          '<button class="btn ghost sm" data-act="export-trip" data-id="' + at(t.id) + '">导出</button>' +
          '<button class="btn ghost sm" data-act="dup-trip" data-id="' + at(t.id) + '">复制</button>' +
          '<button class="btn ghost sm danger-text" data-act="del-trip" data-id="' + at(t.id) + '">删除</button>' +
        '</div>' +
      '</article>';
    }).join('');

    return '<div class="topbar">' +
        '<div class="brand"><span class="logo">TL</span><span>旅行闭环 <em>Travel Loop</em></span></div>' +
        '<div class="top-actions">' +
          '<span class="ai-chip ' + (llmOk ? 'ok' : '') + '">' + (llmOk ? 'AI · ' + esc(llm.model) : 'AI 未配置') + '</span>' +
          '<button class="btn ghost sm" data-act="open-settings">设置</button>' +
        '</div>' +
      '</div>' +
      '<div class="page">' +
        '<header class="hero">' +
          '<div class="hero-kicker">开源 · 本地优先 · 自带模型</div>' +
          '<h1>把一趟旅行，做成一个闭环</h1>' +
          '<p>输入目的地和预算，让 AI 对话式生成攻略；路上逐条打卡、记实际花费；回来一键对比预算、复盘花销。数据存在你自己的浏览器里，也可以接入自己的数据库。</p>' +
          '<div class="hero-actions">' +
            '<button class="btn primary lg" data-act="new-trip">＋ 新建行程</button>' +
            '<button class="btn ghost lg" data-act="import-json">导入 trip.json</button>' +
            (trips.length ? '' : '<button class="btn ghost lg" data-act="load-sample">载入示例行程</button>') +
          '</div>' +
          '<p class="hero-note">行程数据格式公开（trip.json），也可以由任意 AI Agent 用仓库里的 Skill 生成后导入。</p>' +
        '</header>' +
        (trips.length ?
          '<section class="trip-grid">' + cards + '</section>' :
          '<div class="empty"><h3>还没有行程</h3><p>点「新建行程」，填目的地、日期和预算，创建后可以直接让 AI 帮你生成一份完整攻略；也可以导入已有的 trip.json。</p></div>') +
        '<footer class="site-foot">Travel Loop · 开源旅行攻略与旅途记账工具 · <a href="https://github.com/Fan-1-boop/travel-loop" target="_blank" rel="noopener">GitHub</a></footer>' +
        '<input type="file" id="importFile" accept=".json,application/json" hidden>' +
      '</div>';
  }

  /* ---------- 行程页 ---------- */
  function tripHtml() {
    const trip = App.trip;
    const st = Sc.computeStats(trip);
    const tabs = TABS.map(function (t) {
      return '<button class="tab ' + (App.route.tab === t.id ? 'on' : '') + '" data-act="go-tab" data-tab="' + t.id + '">' + t.label + '</button>';
    }).join('');
    let body = '';
    if (App.route.tab === 'overview') body = renderOverview(trip, st);
    else if (App.route.tab === 'plan') body = renderPlan(trip, st);
    else if (App.route.tab === 'during') body = renderDuring(trip, st);
    else if (App.route.tab === 'after') body = renderAfter(trip, st);
    else body = renderAI(trip, st);

    return '<div class="topbar">' +
        '<button class="btn ghost sm" data-act="back">← 全部行程</button>' +
        '<div class="top-actions">' +
          '<button class="btn ghost sm" data-act="export-json">导出</button>' +
          '<button class="btn ghost sm" data-act="open-settings">设置</button>' +
        '</div>' +
      '</div>' +
      '<div class="page trip-page">' +
        '<header class="trip-head">' +
          '<div><h1>' + esc(trip.title) + '</h1>' +
          '<p class="muted">' + esc(Sc.fmtDateRange(trip.startDate, trip.endDate)) + ' · ' + trip.people + ' 人' +
          (trip.destination ? ' · ' + esc(trip.destination) : '') + '</p></div>' +
          '<div class="trip-head-actions"><button class="btn ghost sm" data-act="edit-trip">编辑信息</button></div>' +
        '</header>' +
        '<nav class="tabs" aria-label="行程视图">' + tabs + '</nav>' +
        '<main class="tab-body" data-tab="' + App.route.tab + '">' + body + '</main>' +
      '</div>';
  }

  /* ---------- Tab：行前准备 ---------- */
  function catLabel(trip, key) {
    return (trip.budget.cats && trip.budget.cats[key]) || Sc.CORE_CATS[key] || key || '其他';
  }

  function renderOverview(trip, st) {
    const metaBits = [];
    metaBits.push({ k: '预算', v: st.budgetTotal ? money(st.budgetTotal) : '未设' });
    metaBits.push({ k: '逐条测算', v: money(st.plannedTotal) });
    metaBits.push({ k: '天数', v: trip.days.length + ' 天' });
    metaBits.push({ k: '打卡点', v: st.spotTotal + ' 个' });
    const facts = metaBits.map(function (f) { return '<div class="fact"><b>' + esc(f.v) + '</b><span>' + esc(f.k) + '</span></div>'; }).join('');

    /* 预算分类表 */
    const catKeys = [];
    Object.keys(Sc.CORE_CATS).forEach(function (k) { if (catKeys.indexOf(k) === -1) catKeys.push(k); });
    Object.keys(trip.budget.cats || {}).forEach(function (k) { if (catKeys.indexOf(k) === -1) catKeys.push(k); });
    Object.keys(st.byCat).forEach(function (k) { if (catKeys.indexOf(k) === -1) catKeys.push(k); });
    const catRows = catKeys.filter(function (k) { return st.byCat[k] && (st.byCat[k].planned || st.byCat[k].actual || st.byCat[k].items); }).map(function (k) {
      const c = st.byCat[k];
      const diff = c.actual - c.recordedPlanned;
      let diffHtml = '<span class="muted">—</span>';
      if (c.recordedPlanned || c.actual) {
        diffHtml = '<span class="' + (diff > 0 ? 'over' : diff < 0 ? 'under' : '') + '">' + (diff > 0 ? '+' : '') + money(diff) + '</span>';
      }
      return '<tr><td>' + esc(catLabel(trip, k)) + '</td><td class="num">' + money(c.planned) + '</td><td class="num">' + (c.actual ? money(c.actual) : '<span class="muted">—</span>') + '</td><td class="num">' + diffHtml + '</td></tr>';
    }).join('');

    const extras = (trip.budget.extra || []).map(function (e) {
      return '<div class="extra-row"><div><b>' + esc(e.t) + '</b> <span class="chip">' + esc(catLabel(trip, e.cat)) + '</span>' +
        (e.why ? '<p class="muted">' + esc(e.why) + '</p>' : '') + '</div>' +
        '<div class="row-ops"><b>' + money(e.v) + '</b><button class="link-btn" data-act="edit-extra" data-id="' + at(e.id) + '">改</button><button class="link-btn danger-text" data-act="del-extra" data-id="' + at(e.id) + '">删</button></div></div>';
    }).join('');

    const tipsHtml = (trip.tips || []).map(function (tip, i) {
      return '<div class="tip-card"><div class="tip-head"><b>' + esc(tip.t) + '</b><span class="row-ops"><button class="link-btn" data-act="edit-tip" data-i="' + i + '">改</button><button class="link-btn danger-text" data-act="del-tip" data-i="' + i + '">删</button></span></div>' +
        '<div class="pre-line">' + Sc.rich(tip.v) + '</div></div>';
    }).join('');

    const checklist = (trip.checklist || []).map(function (c) {
      const done = trip.checkins['chk:' + c.id] && trip.checkins['chk:' + c.id].checked;
      return '<li class="' + (done ? 'done' : '') + '"><button class="chk-btn ' + (done ? 'on' : '') + '" data-act="chk-toggle" data-cid="' + at(c.id) + '" aria-pressed="' + (done ? 'true' : 'false') + '">✓</button>' +
        '<span>' + esc(c.t) + '</span><button class="link-btn danger-text" data-act="del-checklist" data-cid="' + at(c.id) + '">删</button></li>';
    }).join('');

    const bookings = (trip.bookings || []).map(function (bk) {
      const links = (bk.links || []).map(function (l) {
        const u = Sc.safeUrl(l.u);
        return u ? '<a class="btn ghost sm" href="' + at(u) + '" target="_blank" rel="noopener noreferrer">' + esc(l.t) + ' ↗</a>' : '';
      }).join('');
      return '<div class="booking-card"><div class="booking-main"><div class="booking-head"><span class="chip">' + esc(bk.kind) + '</span><b>' + esc(bk.title) + '</b></div>' +
        (bk.note ? '<p class="muted pre-line">' + esc(bk.note) + '</p>' : '') +
        (links ? '<div class="link-row">' + links + '</div>' : '') +
        '</div><div class="row-ops"><button class="link-btn" data-act="edit-booking" data-id="' + at(bk.id) + '">改</button><button class="link-btn danger-text" data-act="del-booking" data-id="' + at(bk.id) + '">删</button></div></div>';
    }).join('');

    const transit = (trip.transit || []).map(function (c, i) {
      const rows = [
        ['地铁', c.metro ? c.metro + (c.metroFare ? '（' + c.metroFare + '）' : '') : ''],
        ['公交', c.bus], ['共享单车', c.bike], ['打车', c.taxi], ['学生票', c.student], ['住哪', c.logic],
      ].filter(function (r) { return r[1]; }).map(function (r) {
        return '<div class="tr-row"><span class="tr-k">' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>';
      }).join('');
      return '<div class="transit-card"><div class="tip-head"><b>' + esc(c.city) + '</b><span class="row-ops"><button class="link-btn" data-act="edit-transit" data-i="' + i + '">改</button><button class="link-btn danger-text" data-act="del-transit" data-i="' + i + '">删</button></span></div>' +
        '<div class="tr-grid">' + rows + '</div>' + (c.src ? '<p class="muted small">来源：' + esc(c.src) + '</p>' : '') + '</div>';
    }).join('');

    return '' +
      '<section class="card cover-card">' +
        '<div class="cover-top"><span class="kicker">' + (trip.isSample ? '示例行程 · 数据查询于 2026-12-05' : '我的行程') + '</span>' +
        '<button class="btn ghost sm" data-act="edit-trip">编辑信息 / 预算</button></div>' +
        '<h2>' + esc(trip.title) + '</h2>' +
        (trip.summary ? '<p class="cover-sub">' + esc(trip.summary) + '</p>' : '') +
        ((trip.route || []).length ? '<div class="route">' + trip.route.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('<i>→</i>') + '</div>' : '') +
        '<div class="facts">' + facts + '</div>' +
      '</section>' +

      ((trip.tips || []).length ? '<section class="section"><div class="section-head"><h3>提示与核验</h3><button class="btn ghost sm" data-act="add-tip">＋ 添加提示</button></div>' + tipsHtml + '</section>' : '<section class="section"><div class="section-head"><h3>提示与核验</h3><button class="btn ghost sm" data-act="add-tip">＋ 添加提示</button></div><p class="muted">还没有提示。可以添加天气、装备、预约须知、核验记录等。</p></section>') +

      '<section class="section" id="budget"><div class="section-head"><h3>预算（逐条测算）</h3><button class="btn ghost sm" data-act="edit-trip">改预算上限 / 说明</button></div>' +
        '<div class="card">' +
          '<div class="budget-line"><span>预算上限 <b>' + (st.budgetTotal ? money(st.budgetTotal) : '未设') + '</b></span><span>逐条测算 <b>' + money(st.plannedTotal) + '</b></span>' +
          (st.budgetTotal ? '<span class="' + (st.budgetDelta > 0 ? 'over' : 'under') + '">' + (st.budgetDelta > 0 ? '超出 ' + money(st.budgetDelta) : '结余 ' + money(-st.budgetDelta)) + '</span>' : '') + '</div>' +
          '<div class="table-wrap"><table class="tbl"><thead><tr><th>分类</th><th class="num">预算</th><th class="num">已记实际</th><th class="num">已记差额</th></tr></thead><tbody>' +
          (catRows || '<tr><td colspan="4" class="muted">还没有预算条目，去「每日行程」给条目填预算，或添加机动预留。</td></tr>') +
          '</tbody><tfoot><tr><td>合计</td><td class="num">' + money(st.plannedTotal) + '</td><td class="num">' + (st.costFilled ? money(st.actualRecorded) : '—') + '</td><td class="num">' + (st.costFilled ? (st.recordedDiff > 0 ? '+' : '') + money(st.recordedDiff) : '—') + '</td></tr></tfoot></table></div>' +
          '<div class="extras"><div class="extras-head"><b>机动 / 额外预留</b><button class="btn ghost sm" data-act="add-extra">＋ 添加预留</button></div>' + (extras || '<p class="muted small">没有额外预留项。</p>') + '</div>' +
          (trip.budget.note ? '<div class="budget-note pre-line">' + esc(trip.budget.note) + '</div>' : '') +
        '</div>' +
      '</section>' +

      '<section class="section"><div class="section-head"><h3>出发清单 <span class="muted small">' + st.checklistDone + '/' + st.checklistTotal + '</span></h3></div>' +
        '<form class="inline-form" data-form="add-checklist"><input name="text" maxlength="100" placeholder="添加一项，例如：身份证、充电宝、学生证" autocomplete="off"><button class="btn sm">添加</button></form>' +
        ((trip.checklist || []).length ? '<ul class="checklist">' + checklist + '</ul>' : '<p class="muted">清单还是空的。</p>') +
      '</section>' +

      '<section class="section"><div class="section-head"><h3>要买要订</h3><button class="btn ghost sm" data-act="add-booking">＋ 添加</button></div>' +
        (bookings || '<p class="muted">车票、门票、住宿等需要提前买的东西记在这里，附上官方入口。</p>') +
      '</section>' +

      '<section class="section"><div class="section-head"><h3>城市交通</h3><button class="btn ghost sm" data-act="add-transit">＋ 添加城市</button></div>' +
        (trip.transitNote ? '<p class="transit-note">' + esc(trip.transitNote) + '</p>' : '') +
        (transit || '<p class="muted">记录每个城市的地铁、公交、共享单车、打车价格和学生票政策，用来决定住在哪里。</p>') +
      '</section>';
  }

  /* ---------- Tab：每日行程 ---------- */
  function itemHtml(day, it, idx, total) {
    const meta = [];
    if (it.time) meta.push('<span class="time">' + esc(it.time) + '</span>');
    meta.push('<span class="chip type-chip t-' + it.type + '">' + esc(Sc.ITEM_TYPES[it.type] || it.type) + '</span>');
    if (it.budget != null) meta.push('<span class="chip money-chip">' + money(it.budget) + '</span>');
    (it.tags || []).forEach(function (tag) { meta.push('<span class="chip soft">' + esc(tag) + '</span>'); });

    let body = '<p class="item-desc">' + Sc.rich(it.desc) + '</p>';
    if (it.picks && it.picks.length) {
      body += '<ul class="picks">' + it.picks.map(function (p) {
        return '<li><b>' + esc(p.name) + '</b>' + (p.cost ? ' <span class="chip money-chip">' + esc(p.cost) + '</span>' : '') +
          (p.why ? '<div class="muted small">' + esc(p.why) + '</div>' : '') +
          (p.addr ? '<div class="muted small">' + esc(p.addr) + '</div>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    if (it.tips && it.tips.length) {
      body += '<ul class="item-tips">' + it.tips.map(function (t) { return '<li>' + Sc.rich(t) + '</li>'; }).join('') + '</ul>';
    }
    const links = [];
    const navKey = it.nav || (it.type === 'spot' ? it.title : '');
    if (navKey) links.push('<a class="btn ghost sm" href="' + at(Sc.amapUrl(navKey, it.city)) + '" target="_blank" rel="noopener">地图 ↗</a>');
    (it.links || []).forEach(function (l) {
      const u = Sc.safeUrl(l.u);
      if (u) links.push('<a class="btn ghost sm" href="' + at(u) + '" target="_blank" rel="noopener noreferrer">' + esc(l.t) + ' ↗</a>');
    });
    if (links.length) body += '<div class="link-row">' + links.join('') + '</div>';
    if (it.budget != null) {
      body += '<div class="basis">预算依据：' + esc(it.budgetBasis || '未填写') + ' · 分类：' + esc(catLabel(App.trip, it.costCat)) + '</div>';
    }

    return '<article class="item-card t-' + it.type + '">' +
      '<div class="item-main">' +
        '<div class="item-meta">' + meta.join('') + '</div>' +
        '<h4>' + esc(it.title) + '</h4>' + body +
      '</div>' +
      '<div class="item-ops">' +
        '<button class="icon-btn" title="上移" data-act="move-item" data-day="' + at(day.id) + '" data-item="' + at(it.id) + '" data-dir="-1"' + (idx === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="icon-btn" title="下移" data-act="move-item" data-day="' + at(day.id) + '" data-item="' + at(it.id) + '" data-dir="1"' + (idx === total - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="icon-btn" title="编辑" data-act="edit-item" data-day="' + at(day.id) + '" data-item="' + at(it.id) + '">✎</button>' +
        '<button class="icon-btn danger-text" title="删除" data-act="del-item" data-day="' + at(day.id) + '" data-item="' + at(it.id) + '">✕</button>' +
      '</div>' +
    '</article>';
  }

  function renderPlan(trip, st) {
    const daysHtml = trip.days.map(function (d, i) {
      const wk = d.date ? Sc.fmtWeekday(d.date) : '';
      const items = d.items.length ? d.items.map(function (it, idx) { return itemHtml(d, it, idx, d.items.length); }).join('') :
        '<p class="muted day-empty">这一天还没有安排。可以手动添加，也可以去「AI 助手」让它来排。</p>';
      const dayBudget = d.items.reduce(function (s, it) { return s + Sc.num(it.budget, 0); }, 0);
      return '<section class="day-block">' +
        '<header class="day-head">' +
          '<div class="day-title"><span class="day-no">Day ' + (i + 1) + '</span><h3>' + esc(d.title) + '</h3>' +
            '<span class="day-meta">' + (d.date ? esc(Sc.fmtShortDate(d.date)) + ' ' + wk : '日期未定') + (d.city ? ' · ' + esc(d.city) : '') + '</span></div>' +
          '<div class="row-ops">' +
            (dayBudget ? '<span class="chip money-chip">' + money(dayBudget) + '</span>' : '') +
            '<button class="link-btn" data-act="edit-day" data-day="' + at(d.id) + '">改日期/标题</button>' +
            '<button class="link-btn danger-text" data-act="del-day" data-day="' + at(d.id) + '">删这天</button>' +
          '</div>' +
        '</header>' +
        items +
        '<button class="btn ghost add-item-btn" data-act="add-item" data-day="' + at(d.id) + '">＋ 添加条目</button>' +
      '</section>';
    }).join('');

    return '<div class="plan-toolbar"><div class="muted">共 ' + trip.days.length + ' 天 · ' + st.itemCount + ' 个条目 · 逐条测算 ' + money(st.plannedTotal) + '</div>' +
      '<button class="btn ghost sm" data-act="add-day">＋ 添加一天</button></div>' +
      (daysHtml || '<div class="empty"><h3>还没有行程内容</h3><p>先去「行前准备」或「AI 助手」生成一版，或者添加一天手动安排。</p></div>');
  }

  /* ---------- Tab：旅途打卡 ---------- */
  function duringSummaryHtml(st) {
    return '<div class="sum-grid">' +
      '<div><b>' + st.spotDone + '/' + st.spotTotal + '</b><span>景点打卡</span></div>' +
      '<div><b>' + st.checkedCount + '/' + st.itemCount + '</b><span>条目完成</span></div>' +
      '<div><b>' + money(st.actualRecorded) + '</b><span>已记实际花费</span></div>' +
      '<div><b class="' + (st.recordedDiff > 0 ? 'over' : st.recordedDiff < 0 ? 'under' : '') + '">' + (st.recordedDiff > 0 ? '+' : '') + money(st.recordedDiff) + '</b><span>已记部分 vs 预算</span></div>' +
      '<div><b>' + st.costFilled + '/' + st.itemCount + '</b><span>已填花费条目</span></div>' +
    '</div>';
  }

  function checkRowHtml(trip, it) {
    const c = trip.checkins[it.id] || {};
    const hasBudget = it.budget != null;
    return '<div class="check-row ' + (c.checked ? 'on' : '') + ' ' + (c.hasIssue ? 'issue' : '') + '">' +
      '<button class="chk-btn ' + (c.checked ? 'on' : '') + '" data-act="check-item" data-id="' + at(it.id) + '" aria-label="打卡" aria-pressed="' + (c.checked ? 'true' : 'false') + '">✓</button>' +
      '<div class="check-main">' +
        '<div class="check-title">' + (it.time ? '<span class="time">' + esc(it.time) + '</span>' : '') +
          '<b>' + esc(it.title) + '</b>' +
          '<span class="chip type-chip t-' + it.type + '">' + esc(Sc.ITEM_TYPES[it.type] || it.type) + '</span>' +
          (hasBudget ? '<span class="muted small">预算 ' + money(it.budget) + (it.budgetBasis ? ' · ' + esc(it.budgetBasis) : '') + '</span>' : '') +
        '</div>' +
        '<div class="check-inputs">' +
          '<label class="cost-field"><span>实际花费</span><input type="number" step="0.01" min="0" inputmode="decimal" placeholder="' + (hasBudget ? it.budget : '0') + '" data-cost="' + at(it.id) + '" value="' + (c.actualCost != null ? at(c.actualCost) : '') + '"><span class="unit">元</span></label>' +
          '<input type="text" class="note-input" data-note="' + at(it.id) + '" value="' + at(c.note || '') + '" placeholder="随手记：真实感受、排队多久、替代方案…">' +
          '<button class="issue-btn ' + (c.hasIssue ? 'on' : '') + '" data-act="issue-toggle" data-id="' + at(it.id) + '">' + (c.hasIssue ? '已标记有误' : '标记有误') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderDuring(trip, st) {
    const days = trip.days.map(function (d, i) {
      const rows = d.items.length ? d.items.map(function (it) { return checkRowHtml(trip, it); }).join('') :
        '<p class="muted day-empty">这一天还没有条目。</p>';
      return '<section class="check-day"><h3><span class="day-no">Day ' + (i + 1) + '</span>' + esc(d.title) +
        '<small>' + (d.date ? esc(Sc.fmtShortDate(d.date)) + ' ' + Sc.fmtWeekday(d.date) : '') + '</small></h3>' + rows + '</section>';
    }).join('');
    return '<div class="card during-summary" id="duringSummary">' + duringSummaryHtml(st) + '</div>' +
      '<p class="muted small during-tip">实际花费按 ' + trip.people + ' 人合计填写，留空表示还没记；只填一个人记的也行。「标记有误」的条目会带回「行前准备」复盘修正。</p>' +
      (trip.days.some(function (d) { return d.items.length; }) ? days : '<div class="empty"><h3>没有可打卡的条目</h3><p>先在「每日行程」添加安排。</p></div>');
  }

  /* ---------- Tab：复盘花费 ---------- */
  function renderAfter(trip, st) {
    const catKeys = Object.keys(st.byCat);
    const rows = catKeys.map(function (k) {
      const c = st.byCat[k];
      const diff = c.actual - c.recordedPlanned;
      return '<tr><td>' + esc(catLabel(trip, k)) + '</td><td class="num">' + money(c.planned) + '</td><td class="num">' + (c.actual ? money(c.actual) : '—') + '</td><td class="num">' + (c.recordedPlanned || c.actual ? (diff > 0 ? '+' : '') + money(diff) : '—') + '</td></tr>';
    }).join('');

    const unrecorded = [];
    trip.days.forEach(function (d) {
      d.items.forEach(function (it) {
        if (it.budget == null) return;
        const c = trip.checkins[it.id] || {};
        if (c.actualCost == null) unrecorded.push(it);
      });
    });
    const unrecHtml = unrecorded.length ?
      '<div class="unrecorded"><p class="muted">还有 ' + unrecorded.length + ' 个有预算的条目没填实际花费（复盘里按预算估算）：</p><div class="chip-row">' +
      unrecorded.slice(0, 20).map(function (it) { return '<span class="chip soft">' + esc(it.title) + ' ' + money(it.budget) + '</span>'; }).join('') +
      (unrecorded.length > 20 ? '<span class="chip soft">…</span>' : '') + '</div>' +
      '<button class="btn ghost sm" data-act="go-tab" data-tab="during">去「旅途打卡」补记</button></div>' :
      (st.itemCount ? '<p class="muted">所有带预算的条目都已填入实际花费。</p>' : '');

    const issueItems = [];
    trip.days.forEach(function (d) { d.items.forEach(function (it) { if (trip.checkins[it.id] && trip.checkins[it.id].hasIssue) issueItems.push(it); }); });
    const issuesHtml = issueItems.length ? '<section class="section"><div class="section-head"><h3>标记有误的条目</h3></div><div class="card"><ul class="issue-list">' +
      issueItems.map(function (it) { return '<li><b>' + esc(it.title) + '</b>' + (trip.checkins[it.id].note ? ' — ' + esc(trip.checkins[it.id].note) : '') + '</li>'; }).join('') +
      '</ul><p class="muted small">可以回到「每日行程」点击编辑修正，或让 AI 助手帮你改。</p></div></section>' : '';

    const estDiff = st.estimatedTotal - st.plannedTotal;
    return '<section class="card after-summary">' +
        '<div class="sum-grid big">' +
          '<div><b>' + money(st.plannedTotal) + '</b><span>逐条测算（预算口径）</span></div>' +
          '<div><b>' + money(st.actualRecorded) + '</b><span>已记实际花费（' + st.costFilled + ' 项）</span></div>' +
          '<div><b class="' + (st.recordedDiff > 0 ? 'over' : st.recordedDiff < 0 ? 'under' : '') + '">' + (st.recordedDiff > 0 ? '+' : '') + money(st.recordedDiff) + '</b><span>已记部分差额</span></div>' +
          '<div><b>' + money(st.estimatedTotal) + '</b><span>按此推算总花费</span></div>' +
        '</div>' +
        '<p class="muted small">' + (st.costFilled === 0 ? '还没有填过实际花费，下面是按预算的估算。' :
          (st.budgetTotal && estDiff > 0 ? '预估超出预算 ' + money(estDiff) + '。' : st.budgetTotal && estDiff < 0 ? '预估比预算省下 ' + money(-estDiff) + '。' : '预估与逐条测算持平。')) +
        ' 未填部分按预算估算，已填部分用实际值替换。</p>' +
      '</section>' +

      '<section class="section"><div class="section-head"><h3>分类对比</h3></div>' +
        '<div class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>分类</th><th class="num">预算</th><th class="num">已记实际</th><th class="num">差额</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="4" class="muted">暂无花费数据</td></tr>') + '</tbody></table></div>' + unrecHtml + '</div></section>' +

      issuesHtml +

      '<section class="section"><div class="section-head"><h3>收尾与导出</h3></div><div class="card">' +
        '<div class="sum-grid">' +
          '<div><b>' + st.spotDone + '/' + st.spotTotal + '</b><span>景点打卡</span></div>' +
          '<div><b>' + st.noted + '</b><span>条随手记</span></div>' +
          '<div><b>' + st.issues + '</b><span>条标记有误</span></div>' +
          '<div><b>' + st.checklistDone + '/' + st.checklistTotal + '</b><span>出发清单完成</span></div>' +
        '</div>' +
        '<div class="row export-row">' +
          '<button class="btn primary" data-act="export-md">导出 Markdown 行程单</button>' +
          '<button class="btn ghost" data-act="export-json">导出 trip.json</button>' +
          '<button class="btn ghost" data-act="print">打印 / 存为 PDF</button>' +
        '</div>' +
        '<p class="muted small">导出的 trip.json 可以导入同一工具继续编辑，也可以发给同行的人，或交给任意 AI Agent 用仓库里的 Skill 继续优化。</p>' +
      '</div></section>';
  }

  /* ---------- Tab：AI 助手 ---------- */
  function chatMsgHtml(m) {
    if (m.role === 'user') {
      return '<div class="msg me"><div class="bubble">' + esc(m.content).replace(/\n/g, '<br>') + '</div></div>';
    }
    return '<div class="msg ai"><div class="bubble">' + mdLite(m.content) + '</div></div>';
  }
  function chatWelcomeHtml(trip, cfg) {
    const empty = trip.days.every(function (d) { return !d.items.length; });
    const quicks = [];
    if (empty) quicks.push('根据这个目的地、日期和预算，帮我生成一份完整的行程（含逐条预算和交通住宿建议）');
    quicks.push('帮我看下这份行程有没有不合理的地方，给出 3 条改进建议');
    quicks.push('预算有点紧，帮我把总花费压到预算以内，并说明取舍');
    quicks.push('补全城市交通（地铁/公交/共享单车/学生票）和出发清单');
    return '<div class="chat-welcome">' +
      '<h3>让 AI 帮你做攻略</h3>' +
      '<p class="muted">AI 能看到你当前的完整行程，可以直接对话修改：加一天、换景点、压预算、补交通。每次修改都会先给你确认，不会自动覆盖。</p>' +
      '<div class="quick-list">' + quicks.map(function (q) {
        return '<button class="quick" data-act="ai-quick" data-text="' + at(q) + '">' + esc(q) + '</button>';
      }).join('') + '</div>' +
      (cfg ? '' : '<p class="muted small">发送前需要先在「设置」里配置模型 API。</p>') +
    '</div>';
  }
  function pendingCardHtml() {
    if (!App.pending || !App.trip) return '';
    const p = App.pending;
    const ps = Sc.computeStats(p);
    const cs = Sc.computeStats(App.trip);
    return '<div class="pending-card">' +
      '<div><b>AI 提交了一版行程修改</b>' +
      '<p class="muted small">' + p.days.length + ' 天 · ' + ps.itemCount + ' 个条目 · 逐条测算 ' + money(ps.plannedTotal) + '（当前 ' + money(cs.plannedTotal) + '）' +
      (p.budget.total ? ' · 预算上限 ' + money(p.budget.total) : '') + '</p></div>' +
      '<div class="row"><button class="btn primary sm" data-act="apply-ai">应用到行程</button><button class="btn ghost sm" data-act="discard-ai">忽略</button></div>' +
    '</div>';
  }
  function renderAI(trip, st) {
    const cfg = LLM.isConfigured(App.settings);
    const llm = App.settings.llm;
    let h = '';
    if (!cfg) {
      h += '<div class="notice warn"><div><b>还没有配置大模型 API</b><p class="muted">支持 DeepSeek、通义千问、Kimi、智谱、OpenAI 或任意兼容 OpenAI 的服务。Key 只保存在本机浏览器，不会上传到任何服务器。</p></div>' +
        '<button class="btn primary sm" data-act="open-settings">去配置</button></div>';
    } else {
      h += '<div class="ai-status"><span class="dot ok"></span>已配置：' + esc(llm.model) + ' <span class="muted">· ' + esc(llm.baseUrl) + '</span> <button class="link-btn" data-act="open-settings">修改</button></div>';
    }
    const msgs = trip.chat.length ? trip.chat.map(chatMsgHtml).join('') : chatWelcomeHtml(trip, cfg);
    const streamBubble = App.chatBusy ?
      '<div class="msg ai"><div class="bubble" id="chatStreaming">' + (App.chatStream ? mdLiteStream(App.chatStream) : '<span class="typing">思考中…</span>') + '</div></div>' : '';
    const errBubble = App.chatError ?
      '<div class="msg ai"><div class="bubble error">' + esc(App.chatError) +
      ' <button class="link-btn" data-act="ai-retry">重试上一条</button></div></div>' : '';

    h += '<div class="chat-wrap">' +
      '<div class="chat-scroll" id="chatScroll">' + msgs + streamBubble + errBubble + '</div>' +
      pendingCardHtml() +
      '<div class="chat-input-row">' +
        '<textarea id="aiInput" rows="2" placeholder="直接说需求，例如：帮我把预算压到 3000 以内 / Day 2 太赶了，换成轻松点的 / 补上高铁车次建议">' + esc(App.prefill) + '</textarea>' +
        (App.chatBusy ? '<button class="btn danger" data-act="ai-stop">停止</button>' : '<button class="btn primary" data-act="ai-send">发送</button>') +
      '</div>' +
      '<div class="chat-foot muted">发送时会把当前行程 JSON 与对话发给所配置的模型。AI 生成内容请自行核验，重要信息以官方渠道为准。' +
        (trip.chat.length ? ' <button class="link-btn" data-act="ai-clear">清空对话</button>' : '') +
      '</div>' +
    '</div>';
    return h;
  }

  /* ---------- 聊天逻辑 ---------- */
  function mergeCandidate(raw, base) {
    try {
      const c = Sc.normalizeTrip(raw);
      c.id = base.id;
      c.createdAt = base.createdAt || c.createdAt;
      c.chat = base.chat;
      // 打卡记录只保留本地状态，不让 AI 回包覆盖（AI 可能漏抄或编造记录）
      c.checkins = base.checkins;
      delete c.isSample;
      c.updatedAt = new Date().toISOString();
      return Sc.normalizeTrip(c);
    } catch (e) {
      return null;
    }
  }
  function updateStreamingDom() {
    const el = document.getElementById('chatStreaming');
    if (!el) return;
    el.innerHTML = App.chatStream ? mdLiteStream(App.chatStream) : '<span class="typing">思考中…</span>';
    const sc = document.getElementById('chatScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  async function sendChat(text) {
    text = String(text || '').trim();
    if (!text || App.chatBusy || !App.trip) return;
    if (!LLM.isConfigured(App.settings)) {
      App.prefill = text;
      toast('请先配置大模型 API');
      openSettingsModal();
      return;
    }
    const trip = App.trip;
    trip.chat.push({ role: 'user', content: text, ts: Date.now() });
    App.prefill = '';
    App.pending = null;
    App.chatError = '';
    App.chatStream = '';
    App.chatBusy = true;
    Store.saveTrip(trip);
    render();

    const messages = [{ role: 'system', content: Sc.buildSystemPrompt(trip) }];
    trip.chat.slice(-12).forEach(function (m) {
      if (m.role === 'user') messages.push({ role: 'user', content: m.content });
      else messages.push({ role: 'assistant', content: Sc.stripCodeBlocks(m.content) || '（已更新行程）' });
    });

    App.abort = new AbortController();
    try {
      const full = await LLM.chat(App.settings, messages, {
        signal: App.abort.signal,
        onDelta: function (delta, accum) {
          App.chatStream = accum;
          updateStreamingDom();
        },
      });
      trip.chat.push({ role: 'assistant', content: full, ts: Date.now() });
      const raw = Sc.extractTripJson(full);
      if (raw) {
        const cand = mergeCandidate(raw, trip);
        if (cand) App.pending = cand;
      }
      Store.saveTrip(trip);
    } catch (e) {
      if (e && e.name === 'AbortError') {
        if (App.chatStream) {
          trip.chat.push({ role: 'assistant', content: App.chatStream + '\n\n（已停止生成）', ts: Date.now() });
          Store.saveTrip(trip);
        }
      } else {
        App.chatError = (e && e.message) || '请求失败';
      }
    } finally {
      App.chatBusy = false;
      App.abort = null;
      App.chatStream = '';
      render();
    }
  }

  function applyPending() {
    if (!App.pending || !App.trip) return;
    const p = App.pending;
    p.chat = App.trip.chat;
    App.trip = Store.saveTrip(p);
    App.pending = null;
    toast('已应用到行程');
    render();
  }

  /* ---------- 弹窗基础 ---------- */
  function openModal(title, bodyHtml, opts) {
    opts = opts || {};
    const root = document.getElementById('modalRoot');
    root.innerHTML = '<div class="modal-backdrop" data-backdrop><div class="modal ' + (opts.wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>' + esc(title) + '</h3><button class="icon-btn" type="button" data-act="close-modal" aria-label="关闭">✕</button></div>' +
      '<div class="modal-body">' + bodyHtml + '</div></div></div>';
    const modal = $('.modal', root);
    modal.addEventListener('click', function (e) { e.stopPropagation(); });
    const backdrop = $('[data-backdrop]', root);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
    if (opts.onMount) opts.onMount(modal);
    const firstInput = $('input, textarea, select', modal);
    if (firstInput && window.matchMedia('(min-width: 760px)').matches) setTimeout(function () { firstInput.focus(); }, 30);
  }
  function closeModal(skipRender) {
    const root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
    if (!skipRender) render();
  }
  function confirmModal(text, onOk) {
    App.confirmCb = onOk;
    openModal('确认操作', '<p class="confirm-text">' + esc(text) + '</p><div class="modal-actions">' +
      '<button type="button" class="btn ghost" data-act="close-modal">取消</button>' +
      '<button type="button" class="btn danger" data-act="confirm-ok">确定</button></div>');
  }
  function field(label, inputHtml, hint) {
    return '<label class="field"><span>' + esc(label) + '</span>' + inputHtml + (hint ? '<small class="muted">' + esc(hint) + '</small>' : '') + '</label>';
  }

  /* ---------- 设置弹窗 ---------- */
  function cloudStateHtml(cloud) {
    if (!cloud.url || !cloud.anonKey) return '<span class="dot"></span>未配置云同步（当前为纯本地模式）';
    if (cloud.session) return '<span class="dot ok"></span>已登录：' + esc((cloud.session.user && cloud.session.user.email) || '') + ' · ' + esc(cloud.url);
    return '<span class="dot"></span>已填地址，尚未登录';
  }
  function openSettingsModal() {
    const st = App.settings;
    const llm = st.llm;
    const cloud = st.cloud;
    const presetOpts = LLM.PRESETS.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === llm.preset ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
    const body = '<form id="llmForm" class="settings-section" autocomplete="off">' +
        '<h4>大模型 API</h4>' +
        '<p class="muted small">用于 AI 助手生成和修改行程。兼容 OpenAI Chat Completions 协议；API Key 只保存在本机浏览器，不会发给任何第三方（除了你自己配置的模型服务）。</p>' +
        field('服务商', '<select id="setPreset">' + presetOpts + '</select>') +
        field('Base URL', '<input id="setBaseUrl" type="url" value="' + at(llm.baseUrl) + '" placeholder="https://api.deepseek.com/v1">') +
        field('模型名称', '<input id="setModel" value="' + at(llm.model) + '" placeholder="deepseek-chat">') +
        field('API Key', '<input id="setApiKey" type="password" value="' + at(llm.apiKey) + '" placeholder="sk-...">') +
        field('温度（0 更稳定，1 更多样）', '<input id="setTemp" type="number" step="0.1" min="0" max="1.5" value="' + at(llm.temperature) + '">') +
        '<div class="row"><button type="button" class="btn ghost" id="btnTestLlm">测试连接</button><button type="submit" class="btn primary">保存设置</button></div>' +
        '<div id="llmMsg" class="msg"></div>' +
      '</form>' +
      '<section class="settings-section cloud-section">' +
        '<h4>云端备份（可选 · Supabase）</h4>' +
        '<p class="muted small">不配置也能正常当本地工具用。想多设备同步，先在你的 Supabase 项目 SQL Editor 执行仓库里的 <code>supabase/schema.sql</code>，再把项目地址和 anon public key 填到这里。行级权限保证每人只能读写自己的行程。</p>' +
        field('Supabase URL', '<input id="cloudUrl" type="url" value="' + at(cloud.url) + '" placeholder="https://xxxx.supabase.co">') +
        field('Anon public key', '<input id="cloudKey" value="' + at(cloud.anonKey) + '" placeholder="eyJhbGciOi...">') +
        '<div class="cloud-state" id="cloudState">' + cloudStateHtml(cloud) + '</div>' +
        '<div id="cloudAuthFields" class="' + (cloud.session ? 'hide' : '') + '">' +
          '<div class="grid2">' +
            field('邮箱', '<input id="cloudEmail" type="email" placeholder="you@example.com">') +
            field('密码', '<input id="cloudPass" type="password" autocomplete="new-password" placeholder="至少 6 位">') +
          '</div>' +
          '<div class="row"><button type="button" class="btn ghost" id="btnCloudLogin">登录</button><button type="button" class="btn ghost" id="btnCloudSignup">注册</button></div>' +
        '</div>' +
        '<div class="row">' +
          '<button type="button" class="btn ghost" id="btnCloudPush">上传全部本地行程</button>' +
          '<button type="button" class="btn ghost" id="btnCloudPull">从云端拉取</button>' +
          '<button type="button" class="btn ghost' + (cloud.session ? '' : ' hide') + '" id="btnCloudLogout">退出登录</button>' +
        '</div>' +
        '<div id="cloudMsg" class="msg"></div>' +
      '</section>';
    openModal('设置', body, { wide: true, onMount: bindSettingsModal });
  }
  function bindSettingsModal(modal) {
    const presetSel = $('#setPreset', modal);
    const msgEl = $('#llmMsg', modal);
    const cloudMsg = $('#cloudMsg', modal);
    function setMsg(el, text, kind) { el.textContent = text; el.className = 'msg ' + (kind || ''); }
    function collectLlm() {
      const temp = Number($('#setTemp', modal).value);
      return {
        preset: presetSel.value,
        baseUrl: $('#setBaseUrl', modal).value.trim(),
        model: $('#setModel', modal).value.trim(),
        apiKey: $('#setApiKey', modal).value.trim(),
        temperature: Number.isFinite(temp) ? Math.max(0, Math.min(1.5, temp)) : 0.4,
      };
    }
    presetSel.addEventListener('change', function () {
      const p = LLM.PRESETS.filter(function (x) { return x.id === presetSel.value; })[0];
      if (p && p.id !== 'custom') {
        $('#setBaseUrl', modal).value = p.baseUrl;
        $('#setModel', modal).value = p.model;
      }
    });
    $('#llmForm', modal).addEventListener('submit', function (e) {
      e.preventDefault();
      App.settings.llm = collectLlm();
      try {
        Store.saveSettings(App.settings);
      } catch (err) {
        setMsg(msgEl, (err && err.message) || '保存设置失败', 'error');
        return;
      }
      toast('设置已保存');
      closeModal();
    });
    const btnTest = $('#btnTestLlm', modal);
    btnTest.addEventListener('click', async function () {
      const llm = collectLlm();
      if (!llm.baseUrl || !llm.model || !llm.apiKey) { setMsg(msgEl, '请先填写 Base URL、模型名称和 API Key', 'error'); return; }
      btnTest.disabled = true;
      setMsg(msgEl, '测试中…');
      try {
        const reply = await LLM.test({ llm: llm });
        setMsg(msgEl, '连接成功，模型回复：' + String(reply).slice(0, 40), 'ok');
      } catch (e) {
        setMsg(msgEl, (e && e.message) || '测试失败', 'error');
      } finally {
        btnTest.disabled = false;
      }
    });

    function collectCloud() {
      App.settings.cloud.url = $('#cloudUrl', modal).value.trim();
      App.settings.cloud.anonKey = $('#cloudKey', modal).value.trim();
      Store.saveSettings(App.settings);
      return App.settings.cloud;
    }
    function updateCloudUi() {
      $('#cloudState', modal).innerHTML = cloudStateHtml(App.settings.cloud);
      $('#cloudAuthFields', modal).classList.toggle('hide', !!App.settings.cloud.session);
      $('#btnCloudLogout', modal).classList.toggle('hide', !App.settings.cloud.session);
    }
    async function runCloudBtn(btn, fn) {
      btn.disabled = true;
      try { await fn(); } catch (e) { setMsg(cloudMsg, (e && e.message) || '操作失败', 'error'); }
      finally { btn.disabled = false; }
    }
    $('#btnCloudLogin', modal).addEventListener('click', function () {
      const btn = this;
      runCloudBtn(btn, async function () {
        const cfg = collectCloud();
        const email = $('#cloudEmail', modal).value.trim();
        const pass = $('#cloudPass', modal).value;
        if (!Store.cloud.configured(cfg)) throw new Error('请先填写 Supabase URL 和 anon key');
        if (!email || !pass) throw new Error('请填写邮箱和密码');
        setMsg(cloudMsg, '登录中…');
        const data = await Store.cloud.signIn(cfg, email, pass);
        cfg.session = Store.cloud.toSession(data);
        Store.saveSettings(App.settings);
        $('#cloudPass', modal).value = '';
        updateCloudUi();
        setMsg(cloudMsg, '登录成功：' + email, 'ok');
      });
    });
    $('#btnCloudSignup', modal).addEventListener('click', function () {
      const btn = this;
      runCloudBtn(btn, async function () {
        const cfg = collectCloud();
        const email = $('#cloudEmail', modal).value.trim();
        const pass = $('#cloudPass', modal).value;
        if (!Store.cloud.configured(cfg)) throw new Error('请先填写 Supabase URL 和 anon key');
        if (!email || pass.length < 6) throw new Error('请填写邮箱，密码至少 6 位');
        setMsg(cloudMsg, '注册中…');
        const data = await Store.cloud.signUp(cfg, email, pass);
        cfg.session = Store.cloud.toSession(data);
        Store.saveSettings(App.settings);
        $('#cloudPass', modal).value = '';
        updateCloudUi();
        setMsg(cloudMsg, '注册并登录成功：' + email, 'ok');
      });
    });
    $('#btnCloudPush', modal).addEventListener('click', function () {
      const btn = this;
      runCloudBtn(btn, async function () {
        const cfg = collectCloud();
        if (!cfg.session) throw new Error('请先登录云端账号');
        setMsg(cloudMsg, '上传中…');
        const trips = Store.listTrips();
        for (let i = 0; i < trips.length; i++) await Store.cloud.pushTrip(cfg, trips[i]);
        Store.saveSettings(App.settings);
        setMsg(cloudMsg, '已上传 ' + trips.length + ' 个行程到云端', 'ok');
      });
    });
    $('#btnCloudPull', modal).addEventListener('click', function () {
      const btn = this;
      runCloudBtn(btn, async function () {
        const cfg = collectCloud();
        if (!cfg.session) throw new Error('请先登录云端账号');
        setMsg(cloudMsg, '拉取中…');
        const rows = await Store.cloud.pullTrips(cfg);
        let n = 0;
        (rows || []).forEach(function (row) {
          if (row && row.data) {
            const t = Sc.normalizeTrip(row.data);
            if (t.id) { Store.saveTrip(t); n++; }
          }
        });
        Store.saveSettings(App.settings);
        if (App.trip) App.trip = Store.loadTrip(App.trip.id) || App.trip;
        render();
        updateCloudUi();
        setMsg(cloudMsg, '已从云端拉取 ' + n + ' 个行程（同 id 以云端版本覆盖本地）', 'ok');
      });
    });
    $('#btnCloudLogout', modal).addEventListener('click', function () {
      App.settings.cloud.session = null;
      try {
        Store.saveSettings(App.settings);
      } catch (err) {
        setMsg(cloudMsg, (err && err.message) || '保存设置失败', 'error');
        return;
      }
      updateCloudUi();
      setMsg(cloudMsg, '已退出云端登录（本地行程不受影响）');
    });
  }

  /* ---------- 新建行程 ---------- */
  function openNewTripModal() {
    const cfgOk = LLM.isConfigured(App.settings);
    const today = Sc.todayISO();
    const body = '<form id="newTripForm" autocomplete="off">' +
      '<div class="grid2">' +
        field('目的地 / 想去哪', '<input id="ntDest" placeholder="例如：西安 / 成都→乐山 / 还没想好" maxlength="60">') +
        field('出发日期', '<input id="ntStart" type="date" value="' + today + '">') +
      '</div>' +
      '<div class="grid3">' +
        field('天数', '<input id="ntDays" type="number" min="1" max="30" value="3">') +
        field('人数', '<input id="ntPeople" type="number" min="1" max="20" value="2">') +
        field('总预算（元）', '<input id="ntBudget" type="number" min="0" step="50" placeholder="如 3000">') +
      '</div>' +
      field('行程标题（可选）', '<input id="ntTitle" maxlength="60" placeholder="留空会根据目的地和天数自动生成">') +
      field('偏好与节奏（可选）', '<textarea id="ntStyle" rows="2" placeholder="例如：大学生穷游、想吃当地小吃、不想早起、喜欢博物馆和自然风光"></textarea>') +
      field('其他要求（可选）', '<textarea id="ntExtra" rows="2" placeholder="例如：从武汉出发坐高铁；同行有老人；某个地方一定要去"></textarea>') +
      '<label class="check-line"><input type="checkbox" id="ntAI"' + (cfgOk ? ' checked' : '') + '><span>创建后让 AI 生成初版攻略' + (cfgOk ? '（使用 ' + esc(App.settings.llm.model) + '）' : '（需要先在设置里配置模型）') + '</span></label>' +
      '<p class="muted small">创建后也可以随时在「AI 助手」里让 AI 从头生成或逐步完善。</p>' +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">创建行程</button></div>' +
    '</form>';
    openModal('新建行程', body, { onMount: function (modal) {
      $('#newTripForm', modal).addEventListener('submit', function (e) {
        e.preventDefault();
        const dest = $('#ntDest', modal).value.trim();
        const startDate = $('#ntStart', modal).value || Sc.todayISO();
        const dayCount = Math.max(1, Math.min(30, Number($('#ntDays', modal).value) || 3));
        const people = Math.max(1, Math.min(20, Number($('#ntPeople', modal).value) || 2));
        const budget = Math.max(0, Number($('#ntBudget', modal).value) || 0);
        const title = $('#ntTitle', modal).value.trim();
        const style = $('#ntStyle', modal).value.trim();
        const extra = $('#ntExtra', modal).value.trim();
        const useAI = $('#ntAI', modal).checked;
        if (!dest && !title) { toast('至少填一个目的地或标题'); return; }
        const trip = Store.saveTrip(Sc.blankTrip({ title: title, destination: dest, startDate: startDate, dayCount: dayCount, people: people, budget: budget }));
        if (useAI) {
          const prompt = Sc.buildGeneratePrompt({ destination: dest, startDate: startDate, dayCount: dayCount, people: people, budget: budget, style: style, extra: extra });
          sessionStorage.setItem('tl.autogen.' + trip.id, prompt);
        }
        closeModal(true);
        nav('#/trip/' + encodeURIComponent(trip.id) + '/ai');
      });
    } });
  }

  /* ---------- 行程信息 / 预算弹窗 ---------- */
  function openTripMetaModal() {
    const t = App.trip;
    const body = '<form id="metaForm" autocomplete="off">' +
      field('行程标题', '<input id="mtTitle" maxlength="80" value="' + at(t.title) + '">') +
      '<div class="grid2">' +
        field('目的地', '<input id="mtDest" maxlength="80" value="' + at(t.destination) + '">') +
        field('人数', '<input id="mtPeople" type="number" min="1" max="20" value="' + at(t.people) + '">') +
      '</div>' +
      '<div class="grid2">' +
        field('出发日期', '<input id="mtStart" type="date" value="' + at(t.startDate) + '">') +
        field('返程日期', '<input id="mtEnd" type="date" value="' + at(t.endDate) + '">', '修改起止日期不会自动增删每日行程，请到「每日行程」里增删天。') +
      '</div>' +
      field('一句话概述', '<input id="mtSummary" maxlength="120" value="' + at(t.summary) + '" placeholder="如：5 天 4 晚 · 2 人 · 预算 ¥3000">') +
      '<div class="grid2">' +
        field('预算上限（元，' + t.people + ' 人合计）', '<input id="mtBudget" type="number" min="0" step="50" value="' + (t.budget.total || '') + '">') +
        field('路线（用 → 或逗号分隔，可选）', '<input id="mtRoute" value="' + at((t.route || []).join(' → ')) + '" placeholder="西安 → 华山">') +
      '</div>' +
      field('预算说明 / 取舍备注', '<textarea id="mtBudgetNote" rows="4" placeholder="为什么这样分配、超支时可以砍哪里…">' + esc(t.budget.note || '') + '</textarea>') +
      (t.isSample ? '<label class="check-line"><input type="checkbox" id="mtKeepSample" checked><span>保留「示例」标记</span></label>' : '') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal('编辑行程信息', body, { onMount: function (modal) {
      $('#metaForm', modal).addEventListener('submit', function (e) {
        e.preventDefault();
        const trip = App.trip;
        trip.title = $('#mtTitle', modal).value.trim() || trip.title;
        trip.destination = $('#mtDest', modal).value.trim();
        trip.people = Math.max(1, Math.round(Number($('#mtPeople', modal).value) || 2));
        trip.startDate = $('#mtStart', modal).value;
        trip.endDate = $('#mtEnd', modal).value;
        trip.summary = $('#mtSummary', modal).value.trim();
        trip.budget.total = Math.max(0, Number($('#mtBudget', modal).value) || 0);
        trip.route = $('#mtRoute', modal).value.split(/→|->|,|，/).map(function (s) { return s.trim(); }).filter(Boolean);
        trip.budget.note = $('#mtBudgetNote', modal).value;
        if ($('#mtKeepSample', modal) && !$('#mtKeepSample', modal).checked) delete trip.isSample;
        persist();
        closeModal();
      });
    } });
  }

  /* ---------- 提示 / 额外预留 / 清单 ---------- */
  function openTipModal(index) {
    const trip = App.trip;
    const tip = index != null ? trip.tips[index] : { t: '', v: '' };
    const body = '<form id="tipForm">' +
      field('标题', '<input id="tipT" maxlength="30" value="' + at(tip.t) + '" placeholder="如：天气 / 装备 / 预约须知">') +
      field('内容', '<textarea id="tipV" rows="5" placeholder="写清楚具体建议；支持 <b>加粗</b>">' + esc(tip.v) + '</textarea>') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(index != null ? '编辑提示' : '添加提示', body, { onMount: function (modal) {
      $('#tipForm', modal).addEventListener('submit', function (e) {
        e.preventDefault();
        const obj = { t: $('#tipT', modal).value.trim() || '提示', v: $('#tipV', modal).value.trim() };
        if (!obj.v) { toast('内容不能为空'); return; }
        if (index != null) trip.tips[index] = obj; else trip.tips.push(obj);
        persist(); closeModal();
      });
    } });
  }
  function openExtraModal(id) {
    const trip = App.trip;
    const cur = id ? trip.budget.extra.filter(function (e) { return e.id === id; })[0] : null;
    const e = cur || { t: '', v: '', cat: 'misc', why: '' };
    const catOpts = Object.keys(trip.budget.cats).map(function (k) {
      return '<option value="' + at(k) + '"' + (k === e.cat ? ' selected' : '') + '>' + esc(trip.budget.cats[k]) + '</option>';
    }).join('');
    const body = '<form id="extraForm">' +
      '<div class="grid2">' + field('名称', '<input id="exT" maxlength="30" value="' + at(e.t) + '" placeholder="如：机动 / 伴手礼">') +
      field('金额（元，' + trip.people + ' 人合计）', '<input id="exV" type="number" min="0" step="10" value="' + at(e.v) + '">') + '</div>' +
      field('分类', '<select id="exCat">' + catOpts + '</select>') +
      field('依据 / 说明', '<textarea id="exWhy" rows="3">' + esc(e.why) + '</textarea>') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(cur ? '编辑额外预留' : '添加额外预留', body, { onMount: function (modal) {
      $('#extraForm', modal).addEventListener('submit', function (ev) {
        ev.preventDefault();
        const obj = {
          id: cur ? cur.id : Sc.uid('x'),
          t: $('#exT', modal).value.trim() || '预留',
          v: Math.max(0, Number($('#exV', modal).value) || 0),
          cat: $('#exCat', modal).value || 'misc',
          why: $('#exWhy', modal).value.trim(),
        };
        if (cur) trip.budget.extra = trip.budget.extra.map(function (x) { return x.id === cur.id ? obj : x; });
        else trip.budget.extra.push(obj);
        persist(); closeModal();
      });
    } });
  }

  /* ---------- 预订 / 交通 ---------- */
  function openBookingModal(id) {
    const trip = App.trip;
    const cur = id ? trip.bookings.filter(function (b) { return b.id === id; })[0] : null;
    const b = cur || { kind: '', title: '', note: '', links: [] };
    const body = '<form id="bookingForm">' +
      field('类型', '<input id="bkKind" list="bkKinds" maxlength="20" value="' + at(b.kind) + '" placeholder="火车票 / 门票 / 住宿 / 机票">') +
      '<datalist id="bkKinds"><option value="火车票"><option value="机票"><option value="门票"><option value="住宿"><option value="租车/包车"><option value="其他"></datalist>' +
      field('标题', '<input id="bkTitle" maxlength="80" value="' + at(b.title) + '" placeholder="如：6 段高铁二等座（2 人合计 ¥1,130）">') +
      field('备注', '<textarea id="bkNote" rows="3" placeholder="查询日期、余票情况、注意事项…">' + esc(b.note) + '</textarea>') +
      field('链接（每行一个，格式：名称 | https://...）', '<textarea id="bkLinks" rows="3" placeholder="打开 12306 购票 | https://www.12306.cn">' + esc(linksToText(b.links)) + '</textarea>') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(cur ? '编辑要买要订' : '添加要买要订', body, { onMount: function (modal) {
      $('#bookingForm', modal).addEventListener('submit', function (ev) {
        ev.preventDefault();
        const obj = {
          id: cur ? cur.id : Sc.uid('bk'),
          kind: $('#bkKind', modal).value.trim() || '预订',
          title: $('#bkTitle', modal).value.trim(),
          note: $('#bkNote', modal).value.trim(),
          links: parseLinks($('#bkLinks', modal).value),
        };
        if (!obj.title && !obj.note) { toast('至少填标题或备注'); return; }
        if (cur) trip.bookings = trip.bookings.map(function (x) { return x.id === cur.id ? obj : x; });
        else trip.bookings.push(obj);
        persist(); closeModal();
      });
    } });
  }
  function openTransitModal(index) {
    const trip = App.trip;
    const cur = index != null ? trip.transit[index] : null;
    const c = cur || { city: '', metro: '', metroFare: '', bus: '', bike: '', taxi: '', student: '', logic: '', src: '' };
    const body = '<form id="transitForm">' +
      '<div class="grid2">' +
        field('城市', '<input id="trCity" maxlength="30" value="' + at(c.city) + '" placeholder="南昌">') +
        field('来源 / 核验日期', '<input id="trSrc" maxlength="60" value="' + at(c.src) + '" placeholder="高德 / 官网 · 2026-12-05">') +
      '</div>' +
      field('地铁', '<input id="trMetro" value="' + at(c.metro) + '" placeholder="有 · 1/2/3 号线 / 没有地铁">') +
      field('地铁票价', '<input id="trMetroFare" value="' + at(c.metroFare) + '" placeholder="¥2 起，跨区 4-6 元">') +
      '<div class="grid2">' +
        field('公交', '<input id="trBus" value="' + at(c.bus) + '" placeholder="¥1-2，扫码可乘">') +
        field('共享单车', '<input id="trBike" value="' + at(c.bike) + '" placeholder="哈啰 / 美团 / 青桔">') +
        field('打车', '<input id="trTaxi" value="' + at(c.taxi) + '" placeholder="起步 ¥10 / 3km">') +
        field('学生票政策', '<input id="trStudent" value="' + at(c.student) + '" placeholder="有无优惠、适用人群">') +
      '</div>' +
      field('住哪里的建议', '<textarea id="trLogic" rows="2" placeholder="例如：地铁沿线即可，不必住景区旁">' + esc(c.logic) + '</textarea>') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(cur ? '编辑城市交通' : '添加城市交通', body, { onMount: function (modal) {
      $('#transitForm', modal).addEventListener('submit', function (ev) {
        ev.preventDefault();
        const obj = {
          city: $('#trCity', modal).value.trim(),
          metro: $('#trMetro', modal).value.trim(),
          metroFare: $('#trMetroFare', modal).value.trim(),
          bus: $('#trBus', modal).value.trim(),
          bike: $('#trBike', modal).value.trim(),
          taxi: $('#trTaxi', modal).value.trim(),
          student: $('#trStudent', modal).value.trim(),
          logic: $('#trLogic', modal).value.trim(),
          src: $('#trSrc', modal).value.trim(),
        };
        if (!obj.city) { toast('请填写城市'); return; }
        if (cur) trip.transit[index] = obj; else trip.transit.push(obj);
        persist(); closeModal();
      });
    } });
  }

  /* ---------- 每日行程编辑 ---------- */
  function openDayModal(dayId) {
    const trip = App.trip;
    const cur = dayId ? trip.days.filter(function (d) { return d.id === dayId; })[0] : null;
    const last = trip.days[trip.days.length - 1];
    const defaultDate = trip.endDate || (last && last.date ? Sc.addDays(last.date, 1) : trip.startDate) || Sc.todayISO();
    const d = cur || { title: '', date: defaultDate, city: '' };
    const body = '<form id="dayForm">' +
      field('标题 / 主题', '<input id="dayTitle" maxlength="60" value="' + at(d.title) + '" placeholder="如：武汉 → 南昌 / 西安城墙与回民街">') +
      '<div class="grid2">' +
        field('日期', '<input id="dayDate" type="date" value="' + at(d.date) + '">') +
        field('主要城市（可选）', '<input id="dayCity" maxlength="30" value="' + at(d.city) + '" placeholder="南昌">') +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(cur ? '编辑这一天' : '添加一天', body, { onMount: function (modal) {
      $('#dayForm', modal).addEventListener('submit', function (ev) {
        ev.preventDefault();
        const title = $('#dayTitle', modal).value.trim();
        const date = $('#dayDate', modal).value;
        const city = $('#dayCity', modal).value.trim();
        if (cur) {
          cur.title = title || cur.title;
          cur.date = date;
          cur.city = city;
        } else {
          trip.days.push({ id: Sc.uid('d'), title: title || ('Day ' + (trip.days.length + 1)), date: date, city: city, items: [] });
          if (date && (!trip.endDate || date > trip.endDate)) trip.endDate = date;
        }
        persist(); closeModal();
      });
    } });
  }

  function openItemModal(dayId, itemId) {
    const trip = App.trip;
    const day = trip.days.filter(function (d) { return d.id === dayId; })[0];
    if (!day) return;
    const cur = itemId ? day.items.filter(function (it) { return it.id === itemId; })[0] : null;
    const it = cur || { type: 'spot', time: '', title: '', desc: '', nav: '', city: day.city || '', tags: [], tips: [], picks: [], links: [] };
    const typeOpts = Sc.TYPE_ORDER.map(function (k) {
      return '<option value="' + k + '"' + (k === it.type ? ' selected' : '') + '>' + Sc.ITEM_TYPES[k] + '</option>';
    }).join('');
    const catOpts = Object.keys(trip.budget.cats).map(function (k) {
      return '<option value="' + at(k) + '"' + (k === (it.costCat || 'misc') ? ' selected' : '') + '>' + esc(trip.budget.cats[k]) + '</option>';
    }).join('');
    const body = '<form id="itemForm" autocomplete="off">' +
      '<div class="grid3">' +
        field('类型', '<select id="itType">' + typeOpts + '</select>') +
        field('时间', '<input id="itTime" value="' + at(it.time) + '" placeholder="09:00-11:00 或 上午">') +
        field('城市', '<input id="itCity" value="' + at(it.city) + '" placeholder="南昌">') +
      '</div>' +
      field('标题 *', '<input id="itTitle" maxlength="80" value="' + at(it.title) + '" placeholder="如：滕王阁（日落 + 夜景）">') +
      field('说明', '<textarea id="itDesc" rows="3" placeholder="玩法、注意事项、交通方式；支持 <b>加粗</b>">' + esc(it.desc) + '</textarea>') +
      '<div class="grid2">' +
        field('预算（元，' + trip.people + ' 人合计）', '<input id="itBudget" type="number" min="0" step="1" value="' + (it.budget != null ? at(it.budget) : '') + '" placeholder="留空表示免费/无花费">') +
        field('预算分类', '<select id="itCat">' + catOpts + '</select>') +
      '</div>' +
      field('预算依据', '<input id="itBasis" maxlength="100" value="' + at(it.budgetBasis) + '" placeholder="如：门票 ¥50 × 2 人">') +
      '<div class="grid2">' +
        field('地图搜索词（可选）', '<input id="itNav" maxlength="60" value="' + at(it.nav) + '" placeholder="高德地图里搜什么">') +
        field('标签（逗号分隔）', '<input id="itTags" value="' + at((it.tags || []).join('，')) + '" placeholder="已核验，需核验">') +
      '</div>' +
      field('备选 / 餐厅（每行：名称 | 地址 | 价格 | 理由）', '<textarea id="itPicks" rows="3" placeholder="小罗子汤店 | 棉花街24号 | ¥13 | 拌粉+瓦罐汤">' + esc(picksToText(it.picks)) + '</textarea>') +
      field('提示（每行一条）', '<textarea id="itTips" rows="2" placeholder="冬季关闭，提前在官方小程序购票">' + esc((it.tips || []).join('\n')) + '</textarea>') +
      field('链接（每行：名称 | https://...）', '<textarea id="itLinks" rows="2">' + esc(linksToText(it.links)) + '</textarea>') +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-act="close-modal">取消</button><button type="submit" class="btn primary">保存</button></div>' +
    '</form>';
    openModal(cur ? '编辑条目' : '添加条目', body, { wide: true, onMount: function (modal) {
      $('#itemForm', modal).addEventListener('submit', function (ev) {
        ev.preventDefault();
        const raw = {
          id: cur ? cur.id : Sc.uid('i'),
          type: $('#itType', modal).value,
          time: $('#itTime', modal).value.trim(),
          city: $('#itCity', modal).value.trim(),
          title: $('#itTitle', modal).value.trim(),
          desc: $('#itDesc', modal).value.trim(),
          nav: $('#itNav', modal).value.trim(),
          tags: $('#itTags', modal).value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean),
          tips: splitLines($('#itTips', modal).value),
          picks: parsePicks($('#itPicks', modal).value),
          links: parseLinks($('#itLinks', modal).value),
          costCat: $('#itCat', modal).value,
          budgetBasis: $('#itBasis', modal).value.trim(),
        };
        const bv = $('#itBudget', modal).value.trim();
        if (bv !== '') {
          const bn = Number(bv);
          if (Number.isFinite(bn)) raw.budget = bn;
        }
        if (!raw.title) { toast('请填写标题'); return; }
        const item = Sc.normalizeItem(raw);
        if (cur) {
          const idx = day.items.findIndex(function (x) { return x.id === cur.id; });
          if (idx >= 0) day.items[idx] = item;
        } else {
          day.items.push(item);
        }
        persist(); closeModal();
      });
    } });
  }

  /* ---------- 事件处理 ---------- */
  function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const trip = App.trip;

    switch (act) {
      case 'open-settings': openSettingsModal(); break;
      case 'new-trip': openNewTripModal(); break;
      case 'import-json': { const f = document.getElementById('importFile'); if (f) f.click(); break; }
      case 'load-sample': {
        if (window.TRAVEL_LOOP_SAMPLE) {
          const t = Store.importTrip(JSON.stringify(window.TRAVEL_LOOP_SAMPLE));
          toast('已载入示例行程');
          render();
        }
        break;
      }
      case 'open-trip': nav('#/trip/' + encodeURIComponent(el.dataset.id) + '/overview'); break;
      case 'dup-trip': {
        const copy = Store.duplicateTrip(el.dataset.id);
        if (copy) { toast('已复制行程'); render(); }
        break;
      }
      case 'del-trip': {
        const id = el.dataset.id;
        const t = Store.loadTrip(id);
        confirmModal('删除行程「' + (t ? t.title : id) + '」？只删除本机数据，已导出的文件不受影响。', function () {
          Store.deleteTrip(id);
          toast('已删除');
          render();
        });
        break;
      }
      case 'export-trip': {
        const t = Store.loadTrip(el.dataset.id);
        if (t) download(safeFilename(t.title) + '.trip.json', JSON.stringify(t, null, 2));
        break;
      }
      case 'back': flushSave(); nav('#/'); break;
      case 'go-tab': flushSave(); nav('#/trip/' + encodeURIComponent(trip.id) + '/' + el.dataset.tab); break;
      case 'edit-trip': openTripMetaModal(); break;
      case 'export-json': flushSave(); download(safeFilename(trip.title) + '.trip.json', JSON.stringify(trip, null, 2)); toast('已导出 JSON'); break;
      case 'export-md': flushSave(); download(safeFilename(trip.title) + '.md', Sc.tripToMarkdown(trip), 'text/markdown;charset=utf-8'); toast('已导出 Markdown'); break;
      case 'print': window.print(); break;

      case 'add-tip': openTipModal(null); break;
      case 'edit-tip': openTipModal(Number(el.dataset.i)); break;
      case 'del-tip': confirmModal('删除这条提示？', function () { trip.tips.splice(Number(el.dataset.i), 1); persist(); closeModal(true); render(); }); break;
      case 'add-extra': openExtraModal(null); break;
      case 'edit-extra': openExtraModal(el.dataset.id); break;
      case 'del-extra': confirmModal('删除这项额外预留？', function () { trip.budget.extra = trip.budget.extra.filter(function (x) { return x.id !== el.dataset.id; }); persist(); closeModal(true); render(); }); break;
      case 'add-booking': openBookingModal(null); break;
      case 'edit-booking': openBookingModal(el.dataset.id); break;
      case 'del-booking': confirmModal('删除这条预订？', function () { trip.bookings = trip.bookings.filter(function (x) { return x.id !== el.dataset.id; }); persist(); closeModal(true); render(); }); break;
      case 'add-transit': openTransitModal(null); break;
      case 'edit-transit': openTransitModal(Number(el.dataset.i)); break;
      case 'del-transit': confirmModal('删除这个城市的交通信息？', function () { trip.transit.splice(Number(el.dataset.i), 1); persist(); closeModal(true); render(); }); break;
      case 'del-checklist': {
        const cid = el.dataset.cid;
        trip.checklist = trip.checklist.filter(function (c) { return c.id !== cid; });
        delete trip.checkins['chk:' + cid];
        persist(); render();
        break;
      }
      case 'chk-toggle': {
        const key = 'chk:' + el.dataset.cid;
        patchCheckin(key, { checked: !(trip.checkins[key] && trip.checkins[key].checked) });
        persist(); render();
        break;
      }
      case 'add-day': openDayModal(null); break;
      case 'edit-day': openDayModal(el.dataset.day); break;
      case 'del-day': {
        const dayId = el.dataset.day;
        const day = trip.days.filter(function (d) { return d.id === dayId; })[0];
        confirmModal('删除「' + (day ? day.title : dayId) + '」这一天的全部条目？', function () {
          trip.days = trip.days.filter(function (d) { return d.id !== dayId; });
          persist(); closeModal(true); render();
        });
        break;
      }
      case 'add-item': openItemModal(el.dataset.day, null); break;
      case 'edit-item': openItemModal(el.dataset.day, el.dataset.item); break;
      case 'del-item': {
        const dayId = el.dataset.day, itemId = el.dataset.item;
        confirmModal('删除这个条目？对应的打卡与花费记录也会一并删除。', function () {
          const day = trip.days.filter(function (d) { return d.id === dayId; })[0];
          if (day) day.items = day.items.filter(function (x) { return x.id !== itemId; });
          delete trip.checkins[itemId];
          persist(); closeModal(true); render();
        });
        break;
      }
      case 'move-item': {
        const day = trip.days.filter(function (d) { return d.id === el.dataset.day; })[0];
        if (!day) break;
        const idx = day.items.findIndex(function (x) { return x.id === el.dataset.item; });
        const dir = Number(el.dataset.dir);
        const to = idx + dir;
        if (idx < 0 || to < 0 || to >= day.items.length) break;
        const tmp = day.items[idx]; day.items[idx] = day.items[to]; day.items[to] = tmp;
        persist(); render();
        break;
      }
      case 'check-item': {
        const id = el.dataset.id;
        patchCheckin(id, { checked: !checkinOf(id).checked });
        persist(); render();
        break;
      }
      case 'issue-toggle': {
        const id = el.dataset.id;
        patchCheckin(id, { hasIssue: !checkinOf(id).hasIssue });
        persist(); render();
        break;
      }

      case 'ai-quick': {
        const input = document.getElementById('aiInput');
        if (input) { input.value = el.dataset.text || ''; input.focus(); }
        break;
      }
      case 'ai-send': {
        const input = document.getElementById('aiInput');
        if (input) sendChat(input.value);
        break;
      }
      case 'ai-stop': if (App.abort) App.abort.abort(); break;
      case 'ai-clear': {
        if (App.chatBusy) { toast('正在生成中，先停止再清空'); break; }
        confirmModal('清空当前行程的对话记录？（不会影响行程内容）', function () {
          App.trip.chat = []; App.pending = null; App.chatError = '';
          persist(); closeModal(true); render();
        });
        break;
      }
      case 'ai-retry': {
        if (App.chatBusy) break;
        const chat = App.trip.chat;
        let last = null;
        for (let i = chat.length - 1; i >= 0; i--) { if (chat[i].role === 'user') { last = chat[i]; chat.splice(i, 1); break; } }
        App.chatError = '';
        if (last) sendChat(last.content); else render();
        break;
      }
      case 'apply-ai': applyPending(); break;
      case 'discard-ai': App.pending = null; render(); break;

      case 'close-modal': closeModal(); break;
      case 'confirm-ok': {
        const cb = App.confirmCb;
        App.confirmCb = null;
        closeModal(true);
        if (cb) cb();
        break;
      }
      default: break;
    }
  }

  function onSubmit(e) {
    const form = e.target;
    if (!form || !form.dataset || !form.dataset.form) return;
    if (form.dataset.form === 'add-checklist') {
      e.preventDefault();
      const input = form.querySelector('input[name="text"]');
      const text = input ? input.value.trim() : '';
      if (!text) return;
      App.trip.checklist.push({ id: Sc.uid('c'), t: text });
      persist();
      render();
    }
  }

  function onChange(e) {
    const t = e.target;
    if (t.id === 'importFile') {
      const file = t.files && t.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const trip = Store.importTrip(String(reader.result || ''));
          toast('已导入：' + trip.title);
          nav('#/trip/' + encodeURIComponent(trip.id) + '/overview');
        } catch (err) {
          toast((err && err.message) || '导入失败');
        }
      };
      reader.readAsText(file);
      t.value = '';
    }
  }

  function onInput(e) {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.id === 'aiInput') {
      t.style.height = 'auto';
      t.style.height = Math.min(160, t.scrollHeight) + 'px';
      return;
    }
    if (!App.trip) return;
    if (t.dataset.cost !== undefined) {
      const id = t.dataset.cost;
      const raw = t.value.trim();
      const v = raw === '' ? null : Number(raw);
      patchCheckin(id, { actualCost: Number.isFinite(v) ? v : null });
      scheduleSave();
      const sum = document.getElementById('duringSummary');
      if (sum) sum.innerHTML = duringSummaryHtml(Sc.computeStats(App.trip));
    } else if (t.dataset.note !== undefined) {
      patchCheckin(t.dataset.note, { note: t.value });
      scheduleSave();
    }
  }

  function onKeydown(e) {
    const t = e.target;
    if (t && t.id === 'aiInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!App.chatBusy) sendChat(t.value);
    }
  }

  /* ---------- 启动 ---------- */
  function init() {
    Store.seedSample();
    App.settings = Store.loadSettings();
    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKeydown);
    // 手机切后台 / 关闭页面前立即落盘，避免 450ms 防抖窗口内丢最后一次输入
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushSave();
    });
    syncRoute();
    render();

    // 新建行程后若选择了 AI 生成，进入 AI 助手页时自动发送
    if (App.route.view === 'trip' && App.route.tab === 'ai' && App.trip) {
      const key = 'tl.autogen.' + App.trip.id;
      const prompt = sessionStorage.getItem(key);
      if (prompt) {
        sessionStorage.removeItem(key);
        App.prefill = prompt;
        if (LLM.isConfigured(App.settings)) {
          render();
          setTimeout(function () { sendChat(prompt); }, 80);
        } else {
          render();
          toast('已填好生成需求，请先到「设置」配置模型 API，然后点发送');
        }
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
