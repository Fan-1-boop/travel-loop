/* ============================================================
   Travel Loop · 大模型接入（BYOK）
   兼容 OpenAI Chat Completions 协议，浏览器直连，Key 只存本机
   ============================================================ */
(function (TL) {
  'use strict';

  const PRESETS = [
    { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { id: 'dashscope', name: '通义千问（阿里云百炼）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { id: 'moonshot', name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { id: 'custom', name: '自定义（OpenAI 兼容）', baseUrl: '', model: '' },
  ];

  function endpoint(baseUrl) {
    const b = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    if (/\/chat\/completions$/.test(b)) return b;
    return b + '/chat/completions';
  }

  function isConfigured(settings) {
    const llm = (settings && settings.llm) || {};
    return !!(llm.baseUrl && llm.model && llm.apiKey);
  }

  async function errorMessage(res) {
    let text = '';
    try { text = await res.text(); } catch (e) { /* ignore */ }
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = (j.error && (j.error.message || j.error.msg || j.error)) || j.message || j.msg || text;
      if (typeof msg === 'object') msg = JSON.stringify(msg);
    } catch (e) { /* keep raw */ }
    return String(msg || '').slice(0, 300);
  }

  async function request(settings, messages, opts) {
    opts = opts || {};
    const llm = settings.llm || {};
    const url = endpoint(llm.baseUrl);
    if (!url) throw new Error('请先在设置里填写模型 API 地址');
    if (!llm.model) throw new Error('请先在设置里填写模型名称');
    if (!llm.apiKey) throw new Error('请先在设置里填写 API Key');

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + llm.apiKey,
        },
        body: JSON.stringify({
          model: llm.model,
          messages: messages,
          temperature: typeof llm.temperature === 'number' ? llm.temperature : 0.4,
          stream: !!opts.stream,
        }),
        signal: opts.signal,
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw new Error('请求模型失败：无法连接 ' + url + '。可能是地址填错、网络不通，或该服务不允许浏览器跨域（CORS）直连。可换一个兼容服务，或通过支持 CORS 的代理地址转发。');
    }
    if (!res.ok) {
      const msg = await errorMessage(res);
      if (res.status === 401 || res.status === 403) throw new Error('鉴权失败（' + res.status + '）：API Key 无效或无权限。' + (msg ? ' ' + msg : ''));
      if (res.status === 404) throw new Error('接口不存在（404）：请检查 Base URL 是否为 …/v1 这类兼容地址。' + (msg ? ' ' + msg : ''));
      if (res.status === 429) throw new Error('请求过于频繁或额度不足（429）。' + (msg ? ' ' + msg : ''));
      throw new Error('模型返回错误（' + res.status + '）：' + msg);
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!opts.stream || !res.body || ct.indexOf('text/event-stream') === -1) {
      const data = await res.json().catch(function () { throw new Error('模型返回了无法解析的内容'); });
      const text = (data.choices && data.choices[0] && ((data.choices[0].message && data.choices[0].message.content) || data.choices[0].text)) || '';
      if (!text) throw new Error('模型没有返回内容');
      if (opts.onDelta) opts.onDelta(text, text);
      return text;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let full = '';
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.indexOf('data:') !== 0) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let j;
        try { j = JSON.parse(payload); } catch (e) { continue; }
        if (j.error) {
          throw new Error('模型返回错误：' + (j.error.message || JSON.stringify(j.error)));
        }
        const choice = j.choices && j.choices[0];
        const delta = choice && ((choice.delta && choice.delta.content) || (choice.message && choice.message.content) || choice.text);
        if (delta) {
          full += delta;
          if (opts.onDelta) opts.onDelta(delta, full);
        }
      }
    }
    if (!full) throw new Error('模型没有返回内容');
    return full;
  }

  function chat(settings, messages, opts) {
    return request(settings, messages, Object.assign({ stream: true }, opts || {}));
  }

  async function test(settings) {
    const text = await request(settings, [{ role: 'user', content: '只回复两个字：可用' }], { stream: false });
    return text.trim();
  }

  TL.llm = {
    PRESETS: PRESETS,
    endpoint: endpoint,
    isConfigured: isConfigured,
    chat: chat,
    test: test,
  };
})(window.TL);
