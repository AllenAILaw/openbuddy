// Helpers for the model configuration API (masking keys, validation, connectivity test).
import { store } from './store.js';
import { streamChat, resolveEndpoint } from './models.js';
import { defaultModels, uid } from './defaults.js';

export function sanitizeModels() {
  const cfg = store.models() || defaultModels();
  return {
    ...cfg,
    list: (cfg.list || []).map((m) => ({ ...m, apiKey: m.apiKey ? '••••••••' : '', hasKey: !!m.apiKey })),
  };
}

export function getModelForClient(id) {
  const m = (store.models()?.list || []).find((x) => x.id === id);
  return m ? { ...m } : null;
}

export function saveModelsInput(body, MASK) {
  const cur = store.models() || defaultModels();
  const existing = new Map((cur.list || []).map((m) => [m.id, m]));
  const next = { ...cur };
  if (body.tier && ['fast', 'balanced', 'ultimate'].includes(body.tier)) next.tier = body.tier;
  if (Array.isArray(body.list)) {
    const list = [];
    for (const raw of body.list) {
      if (!raw || typeof raw !== 'object') continue;
      const id = String(raw.id || uid('mdl'));
      const ex = existing.get(id);
      let apiKey = raw.apiKey;
      if (apiKey === MASK) apiKey = ex?.apiKey || '';
      else if (raw.clearKey) apiKey = '';
      else if ((apiKey === undefined || apiKey === '') && ex?.apiKey) apiKey = ex.apiKey;
      else apiKey = String(apiKey || '');
      const isBuiltin = !!raw.builtin && !!ex?.builtin;
      const item = {
        id,
        name: String(raw.name || raw.model || '自定义模型').trim().slice(0, 60) || '自定义模型',
        provider: String(raw.provider || (isBuiltin ? 'local' : 'custom')),
        providerLabel: String(raw.providerLabel || raw.presetLabel || (isBuiltin ? '本地内置' : '自定义')),
        baseUrl: String(raw.baseUrl || '').trim().slice(0, 500),
        apiKey: apiKey.slice(0, 500),
        model: String(raw.model || '').trim().slice(0, 200),
        capabilities: {
          tools: raw.capabilities?.tools !== false,
          vision: !!raw.capabilities?.vision,
          reasoning: !!raw.capabilities?.reasoning,
        },
        customProtocol: !!raw.customProtocol,
        noKey: !!raw.noKey,
        tag: String(raw.tag || ''),
        tagType: String(raw.tagType || ''),
        multiplier: Number(raw.multiplier) || 0,
        builtin: isBuiltin,
        contextOptions: Array.isArray(raw.contextOptions) ? raw.contextOptions.map(String) : ['auto', 'medium', 'long'],
        thinkingLevels: Array.isArray(raw.thinkingLevels) ? raw.thinkingLevels.map(String) : ['off'],
        host: String(raw.host || ''),
        ...(raw.contextWindow ? { contextWindow: Math.max(0, Number(raw.contextWindow) || 0) } : {}),
        ...(raw.apiFormat ? { apiFormat: String(raw.apiFormat) } : {}),
        ...(raw.note ? { note: String(raw.note).slice(0, 300) } : {}),
      };
      if (raw.presetId) item.presetId = String(raw.presetId);
      list.push(item);
    }
    if (!list.length) list.push(...defaultModels().list);
    next.list = list;
  }
  let selected = body.selected || cur.selected;
  if (!next.list.some((m) => m.id === selected)) selected = next.list[0].id;
  next.selected = selected;
  store.saveModels(next);
  return next;
}

export async function testModel(input) {
  if (!input) throw new Error('模型不存在');
  if (input.provider === 'local' || input.builtin) return '本地内置模型可用（无需网络测试）';
  if (!input.baseUrl) throw new Error('请填写接口地址 Base URL');
  if (!input.model) throw new Error('请填写模型名称');
  resolveEndpoint(input);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await streamChat(input, [
      { role: 'system', content: '你是一个连通性测试助手。' },
      { role: 'user', content: '请只回复：连接正常' },
    ], { signal: controller.signal, maxTokens: 24, temperature: 0 });
    return String(res?.content || '').trim() || '连接成功';
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('连接超时（30 秒），请检查网络或接口地址');
    throw new Error(`连接失败：${e?.message || e}`);
  } finally { clearTimeout(timer); }
}
