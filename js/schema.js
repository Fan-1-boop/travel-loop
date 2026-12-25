/* ============================================================
   Travel Loop · 数据模型与工具
   trip.json 标准（schema: 1）与规范化、预算计算、导入导出
   ============================================================ */
window.TL = window.TL || {};

(function (TL) {
  'use strict';

  const ITEM_TYPES = {
    spot: '景点',
    food: '餐饮',
    transit: '交通',
    hotel: '住宿',
    note: '提示',
  };
  const TYPE_ORDER = ['spot', 'food', 'transit', 'hotel', 'note'];

  const CORE_CATS = {
    rail: '城际交通',
    local: '市内交通',
    ticket: '门票 / 索道',
    food: '餐饮',
    stay: '住宿',
    misc: '机动 / 其他',
  };

  /* ---------- 基础工具 ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function str(v) {
    if (v == null) return '';
    return String(v);
  }
  function num(v, fallback) {
    if (v === '' || v == null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function arr(v) {
    return Array.isArray(v) ? v : [];
  }
  function esc(v) {
    return str(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function escAttr(v) { return esc(v); }

  /* 允许有限的排版标签（<b> <br>）保留，其余转义 */
  function rich(v) {
    return esc(v)
      .replace(/&lt;(\/?)(b|strong|br|em|i)\s*\/?&gt;/gi, function (m, slash, tag) {
        tag = tag.toLowerCase();
        if (tag === 'br') return '<br>';
        if (tag === 'b' || tag === 'strong') return slash ? '</b>' : '<b>';
        return slash ? '</i>' : '<i>';
      });
  }

  function parseMoney(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const m = str(v).replace(/[,，\s¥￥元]/g, '');
    if (m === '') return null;
    const n = Number(m);
    return Number.isFinite(n) ? n : null;
  }

  function fmtMoney(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Math.round(Number(n) * 100) / 100;
    const neg = v < 0;
    const abs = Math.abs(v);
    const s = abs % 1 === 0 ? String(abs) : abs.toFixed(2);
    const [i, d] = s.split('.');
    const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-¥' : '¥') + grouped + (d ? '.' + d : '');
  }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(s));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  function addDays(iso, n) {
    const d = parseISO(iso);
    if (!d) return '';
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function diffDays(startISO, endISO) {
    const a = parseISO(startISO), b = parseISO(endISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000) + 1;
  }

  const WK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function fmtDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
    if (!m) return str(iso);
    const d = parseISO(iso);
    return `${Number(m[2])}月${Number(m[3])}日 ${WK[d.getDay()]}`;
  }
  function fmtShortDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
    if (!m) return '';
    return `${Number(m[2])}/${Number(m[3])}`;
  }
  function fmtDateRange(start, end) {
    if (!start && !end) return '日期待定';
    if (start && !end) return fmtDate(start) + ' 出发';
    if (!start && end) return '至 ' + fmtDate(end);
    return fmtDate(start) + ' — ' + fmtDate(end) + ' · ' + diffDays(start, end) + ' 天';
  }

  function amapUrl(keyword, city) {
    const kw = str(keyword).trim();
    if (!kw) return '';
    return 'https://uri.amap.com/search?keyword=' + encodeURIComponent(kw) + (city ? '&city=' + encodeURIComponent(city) : '');
  }

  function timeAgo(ts) {
    if (!ts) return '';
    const t = typeof ts === 'number' ? ts : new Date(ts).getTime();
    if (!Number.isFinite(t)) return '';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    const d = new Date(t);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /* ---------- 规范化 ---------- */
  function cleanId(v) {
    return str(v).replace(/[^\w\-:.]+/g, '_').slice(0, 80);
  }

  function normalizePicks(list) {
    return arr(list).map(function (p) {
      return {
        name: str(p && p.name),
        addr: str(p && p.addr),
        cost: str(p && p.cost),
        why: str(p && p.why),
        nav: str(p && p.nav),
        city: str(p && p.city),
      };
    }).filter(function (p) { return p.name; });
  }

  /* 链接协议白名单：仅允许 http(s) 与 mailto，避免 javascript:/data: 等注入 */
  function safeUrl(u) {
    const s = str(u).trim();
    if (!s) return '';
    if (/[\u0000-\u001f\u007f]/.test(s)) return '';
    return /^(https?:\/\/|mailto:)/i.test(s) ? s : '';
  }

  function normalizeLinks(list) {
    return arr(list).map(function (l) {
      if (!l) return null;
      const t = str(l.t || l.title || l.name);
      const u = safeUrl(l.u != null ? l.u : l.url);
      if (!t && !u) return null;
      if (!u) return null;
      return { t: t || u, u: u };
    }).filter(Boolean).slice(0, 12);
  }

  function normalizeItem(raw) {
    const it = raw && typeof raw === 'object' ? raw : {};
    const type = ITEM_TYPES[it.type] ? it.type : 'spot';
    const out = {
      id: cleanId(it.id) || uid('i'),
      time: str(it.time),
      type: type,
      title: str(it.title) || '未命名条目',
      desc: str(it.desc),
      nav: str(it.nav),
      city: str(it.city),
      tags: arr(it.tags).map(str).filter(Boolean).slice(0, 6),
      tips: arr(it.tips).map(str).filter(Boolean).slice(0, 8),
      links: normalizeLinks(it.links),
      picks: normalizePicks(it.picks),
    };
    const budget = parseMoney(it.budget);
    if (budget != null) {
      out.budget = budget;
      out.costCat = str(it.costCat) || 'misc';
      out.budgetBasis = str(it.budgetBasis || it.budget_basis);
    }
    return out;
  }

  function normalizeDay(raw, index) {
    const d = raw && typeof raw === 'object' ? raw : {};
    const items = arr(d.items).map(normalizeItem);
    const seen = {};
    items.forEach(function (it) {
      if (seen[it.id]) it.id = uid('i');
      seen[it.id] = true;
    });
    return {
      id: cleanId(d.id) || ('d' + (index + 1)),
      title: str(d.title || d.city || ('Day ' + (index + 1))),
      date: str(d.date ? d.date.slice(0, 10) : ''),
      city: str(d.city),
      items: items,
    };
  }

  function normalizeCheckins(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (id) {
      const r = raw[id] || {};
      const cost = r.actualCost;
      out[id] = {
        checked: !!r.checked,
        note: str(r.note),
        actualCost: cost === '' || cost == null || !Number.isFinite(Number(cost)) ? null : Number(cost),
        hasIssue: !!r.hasIssue,
        updatedAt: str(r.updatedAt),
      };
    });
    return out;
  }

  function normalizeChat(raw) {
    return arr(raw).filter(function (m) {
      return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
    }).slice(-200).map(function (m) {
      return { role: m.role, content: m.content.slice(0, 20000), ts: m.ts || Date.now() };
    });
  }

  function normalizeTrip(raw) {
    const t = raw && typeof raw === 'object' ? raw : {};
    const now = new Date().toISOString();
    const b = t.budget && typeof t.budget === 'object' ? t.budget : {};
    const cats = Object.assign({}, CORE_CATS, b.cats && typeof b.cats === 'object' ? b.cats : {});
    const days = arr(t.days).map(normalizeDay);
    // 条目 id 全局唯一：跨天重复的 id 会让打卡记录串台
    const itemSeen = {};
    days.forEach(function (d) {
      d.items.forEach(function (it) {
        while (itemSeen[it.id]) it.id = uid('i');
        itemSeen[it.id] = true;
      });
    });
    const checklistSeen = {};
    const checklist = arr(t.checklist).map(function (c) {
      const id = cleanId(c && c.id) || uid('c');
      return { id: checklistSeen[id] ? uid('c') : id, t: str(c && (c.t != null ? c.t : c)) };
    }).filter(function (c) { return c.t; });

    const trip = {
      schema: 1,
      id: cleanId(t.id) || uid('tr'),
      title: str(t.title).trim() || '未命名行程',
      destination: str(t.destination).trim(),
      people: Math.max(1, Math.round(num(t.people, 2)) || 2),
      startDate: str(t.startDate).slice(0, 10),
      endDate: str(t.endDate).slice(0, 10),
      summary: str(t.summary),
      route: arr(t.route).map(str).filter(Boolean),
      tips: arr(t.tips).filter(function (x) { return x && x.v; }).map(function (x) {
        return { t: str(x.t) || '提示', v: str(x.v) };
      }),
      budget: {
        total: Math.max(0, num(b.total, 0)),
        currency: 'CNY',
        cats: cats,
        extra: arr(b.extra).map(function (e) {
          return { id: cleanId(e && e.id) || uid('x'), t: str(e && e.t) || '预留', v: Math.max(0, num(e && e.v, 0)), cat: str(e && e.cat) || 'misc', why: str(e && e.why) };
        }),
        note: str(b.note),
      },
      bookings: arr(t.bookings).map(function (bk) {
        return {
          id: cleanId(bk && bk.id) || uid('bk'),
          kind: str(bk && bk.kind) || '预订',
          title: str(bk && bk.title),
          note: str(bk && bk.note),
          links: normalizeLinks(bk && bk.links),
        };
      }).filter(function (bk) { return bk.title || bk.note; }),
      transit: arr(t.transit).map(function (c) {
        return {
          city: str(c && c.city),
          metro: str(c && c.metro),
          metroFare: str(c && c.metroFare),
          bus: str(c && c.bus),
          bike: str(c && c.bike),
          taxi: str(c && c.taxi),
          student: str(c && c.student),
          logic: str(c && (c.logic || c.hotelLogic)),
          src: str(c && c.src),
        };
      }).filter(function (c) { return c.city; }),
      transitNote: str(t.transitNote),
      checklist: checklist,
      days: days,
      checkins: normalizeCheckins(t.checkins),
      chat: normalizeChat(t.chat),
      createdAt: str(t.createdAt) || now,
      updatedAt: str(t.updatedAt) || now,
    };
    if (t.isSample) trip.isSample = true;
    // 丢弃已不存在条目的打卡记录
    const ids = {};
    trip.days.forEach(function (d) { d.items.forEach(function (it) { ids[it.id] = true; }); });
    Object.keys(trip.checkins).forEach(function (id) {
      if (id.indexOf('chk:') === 0) return;
      if (!ids[id]) delete trip.checkins[id];
    });
    return trip;
  }

  function blankTrip(meta) {
    meta = meta || {};
    const start = str(meta.startDate) || todayISO();
    const count = Math.max(1, Math.min(30, Math.round(num(meta.dayCount, 3)) || 3));
    const end = str(meta.endDate) || addDays(start, count - 1);
    const n = Math.max(count, diffDays(start, end));
    const days = [];
    for (let i = 0; i < n; i++) {
      days.push({ id: 'd' + (i + 1), title: 'Day ' + (i + 1), date: addDays(start, i), city: '', items: [] });
    }
    const dest = str(meta.destination).trim();
    return normalizeTrip({
      id: uid('tr'),
      title: str(meta.title).trim() || (dest ? dest + ' ' + n + ' 日行程' : '未命名行程'),
      destination: dest,
      people: num(meta.people, 2),
      startDate: start,
      endDate: end,
      summary: '',
      route: dest ? dest.split(/[\/、，,→>-]+/).map(function (s) { return s.trim(); }).filter(Boolean) : [],
      budget: { total: num(meta.budget, 0), extra: [], note: '' },
      days: days,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  /* ---------- 统计 ---------- */
  function computeStats(trip) {
    let plannedItems = 0, actualRecorded = 0, recordedPlanned = 0, missingPlanned = 0;
    let itemCount = 0, spotTotal = 0, spotDone = 0, checkedCount = 0, noted = 0, issues = 0, costFilled = 0;
    const byCat = {};
    function catOf(k) { return k || 'misc'; }
    function ensureCat(k) {
      k = catOf(k);
      if (!byCat[k]) byCat[k] = { planned: 0, actual: 0, recordedPlanned: 0, items: 0 };
      return byCat[k];
    }
    trip.days.forEach(function (d) {
      d.items.forEach(function (it) {
        itemCount++;
        const b = num(it.budget, 0);
        plannedItems += b;
        const cat = ensureCat(it.costCat);
        cat.planned += b;
        cat.items++;
        if (it.type === 'spot') spotTotal++;
        const st = trip.checkins[it.id] || {};
        if (st.checked) { checkedCount++; if (it.type === 'spot') spotDone++; }
        if (st.note && st.note.trim()) noted++;
        if (st.hasIssue) issues++;
        const hasActual = st.actualCost !== null && st.actualCost !== undefined && Number.isFinite(Number(st.actualCost));
        if (hasActual) {
          costFilled++;
          actualRecorded += Number(st.actualCost);
          recordedPlanned += b;
          cat.actual += Number(st.actualCost);
          cat.recordedPlanned += b;
        } else {
          missingPlanned += b;
        }
      });
    });
    let extrasTotal = 0;
    (trip.budget.extra || []).forEach(function (e) {
      const v = num(e.v, 0);
      extrasTotal += v;
      ensureCat(e.cat).planned += v;
    });
    const plannedTotal = plannedItems + extrasTotal;
    const budgetTotal = num(trip.budget.total, 0);
    const plannedRemaining = plannedTotal - recordedPlanned;
    const estimatedTotal = actualRecorded + plannedRemaining;
    const checklistTotal = (trip.checklist || []).length;
    const checklistDone = (trip.checklist || []).filter(function (c) { return trip.checkins['chk:' + c.id] && trip.checkins['chk:' + c.id].checked; }).length;
    return {
      plannedItems: plannedItems,
      extrasTotal: extrasTotal,
      plannedTotal: plannedTotal,
      budgetTotal: budgetTotal,
      budgetDelta: plannedTotal - budgetTotal,
      actualRecorded: actualRecorded,
      recordedPlanned: recordedPlanned,
      recordedDiff: actualRecorded - recordedPlanned,
      missingPlanned: missingPlanned,
      plannedRemaining: plannedRemaining,
      estimatedTotal: estimatedTotal,
      itemCount: itemCount,
      costFilled: costFilled,
      spotTotal: spotTotal,
      spotDone: spotDone,
      checkedCount: checkedCount,
      noted: noted,
      issues: issues,
      checklistTotal: checklistTotal,
      checklistDone: checklistDone,
      byCat: byCat,
    };
  }

  function summarizeTrip(trip) {
    const s = computeStats(trip);
    return {
      days: trip.days.length,
      items: s.itemCount,
      plannedTotal: s.plannedTotal,
      budgetTotal: s.budgetTotal,
      title: trip.title,
    };
  }

  /* ---------- 导出 ---------- */
  function tripToMarkdown(trip) {
    const s = computeStats(trip);
    const lines = [];
    lines.push('# ' + trip.title);
    lines.push('');
    const meta = [];
    if (trip.destination) meta.push('目的地：' + trip.destination);
    if (trip.startDate || trip.endDate) meta.push('日期：' + fmtDateRange(trip.startDate, trip.endDate));
    meta.push('人数：' + trip.people + ' 人');
    meta.push('预算：' + (s.budgetTotal ? fmtMoney(s.budgetTotal) : '未设') + '（逐条测算 ' + fmtMoney(s.plannedTotal) + '）');
    lines.push('> ' + meta.join(' · '));
    if (trip.summary) { lines.push(''); lines.push(trip.summary); }
    lines.push('');

    (trip.tips || []).forEach(function (tip) {
      lines.push('## ' + tip.t);
      lines.push('');
      lines.push(tip.v);
      lines.push('');
    });

    lines.push('## 行程');
    lines.push('');
    trip.days.forEach(function (d, i) {
      const head = '### Day ' + (i + 1) + (d.title && d.title !== 'Day ' + (i + 1) ? ' · ' + d.title : '') + (d.date ? '（' + fmtShortDate(d.date) + ' ' + WK[(parseISO(d.date) || new Date()).getDay()] + '）' : '');
      lines.push(head);
      lines.push('');
      d.items.forEach(function (it) {
        const bits = [];
        if (it.time) bits.push(it.time);
        bits.push(ITEM_TYPES[it.type] || it.type);
        if (it.budget != null) bits.push('预算 ' + fmtMoney(it.budget) + (it.budgetBasis ? '（' + it.budgetBasis + '）' : ''));
        lines.push('- **' + (bits.join(' · ') ? '[' + bits.join(' · ') + '] ' : '') + it.title + '**');
        if (it.desc) lines.push('  ' + it.desc.replace(/\n/g, '\n  '));
        (it.picks || []).forEach(function (p) {
          lines.push('  - ' + p.name + (p.cost ? '（' + p.cost + '）' : '') + (p.why ? '：' + p.why : '') + (p.addr ? ' — ' + p.addr : ''));
        });
        (it.tips || []).forEach(function (tp) { lines.push('  - 提示：' + tp); });
        const st = trip.checkins[it.id];
        if (st && (st.checked || st.note || (st.actualCost != null))) {
          const rec = [];
          if (st.checked) rec.push('已打卡');
          if (st.actualCost != null) rec.push('实际花费 ' + fmtMoney(st.actualCost));
          if (st.note) rec.push('笔记：' + st.note);
          lines.push('  - 记录：' + rec.join('；'));
        }
      });
      lines.push('');
    });

    lines.push('## 预算（逐条依据）');
    lines.push('');
    lines.push('| 分类 | 预算 |');
    lines.push('|---|---|');
    Object.keys(s.byCat).forEach(function (k) {
      lines.push('| ' + (trip.budget.cats[k] || k) + ' | ' + fmtMoney(s.byCat[k].planned) + ' |');
    });
    lines.push('| **合计** | **' + fmtMoney(s.plannedTotal) + '** |');
    lines.push('');
    if (trip.budget.note) { lines.push(trip.budget.note); lines.push(''); }

    if ((trip.bookings || []).length) {
      lines.push('## 要买要订');
      lines.push('');
      trip.bookings.forEach(function (bk) {
        lines.push('- **' + bk.kind + '**：' + bk.title + (bk.note ? ' — ' + bk.note : ''));
      });
      lines.push('');
    }

    if ((trip.transit || []).length) {
      lines.push('## 城市交通');
      lines.push('');
      trip.transit.forEach(function (c) {
        const parts = [];
        if (c.metro) parts.push('地铁：' + c.metro + (c.metroFare ? '（' + c.metroFare + '）' : ''));
        if (c.bus) parts.push('公交：' + c.bus);
        if (c.bike) parts.push('共享单车：' + c.bike);
        if (c.taxi) parts.push('打车：' + c.taxi);
        if (c.student) parts.push('学生票：' + c.student);
        if (c.logic) parts.push('住哪：' + c.logic);
        lines.push('- **' + c.city + '** ' + parts.join('；'));
      });
      if (trip.transitNote) { lines.push(''); lines.push(trip.transitNote); }
      lines.push('');
    }

    if ((trip.checklist || []).length) {
      lines.push('## 出发清单');
      lines.push('');
      trip.checklist.forEach(function (c) {
        const done = trip.checkins['chk:' + c.id] && trip.checkins['chk:' + c.id].checked;
        lines.push('- [' + (done ? 'x' : ' ') + '] ' + c.t);
      });
      lines.push('');
    }

    lines.push('---');
    lines.push('');
    lines.push('由 Travel Loop 导出于 ' + todayISO() + '。票价、时间、开放情况等请以出行前官方渠道为准。');
    return lines.join('\n');
  }

  /* 从 AI 回复中提取最后一个包含 days 的 JSON 代码块 */
  function extractTripJson(text) {
    const src = str(text);
    const re = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g;
    const candidates = [];
    let m;
    while ((m = re.exec(src))) candidates.push(m[1]);
    // 没有代码块时，尝试整段文本里的最外层 JSON 对象
    if (!candidates.length) {
      const start = src.indexOf('{');
      const end = src.lastIndexOf('}');
      if (start >= 0 && end > start) candidates.push(src.slice(start, end + 1));
    }
    for (let i = candidates.length - 1; i >= 0; i--) {
      const raw = candidates[i].trim();
      if (!raw) continue;
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object' && Array.isArray(obj.days)) return obj;
      } catch (e) { /* try next */ }
    }
    return null;
  }

  function stripCodeBlocks(text) {
    return str(text).replace(/```(?:json|JSON)?\s*\n?[\s\S]*?```/g, '').trim();
  }

  /* ---------- AI 提示词 ---------- */
  function compactTripForAI(trip) {
    const copy = JSON.parse(JSON.stringify(trip));
    delete copy.chat;
    if (copy.budget && copy.budget.cats) { /* keep */ }
    return copy;
  }

  function schemaDoc() {
    return [
      'Trip JSON（trip.json，schema: 1）字段说明：',
      '{',
      '  "schema": 1,',
      '  "id": "tr_xxx（保留原 id）",',
      '  "title": "行程标题", "destination": "目的地", "people": 2,',
      '  "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD",',
      '  "summary": "一句话概述（天数/人数/预算等）",',
      '  "route": ["城市A","城市B"],',
      '  "tips": [{"t":"天气","v":"..."}],',
      '  "budget": {"total": 4000, "currency":"CNY", "cats": {"rail":"城际交通","local":"市内交通","ticket":"门票 / 索道","food":"餐饮","stay":"住宿","misc":"机动 / 其他"}, "extra":[{"id":"x1","t":"机动","v":300,"cat":"misc","why":"依据"}], "note":"预算说明"},',
      '  "bookings": [{"id":"bk1","kind":"火车票/门票/住宿","title":"...","note":"...","links":[{"t":"购买入口","u":"https://..."}]}],',
      '  "transit": [{"city":"南昌","metro":"有无地铁+线路","metroFare":"票价","bus":"...","bike":"...","taxi":"...","student":"学生票政策","logic":"住哪里的建议","src":"来源"}],',
      '  "transitNote": "城市交通总体结论",',
      '  "checklist": [{"id":"c1","t":"身份证"}],',
      '  "days": [{"id":"d1","title":"Day 1 主题或城市","date":"YYYY-MM-DD","city":"城市","items":[',
      '    {"id":"i1","time":"09:00-11:00","type":"spot|food|transit|hotel|note","title":"...","desc":"说明",',
      '     "nav":"地图搜索关键词","city":"城市","tags":["已核验"],"tips":["提示"],',
      '     "picks":[{"name":"店名","addr":"地址","cost":"¥30","why":"推荐理由"}],',
      '     "links":[{"t":"官网/预约","u":"https://..."}],',
      '     "budget": 120, "costCat":"rail|local|ticket|food|stay|misc", "budgetBasis":"单价×人数，如 二等座 ¥60×2"}',
      '  ]}],',
      '  "checkins": {}（保留原有，不要改动）, "chat": []（不要输出）',
      '}',
      '规则：',
      '1. 每个有花费的条目都要写 budget（数字，按 people 人合计）和 budgetBasis（计算依据）；住宿写每晚总价×晚数，门票写单价×人数并注明学生票是否适用。',
      '2. 额外机动/无法挂到条目的花费放 budget.extra。',
      '3. 真实票价、车次、开放时间、是否闭馆/索道检修等凡未实际联网核验的，在 tags 标注「需核验」或文字说明，不编造精确信息；估算值要注明「估算」。',
      '4. 输出完整 trip JSON（不是片段/diff），保留未改动的条目与 id，保留 checkins、createdAt、isSample 等字段。',
    ].join('\n');
  }

  function buildSystemPrompt(trip) {
    const lines = [];
    lines.push('你是「旅行闭环 Travel Loop」App 内置的旅行规划与修改助手，用简体中文回答。');
    lines.push('你的任务：根据用户需求，(a) 生成或修改一份可执行的行程 trip JSON，(b) 正常回答旅行问题。');
    lines.push('');
    lines.push(schemaDoc());
    lines.push('');
    lines.push('输出约定（非常重要）：');
    lines.push('- 如果只是回答问题、不需要改动行程：直接回答，不要输出 JSON 代码块。');
    lines.push('- 如果需要生成或修改行程：先用 3-6 行中文说明你改了什么/思路要点，然后在回答末尾附一个 ```json 代码块，内容为完整的最新 Trip JSON。App 会解析这个代码块并让用户确认后应用。');
    lines.push('- 行程要务实：按地理顺路排布，标注交通方式与大致耗时；优先公共交通；给出每项预算依据；面向预算敏感的用户时说明省钱取舍。');
    lines.push('- 今日日期：' + todayISO() + '。');
    if (trip) {
      lines.push('');
      lines.push('当前行程（完整 JSON）：');
      lines.push('```json');
      lines.push(JSON.stringify(compactTripForAI(trip), null, 1));
      lines.push('```');
    }
    return lines.join('\n');
  }

  function buildGeneratePrompt(form) {
    const lines = ['请为我生成一份完整的旅行行程 trip JSON。'];
    lines.push('- 目的地/想去的地方：' + (form.destination || '你来推荐'));
    if (form.startDate) lines.push('- 出发日期：' + form.startDate + (form.endDate ? '，返程日期：' + form.endDate : ''));
    if (form.dayCount) lines.push('- 天数：' + form.dayCount + ' 天');
    if (form.people) lines.push('- 人数：' + form.people + ' 人');
    if (form.budget) lines.push('- 总预算：' + form.budget + ' 元（' + (form.people || 2) + ' 人合计）');
    if (form.style) lines.push('- 偏好与节奏：' + form.style);
    if (form.extra) lines.push('- 其他要求：' + form.extra);
    lines.push('');
    lines.push('要求：给出逐日行程（含交通、餐饮、景点/体验、住宿区域），逐条写预算和依据；补充城市交通能力（地铁/公交/共享单车/打车/学生票）、出发清单、要买要订项与购票入口、实用提示。无法核验的实时信息请标注「需核验」。直接输出完整 trip JSON。');
    return lines.join('\n');
  }

  TL.schema = {
    ITEM_TYPES: ITEM_TYPES,
    TYPE_ORDER: TYPE_ORDER,
    CORE_CATS: CORE_CATS,
    uid: uid,
    str: str,
    num: num,
    arr: arr,
    esc: esc,
    escAttr: escAttr,
    rich: rich,
    safeUrl: safeUrl,
    parseMoney: parseMoney,
    fmtMoney: fmtMoney,
    todayISO: todayISO,
    parseISO: parseISO,
    addDays: addDays,
    diffDays: diffDays,
    fmtDate: fmtDate,
    fmtShortDate: fmtShortDate,
    fmtDateRange: fmtDateRange,
    fmtWeekday: function (iso) { const d = parseISO(iso); return d ? WK[d.getDay()] : ''; },
    amapUrl: amapUrl,
    timeAgo: timeAgo,
    normalizeTrip: normalizeTrip,
    normalizeItem: normalizeItem,
    blankTrip: blankTrip,
    computeStats: computeStats,
    summarizeTrip: summarizeTrip,
    tripToMarkdown: tripToMarkdown,
    extractTripJson: extractTripJson,
    stripCodeBlocks: stripCodeBlocks,
    buildSystemPrompt: buildSystemPrompt,
    buildGeneratePrompt: buildGeneratePrompt,
    schemaDoc: schemaDoc,
  };
})(window.TL);
