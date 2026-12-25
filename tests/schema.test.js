'use strict';
/*
 * Travel Loop · 核心逻辑测试（node:test，无第三方依赖）
 * 运行：node --test tests/   或   npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
require('../js/schema.js');
require('../js/sample.js');

const S = globalThis.TL.schema;
const SAMPLE = globalThis.TRAVEL_LOOP_SAMPLE;

test('normalizeLinks: 只放行 http(s)/mailto，其余协议丢弃', () => {
  const out = S.normalizeTrip({
    days: [{
      items: [{
        id: 'i1',
        title: 't',
        links: [
          { t: '官网', u: 'https://example.com/a' },
          { t: 'http', u: 'http://example.com' },
          { t: '邮件', u: 'mailto:a@example.com' },
          { t: 'xss', u: 'javascript:alert(1)' },
          { t: 'js2', u: '  JavaScript:alert(1)' },
          { t: 'data', u: 'data:text/html,<script>alert(1)</script>' },
          { t: 'relative', u: '/foo/bar' },
          { t: '控制字符', u: 'https://example.com/\nfoo' },
          { t: '无地址', u: '' },
        ],
      }],
    }],
  });
  const links = out.days[0].items[0].links;
  assert.deepEqual(links.map((l) => l.u), [
    'https://example.com/a',
    'http://example.com',
    'mailto:a@example.com',
  ]);
});

test('safeUrl: 非法值返回空串，正常值原样返回', () => {
  assert.equal(S.safeUrl('https://a.com'), 'https://a.com');
  assert.equal(S.safeUrl('mailto:x@y.com'), 'mailto:x@y.com');
  assert.equal(S.safeUrl('javascript:alert(1)'), '');
  assert.equal(S.safeUrl(''), '');
  assert.equal(S.safeUrl(null), '');
});

test('parseMoney: 非有限数字返回 null，字符串兼容货币符号', () => {
  assert.equal(S.parseMoney(NaN), null);
  assert.equal(S.parseMoney(Infinity), null);
  assert.equal(S.parseMoney(12.5), 12.5);
  assert.equal(S.parseMoney('¥1,280'), 1280);
  assert.equal(S.parseMoney(''), null);
  assert.equal(S.parseMoney('abc'), null);
});

test('normalizeTrip: 跨天重复的条目 id 会被改成全局唯一', () => {
  const trip = S.normalizeTrip({
    id: 't1',
    days: [
      { id: 'd1', items: [{ id: 'dup', title: 'A' }, { id: 'dup', title: 'B' }] },
      { id: 'd2', items: [{ id: 'dup', title: 'C' }, { id: 'ok', title: 'D' }] },
    ],
    checkins: { dup: { checked: true, note: '第一条' } },
  });
  const ids = trip.days.flatMap((d) => d.items.map((it) => it.id));
  assert.equal(new Set(ids).size, 4);
  // 首条保留 id，打卡记录仍然挂在首条上
  assert.equal(ids[0], 'dup');
  assert.equal(ids[3], 'ok');
  assert.equal(trip.checkins.dup.checked, true);
  assert.equal(trip.days[1].items[0].title, 'C');
});

test('normalizeTrip: 示例行程数据完整且结论未变', () => {
  const trip = S.normalizeTrip(SAMPLE);
  assert.equal(trip.id, SAMPLE.id);
  assert.equal(trip.days.length, 6);
  const stats = S.computeStats(trip);
  assert.equal(stats.itemCount, 36);
  assert.equal(stats.plannedTotal, 4233);
  assert.equal(stats.budgetTotal, 4000);
  assert.equal(stats.budgetDelta, 233);
});

test('normalizeTrip: 幂等', () => {
  const once = S.normalizeTrip(SAMPLE);
  const twice = S.normalizeTrip(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(twice, once);
});

test('normalizeTrip: 丢弃已不存在条目的打卡记录，保留 chk: 前缀项', () => {
  const trip = S.normalizeTrip({
    days: [{ id: 'd1', items: [{ id: 'i1', title: 'A' }] }],
    checklist: [{ id: 'c1', t: '身份证' }],
    checkins: {
      i1: { checked: true },
      gone: { checked: true },
      'chk:c1': { checked: true },
    },
  });
  assert.equal(trip.checkins.i1.checked, true);
  assert.equal(trip.checkins.gone, undefined);
  assert.equal(trip.checkins['chk:c1'].checked, true);
  assert.equal(S.computeStats(trip).checklistDone, 1);
});

test('extractTripJson: 取最后一个包含 days 的代码块，否则回退整段对象', () => {
  const text = [
    '说明文字',
    '```json',
    '{"days":[{"id":"d1","items":[{"id":"i1","title":"旧"}]}]}',
    '```',
    '改好了',
    '```json',
    '{"days":[{"id":"d1","items":[{"id":"i1","title":"新"}]}]}',
    '```',
  ].join('\n');
  const obj = S.extractTripJson(text);
  assert.equal(obj.days[0].items[0].title, '新');

  const plain = '好的：{"days":[{"id":"d1","items":[]}]} 结束';
  assert.equal(S.extractTripJson(plain).days.length, 1);
  assert.equal(S.extractTripJson('没有 json'), null);
  assert.equal(S.extractTripJson('```json\n{"a":1}\n```'), null);
});

test('tripToMarkdown: 输出包含标题、预算合计与打卡记录', () => {
  const trip = S.normalizeTrip({
    id: 't1',
    title: '测试行程',
    days: [{ id: 'd1', items: [{ id: 'i1', title: '西湖', type: 'spot', budget: 100, costCat: 'ticket' }] }],
    checkins: { i1: { checked: true, actualCost: 80, note: '现场买票' } },
  });
  const md = S.tripToMarkdown(trip);
  assert.match(md, /^# 测试行程/);
  assert.match(md, /已打卡/);
  assert.match(md, /实际花费 ¥80/);
  assert.match(md, /¥100/);
});

test('storage: 保存/加载/列表/导入重名 id 与配额异常提示', () => {
  const backing = new Map();
  let failWrites = false;
  globalThis.localStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error('QuotaExceededError');
      backing.set(k, String(v));
    },
    removeItem: (k) => backing.delete(k),
  };
  require('../js/store.js');
  const Store = globalThis.TL.store;

  const saved = Store.saveTrip({ id: 't1', title: '行程一', days: [] });
  assert.equal(saved.id, 't1');
  assert.equal(Store.loadTrip('t1').title, '行程一');
  assert.equal(Store.listTrips().length, 1);

  // 同 id 导入应自动分配新 id，不覆盖已有行程
  const imported = Store.importTrip(JSON.stringify({ id: 't1', title: '导入', days: [] }));
  assert.notEqual(imported.id, 't1');
  assert.equal(Store.listTrips().length, 2);

  failWrites = true;
  assert.throws(() => Store.saveTrip({ id: 't2', title: '行程二', days: [] }), /保存失败/);
});
