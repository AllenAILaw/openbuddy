import { store } from './store.js';

export function getModel(modelId) {
  const cfg = store.models();
  const id = modelId || cfg.selected;
  const m = cfg.list.find((x) => x.id === id) || cfg.list.find((x) => x.builtin) || cfg.list[0];
  return { model: m, tier: cfg.tier, config: cfg };
}

export function resolveEndpoint(model) {
  if (!model) throw new Error('模型不存在');
  if (model.provider === 'local' || model.builtin) return null;
  const base = String(model.baseUrl || '').trim();
  if (!base) throw new Error('当前自定义模型未配置接口地址，请前往 设置 → 模型 配置后使用。');
  const needsKey = !(model.noKey || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(base));
  if (needsKey && !model.apiKey) throw new Error('当前自定义模型未配置 API key，请前往 设置 → 模型 配置后使用。');
  if (model.customProtocol) return base;
  let u = base.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(u)) return u;
  if (/\/v\d+(\.\d+)?$/i.test(u) || /\/compatible-mode\/v\d+$/i.test(u) || /\/api\/paas\/v\d+$/i.test(u) || /\/api\/v\d+$/i.test(u)) return `${u}/chat/completions`;
  return `${u}/v1/chat/completions`;
}

/**
 * OpenAI 兼容流式对话。
 * @returns {Promise<{content:string, reasoning:string, toolCalls:Array, finishReason:string, usage:any}>}
 */
export async function streamChat(model, messages, { tools, signal, onDelta, onReasoning, temperature, maxTokens, extra } = {}) {
  if (!model) throw new Error('未选择模型');
  if (model.provider === 'local' || model.builtin) throw new Error('本地内置模型不能通过 HTTP 调用');
  const endpoint = resolveEndpoint(model);
  const body = {
    model: model.model || model.name,
    messages,
    stream: true,
    ...(temperature != null ? { temperature } : {}),
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
    ...(extra || {}),
  };
  if (tools?.length && model.capabilities?.tools !== false) { body.tools = tools; body.tool_choice = 'auto'; }
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' };
  if (model.apiKey) headers.Authorization = `Bearer ${model.apiKey}`;
  let resp;
  try {
    resp = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error(`无法连接模型服务（${endpoint}）：${err.message}。请检查接口地址、网络代理或本地模型是否已启动。`);
  }
  if (!resp.ok) {
    let detail = '';
    try { detail = (await resp.text()).slice(0, 500); } catch {}
    throw new Error(`模型服务返回 ${resp.status}：${detail || resp.statusText}`);
  }
  const contentType = resp.headers.get('content-type') || '';
  // 某些兼容服务即使请求 stream 也返回普通 JSON
  if (contentType.includes('application/json')) {
    const data = await resp.json();
    const msg = data.choices?.[0]?.message || {};
    if (msg.content && onDelta) onDelta(msg.content);
    if (msg.reasoning_content && onReasoning) onReasoning(msg.reasoning_content);
    const toolCalls = (msg.tool_calls || []).map((tc, i) => ({
      id: tc.id || `call_${Date.now()}_${i}`, name: tc.function?.name || tc.name || '', arguments: tc.function?.arguments || tc.arguments || '{}',
    }));
    return { content: msg.content || '', reasoning: msg.reasoning_content || '', toolCalls, finishReason: data.choices?.[0]?.finish_reason || 'stop', usage: data.usage || null };
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = ''; let reasoning = '';
  const toolMap = new Map();
  let finishReason = '';
  let usage = null;
  const handleEvent = (raw) => {
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr) continue;
      if (dataStr === '[DONE]') continue;
      let json;
      try { json = JSON.parse(dataStr); } catch { continue; }
      if (json.usage) usage = json.usage;
      const choice = json.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta || choice.message || {};
      if (delta.content) {
        const text = typeof delta.content === 'string' ? delta.content : delta.content.map?.((c) => c.text || '').join('') || '';
        content += text; if (onDelta && text) onDelta(text);
      }
      const rtext = delta.reasoning_content || delta.reasoning;
      if (rtext) {
        const t = typeof rtext === 'string' ? rtext : '';
        reasoning += t; if (onReasoning && t) onReasoning(t);
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          const cur = toolMap.get(idx) || { id: '', name: '', arguments: '' };
          if (tc.id) cur.id = tc.id;
          const fn = tc.function || tc;
          if (fn.name) cur.name += fn.name;
          if (fn.arguments) cur.arguments += typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments);
          toolMap.set(idx, cur);
        }
      }
      // 旧式 function_call
      if (delta.function_call) {
        const cur = toolMap.get(0) || { id: `call_${Date.now()}`, name: '', arguments: '' };
        if (delta.function_call.name) cur.name += delta.function_call.name;
        if (delta.function_call.arguments) cur.arguments += delta.function_call.arguments;
        toolMap.set(0, cur);
      }
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // 以空行切分事件
    let idx;
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      handleEvent(raw);
    }
    // 处理只有单换行分隔的兼容流
    if (buffer.length > 65536) { handleEvent(buffer); buffer = ''; }
  }
  if (buffer.trim()) handleEvent(buffer);
  const toolCalls = [...toolMap.entries()].sort((a, b) => a[0] - b[0]).map(([i, v]) => ({
    id: v.id || `call_${Date.now()}_${i}`, name: v.name, arguments: v.arguments || '{}',
  })).filter((t) => t.name);
  return { content, reasoning, toolCalls, finishReason, usage };
}

export async function completeChat(model, messages, opts = {}) {
  const r = await streamChat(model, messages, opts);
  return r.content;
}
