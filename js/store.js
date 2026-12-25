/* ============================================================
   Travel Loop · 存储层
   - 默认：浏览器本地存储（localStorage），零后端、即开即用
   - 可选：Supabase 云备份（自带数据库，见 supabase/schema.sql）
   - 设置：大模型 API（BYOK，仅保存在本机浏览器）
   ============================================================ */
(function (TL) {
  'use strict';

  const S = TL.schema;
  const SETTINGS_KEY = 'tl.settings.v1';
  const INDEX_KEY = 'tl.trips.index.v1';
  const TRIP_PREFIX = 'tl.trip.v1.';
  const SEEDED_KEY = 'tl.seeded.v1';

  const DEFAULT_SETTINGS = {
    llm: {
      preset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      temperature: 0.4,
    },
    cloud: {
      url: '',
      anonKey: '',
      session: null,
    },
  };

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return {
        llm: Object.assign({}, DEFAULT_SETTINGS.llm, raw.llm || {}),
        cloud: Object.assign({}, DEFAULT_SETTINGS.cloud, raw.cloud || {}),
      };
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
      throw new Error('保存设置失败：浏览器禁用了本地存储或空间已满');
    }
    return settings;
  }

  function index() {
    try {
      const raw = JSON.parse(localStorage.getItem(INDEX_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function writeIndex(ids) {
    try {
      localStorage.setItem(INDEX_KEY, JSON.stringify(ids));
    } catch (e) {
      throw new Error('保存失败：浏览器本地存储空间不足或不可用');
    }
  }

  function loadTrip(id) {
    try {
      const raw = localStorage.getItem(TRIP_PREFIX + id);
      if (!raw) return null;
      return S.normalizeTrip(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function saveTrip(trip, opts) {
    trip = S.normalizeTrip(trip);
    trip.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(TRIP_PREFIX + trip.id, JSON.stringify(trip));
    } catch (e) {
      throw new Error('保存失败：浏览器禁用了本地存储或空间已满（约 5MB），请先导出备份并清理旧行程');
    }
    const ids = index();
    if (ids.indexOf(trip.id) === -1) {
      ids.unshift(trip.id);
      writeIndex(ids);
    }
    return trip;
  }

  function deleteTrip(id) {
    try { localStorage.removeItem(TRIP_PREFIX + id); } catch (e) { /* ignore */ }
    writeIndex(index().filter(function (x) { return x !== id; }));
  }

  function listTrips() {
    return index().map(loadTrip).filter(Boolean).sort(function (a, b) {
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  }

  function importTrip(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error('不是有效的 JSON 文件'); }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.days)) {
      throw new Error('文件里没有 days 行程字段，不是 Travel Loop 的 trip.json');
    }
    const trip = S.normalizeTrip(raw);
    if (loadTrip(trip.id) || index().indexOf(trip.id) !== -1) {
      trip.id = S.uid('tr');
    }
    return saveTrip(trip);
  }

  function duplicateTrip(id) {
    const src = loadTrip(id);
    if (!src) return null;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = S.uid('tr');
    copy.title = copy.title + '（副本）';
    copy.checkins = {};
    copy.chat = [];
    copy.createdAt = new Date().toISOString();
    delete copy.isSample;
    return saveTrip(copy);
  }

  function seedSample() {
    try {
      if (localStorage.getItem(SEEDED_KEY)) return;
      localStorage.setItem(SEEDED_KEY, '1');
      if (index().length) return;
      const src = window.TRAVEL_LOOP_SAMPLE;
      if (!src) return;
      if (!loadTrip(src.id)) saveTrip(S.normalizeTrip(src));
    } catch (e) { /* ignore */ }
  }

  /* ---------- 可选云端：Supabase ---------- */
  function normalizeUrl(u) { return String(u || '').trim().replace(/\/+$/, ''); }
  function authHeaders(key, token) {
    return {
      apikey: key,
      Authorization: 'Bearer ' + (token || key),
      'Content-Type': 'application/json',
    };
  }
  async function parseErr(res) {
    let text = '';
    try { text = await res.text(); } catch (e) { /* ignore */ }
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = j.msg || j.message || j.error_description || j.error || text;
    } catch (e) { /* keep */ }
    const err = new Error(`云端请求失败（${res.status}）` + (msg ? '：' + String(msg).slice(0, 200) : ''));
    err.status = res.status;
    return err;
  }

  const cloud = {
    configured: function (cfg) { return !!(cfg && normalizeUrl(cfg.url) && cfg.anonKey); },

    async authRequest(cfg, path, body) {
      const url = normalizeUrl(cfg.url) + '/auth/v1/' + path;
      const res = await fetch(url, {
        method: 'POST',
        headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await parseErr(res);
      const data = await res.json().catch(function () { return {}; });
      return data;
    },

    async signUp(cfg, email, password) {
      const data = await cloud.authRequest(cfg, 'signup', { email: email, password: password });
      if (!data.access_token) {
        if (data.session && data.session.access_token) return data.session;
        throw new Error('注册成功，但项目要求邮箱验证，未返回登录态。请到 Supabase 控制台关闭 Confirm email 后重试，或直接用已有账号登录。');
      }
      return data;
    },

    async signIn(cfg, email, password) {
      const data = await cloud.authRequest(cfg, 'token?grant_type=password', { email: email, password: password });
      if (!data.access_token) throw new Error('登录失败：未返回 access_token');
      return data;
    },

    async refresh(cfg, session) {
      if (!session || !session.refresh_token) throw new Error('登录已过期，请重新登录');
      const data = await cloud.authRequest(cfg, 'token?grant_type=refresh_token', { refresh_token: session.refresh_token });
      if (!data.access_token) throw new Error('刷新登录态失败，请重新登录');
      return data;
    },

    toSession(data) {
      return {
        access_token: data.access_token,
        refresh_token: data.refresh_token || '',
        expires_at: data.expires_at || 0,
        user: data.user ? { id: data.user.id, email: data.user.email } : null,
      };
    },

    async ensureSession(cfg) {
      const session = cfg.session;
      if (!session || !session.access_token) throw new Error('请先登录云端账号');
      if (session.expires_at && Date.now() / 1000 > session.expires_at - 60) {
        const data = await cloud.refresh(cfg, session);
        cfg.session = cloud.toSession(data);
        return cfg.session;
      }
      return session;
    },

    restUrl(cfg, query) { return normalizeUrl(cfg.url) + '/rest/v1/trips' + (query || ''); },

    async pushTrip(cfg, trip) {
      const session = await cloud.ensureSession(cfg);
      const res = await fetch(cloud.restUrl(cfg, '?on_conflict=owner_id,id'), {
        method: 'POST',
        headers: Object.assign(authHeaders(cfg.anonKey, session.access_token), {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify([{
          id: trip.id,
          owner_id: session.user.id,
          data: trip,
          updated_at: new Date().toISOString(),
        }]),
      });
      if (!res.ok) throw await parseErr(res);
    },

    async pullTrips(cfg) {
      const session = await cloud.ensureSession(cfg);
      const res = await fetch(cloud.restUrl(cfg, '?select=id,data,updated_at&owner_id=eq.' + encodeURIComponent(session.user.id) + '&order=updated_at.desc'), {
        method: 'GET',
        headers: authHeaders(cfg.anonKey, session.access_token),
      });
      if (!res.ok) throw await parseErr(res);
      return await res.json();
    },

    async removeTrip(cfg, id) {
      const session = await cloud.ensureSession(cfg);
      const res = await fetch(cloud.restUrl(cfg, '?id=eq.' + encodeURIComponent(id)), {
        method: 'DELETE',
        headers: authHeaders(cfg.anonKey, session.access_token),
      });
      if (!res.ok) throw await parseErr(res);
    },
  };

  TL.store = {
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    listTrips: listTrips,
    loadTrip: loadTrip,
    saveTrip: saveTrip,
    deleteTrip: deleteTrip,
    importTrip: importTrip,
    duplicateTrip: duplicateTrip,
    seedSample: seedSample,
    cloud: cloud,
  };
})(window.TL);
