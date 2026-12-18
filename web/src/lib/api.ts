export type ApiResult<T = any> = T & { ok?: boolean; error?: string; code?: string };

let sessionListener: ((loggedIn: boolean) => void) | null = null;
export function onUnauthorized(cb: (loggedIn: boolean) => void) {
  sessionListener = cb;
}

export async function api<T = any>(path: string, options: { method?: string; body?: any; formData?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const { method = 'GET', body, formData, signal } = options;
  const init: RequestInit = { method, signal, headers: {} };
  if (formData) {
    init.body = formData;
  } else if (body !== undefined) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('无法连接到本地服务，请确认应用正在运行');
  }
  let data: any = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : {}; } catch { data = { ok: false, error: text || '响应解析失败' }; }
  if (res.status === 401 || data?.code === 'UNAUTHENTICATED') {
    sessionListener?.(false);
    throw new Error('登录状态已失效，请重新登录');
  }
  if (!res.ok || data?.ok === false) {
    const err: any = new Error(data?.error || `请求失败（${res.status}）`);
    err.code = data?.code;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export function fmtTime(ts?: number | string | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return hm;
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

export function dayLabel(ts?: number | string | null): string {
  if (!ts) return '更早';
  const d = new Date(ts);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= startToday) return '今天';
  if (d.getTime() >= startToday - 6 * 86400000) return '最近 7 天';
  if (d.getTime() >= startToday - 29 * 86400000) return '最近 30 天';
  return '更早';
}

export function fmtBytes(n?: number | null): string {
  if (!n || n < 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function fileExt(name = ''): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function fileKind(name = ''): 'image' | 'video' | 'audio' | 'pdf' | 'doc' | 'sheet' | 'slide' | 'code' | 'text' | 'archive' | 'file' {
  const e = fileExt(name);
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'heic'].includes(e)) return 'image';
  if (['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'].includes(e)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(e)) return 'audio';
  if (e === 'pdf') return 'pdf';
  if (['doc', 'docx', 'rtf', 'odt', 'pages'].includes(e)) return 'doc';
  if (['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'].includes(e)) return 'sheet';
  if (['ppt', 'pptx', 'odp', 'key'].includes(e)) return 'slide';
  if (['js', 'ts', 'tsx', 'jsx', 'py', 'java', 'go', 'rs', 'rb', 'php', 'c', 'cpp', 'h', 'css', 'scss', 'html', 'json', 'xml', 'yaml', 'yml', 'sh', 'sql', 'mjs', 'cjs'].includes(e)) return 'code';
  if (['txt', 'md', 'markdown', 'log', 'ini', 'conf'].includes(e)) return 'text';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2'].includes(e)) return 'archive';
  return 'file';
}

export function fileTone(name = ''): string {
  const k = fileKind(name);
  return ({ image: 'blue', video: 'purple', audio: 'pink', pdf: 'red', doc: 'blue', sheet: 'green', slide: 'orange', code: 'slate', text: 'slate', archive: 'brown', file: 'gray' } as Record<string, string>)[k] || 'gray';
}

export const kindLabel: Record<string, string> = { image: '图片', video: '视频', audio: '音频', pdf: 'PDF', doc: '文字文档', sheet: '表格', slide: '演示文稿', code: '代码', text: '文本', archive: '压缩包', file: '文件' };

export function cleanModelName(name = ''): string {
  return String(name || '').replace(/^OpenBuddy\s*/i, '').replace(/^内置\s*/i, '');
}

export function useHashRoute() {
  // tiny helper (non-hook) to parse hash route
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const segments = (pathPart || '').split('/').filter(Boolean);
  const query: Record<string, string> = {};
  if (queryPart) new URLSearchParams(queryPart).forEach((v, k) => (query[k] = v));
  return { segments, query, raw };
}

export function navigate(path: string, replace = false) {
  const target = `#/${path.replace(/^#?\/?/, '')}`;
  if (replace) {
    const url = window.location.pathname + window.location.search + target;
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}
