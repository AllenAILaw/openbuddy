import React, { useMemo, useState } from 'react';
import { Copy, Check } from 'lucide-react';

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inline(text: string): string {
  let s = esc(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noreferrer">$2</a>');
  return s;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch {}
  };
  return (
    <div className="md-code">
      <div className="md-code-head">
        <span>{lang || 'text'}</span>
        <button className="md-copy" onClick={copy}>{copied ? <><Check size={12} />已复制</> : <><Copy size={12} />复制</>}</button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

export function Markdown({ text, onOpenFile }: { text: string; onOpenFile?: (path: string) => void }) {
  const html = useMemo(() => renderMarkdown(String(text || '')), [text]);
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} onClick={(e) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (href.startsWith('#file:')) {
      e.preventDefault();
      onOpenFile?.(decodeURIComponent(href.slice(6)));
    }
  }} />;
}

function renderMarkdown(src: string): string {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    // fenced code
    if (/^```/.test(line.trim())) {
      const lang = line.trim().slice(3).trim();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      i++;
      out.push(`<pre class="md-pre"><code data-lang="${esc(lang)}">${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { i++; continue; }
    // heading
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const lv = h[1].length;
      out.push(`<h${lv}>${inline(h[2].replace(/#+\s*$/, ''))}</h${lv}>`);
      i++;
      continue;
    }
    // hr
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { out.push('<hr/>'); i++; continue; }
    // table
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
      out.push(`<div class="md-table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    // blockquote
    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push(`<blockquote>${buf.map((b) => `<p>${inline(b)}</p>`).join('')}</blockquote>`);
      continue;
    }
    // lists
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        const indent = (lines[i].match(/^\s*/) || [''])[0].length;
        const content = lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '');
        let extra = '';
        i++;
        while (i < lines.length && lines[i].trim() && (lines[i].match(/^\s*/) || [''])[0].length > indent + 1 && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) { extra += `<br/>${inline(lines[i].trim())}`; i++; }
        items.push(`<li>${inline(content)}${extra}</li>`);
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    // paragraph
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^```/.test(lines[i].trim()) && !/^(#{1,6})\s+/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) && !/^\s*>/.test(lines[i]) && !/^\s*\|/.test(lines[i]) && !/^\s*(-{3,}|\*{3,})\s*$/.test(lines[i])) {
      buf.push(lines[i]); i++;
    }
    if (buf.length) out.push(`<p>${buf.map((l) => inline(l)).join('<br/>')}</p>`);
    else i++;
  }
  return out.join('\n');
}

export function MarkdownWithCode({ text, onOpenFile }: { text: string; onOpenFile?: (p: string) => void }) {
  // split fenced code blocks so they render with copy button via CodeBlock
  const parts: any[] = [];
  const re = /```([\w+-]*)\n([\s\S]*?)```/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || '')))) {
    if (m.index > last) parts.push({ type: 'md', value: text.slice(last, m.index) });
    parts.push({ type: 'code', lang: m[1], code: m[2] });
    last = m.index + m[0].length;
  }
  if (last < String(text || '').length) parts.push({ type: 'md', value: text.slice(last) });
  return (
    <div className="markdown-wrap">
      {parts.map((p, i) => p.type === 'code' ? <CodeBlock key={i} lang={p.lang} code={p.code} /> : <Markdown key={i} text={p.value} onOpenFile={onOpenFile} />)}
    </div>
  );
}
