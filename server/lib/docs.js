import fs from 'node:fs';
import path from 'node:path';
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Footer, PageNumber,
} from 'docx';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';

function parseInline(text, opts = {}) {
  // 支持 **加粗**、`代码`、*斜体*
  const runs = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push(new TextRun({ text: text.slice(last, m.index), ...opts }));
    const tok = m[0];
    if (tok.startsWith('**')) runs.push(new TextRun({ text: tok.slice(2, -2), bold: true, ...opts }));
    else if (tok.startsWith('`')) runs.push(new TextRun({ text: tok.slice(1, -1), font: 'Menlo', ...opts, size: (opts.size || 22) - 2 }));
    else runs.push(new TextRun({ text: tok.slice(1, -1), italics: true, ...opts }));
    last = m.index + tok.length;
  }
  if (last < text.length) runs.push(new TextRun({ text: text.slice(last), ...opts }));
  if (!runs.length) runs.push(new TextRun({ text: '', ...opts }));
  return runs;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}
function splitTableRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

export async function createDocx({ title = '文档', content = '', outPath }) {
  const children = [];
  if (title) {
    children.push(new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 36, color: '1A1A1A' })], alignment: AlignmentType.CENTER, spacing: { after: 360 } }));
  }
  const lines = String(content || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { children.push(new Paragraph({ text: '', spacing: { after: 120 } })); continue; }
    if (trimmed.startsWith('|') && lines[i + 1] && isTableSeparator(lines[i + 1])) {
      // 表格转为逐行文本，保持可读性
      const header = splitTableRow(trimmed);
      children.push(new Paragraph({ children: parseInline(`表格：${header.join(' | ')}`, { bold: true, size: 22 }), spacing: { before: 120, after: 80 } }));
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const cells = splitTableRow(lines[j]);
        children.push(new Paragraph({
          children: parseInline(cells.map((c, k) => `${header[k] || `列${k + 1}`}：${c}`).join('；'), { size: 21 }),
          bullet: { level: 0 }, spacing: { after: 40 },
        }));
        j++;
      }
      i = j - 1;
      continue;
    }
    if (trimmed.startsWith('#### ')) { children.push(new Paragraph({ children: parseInline(trimmed.slice(5), { size: 23, bold: true }), spacing: { before: 120, after: 80 } })); continue; }
    if (trimmed.startsWith('### ')) { children.push(new Paragraph({ children: parseInline(trimmed.slice(4), { size: 24, bold: true }), heading: HeadingLevel.HEADING_3, spacing: { before: 160, after: 100 } })); continue; }
    if (trimmed.startsWith('## ')) { children.push(new Paragraph({ children: parseInline(trimmed.slice(3), { size: 28, bold: true }), heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 } })); continue; }
    if (trimmed.startsWith('# ')) { children.push(new Paragraph({ children: parseInline(trimmed.slice(2), { size: 32, bold: true }), heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 160 } })); continue; }
    if (/^[-*]\s+/.test(trimmed)) { children.push(new Paragraph({ children: parseInline(trimmed.replace(/^[-*]\s+/, ''), { size: 22 }), bullet: { level: 0 }, spacing: { after: 80 } })); continue; }
    const num = trimmed.match(/^(\d+)[.、)]\s+(.*)$/);
    if (num) { children.push(new Paragraph({ children: parseInline(`${num[1]}. ${num[2]}`, { size: 22 }), spacing: { after: 80, left: 360 } })); continue; }
    if (trimmed.startsWith('> ')) { children.push(new Paragraph({ children: parseInline(trimmed.slice(2), { size: 22, italics: true, color: '555555' }), spacing: { after: 120 }, indent: { left: 360 } })); continue; }
    if (/^-{3,}$/.test(trimmed)) { children.push(new Paragraph({ text: '————————————————', alignment: AlignmentType.CENTER, spacing: { before: 120, after: 120 }, color: 'CCCCCC' })); continue; }
    children.push(new Paragraph({ children: parseInline(trimmed, { size: 22 }), spacing: { after: 120, line: 340 } }));
  }
  const doc = new Document({
    creator: 'OpenBuddy',
    title,
    description: '由 OpenBuddy 生成',
    styles: { default: { document: { run: { font: 'PingFang SC', size: 22, color: '262626' }, paragraph: { spacing: { line: 320 } } } } },
    sections: [{
      properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'OpenBuddy · 第 ', size: 18, color: '999999' }), new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '999999' }), new TextRun({ text: ' 页', size: 18, color: '999999' })] })] }) },
      children,
    }],
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buf);
  return outPath;
}

export function parseSlides(content, fallbackTitle) {
  const slides = [];
  let cur = null;
  for (const raw of String(content || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('# ')) {
      cur = { title: line.slice(2).trim(), bullets: [] };
      slides.push(cur);
    } else if (line.startsWith('## ')) {
      if (!cur) { cur = { title: fallbackTitle || '演示文稿', bullets: [] }; slides.push(cur); }
      cur.bullets.push(`▍${line.slice(3).trim()}`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!cur) { cur = { title: fallbackTitle || '演示文稿', bullets: [] }; slides.push(cur); }
      cur.bullets.push(line.replace(/^[-*]\s+/, ''));
    } else if (line.startsWith('---') || line === '···') {
      cur = null;
    } else {
      if (!cur) { cur = { title: fallbackTitle || '演示文稿', bullets: [] }; slides.push(cur); }
      cur.bullets.push(line.replace(/^\d+[.、)]\s*/, ''));
    }
  }
  if (!slides.length) slides.push({ title: fallbackTitle || '演示文稿', bullets: ['内容由 OpenBuddy 生成'] });
  return slides;
}

export async function createPptx({ title = '演示文稿', content = '', outPath }) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'OpenBuddy';
  pptx.title = title;
  pptx.theme = { headFontFace: 'PingFang SC', bodyFontFace: 'PingFang SC', lang: 'zh-CN' };
  const slides = parseSlides(content, title);
  slides.forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: idx === 0 ? '0B1220' : 'FFFFFF' };
    const dark = idx === 0;
    slide.addText(s.title, {
      x: 0.7, y: idx === 0 ? 2.1 : 0.5, w: 11.9, h: 1.2, fontSize: idx === 0 ? 40 : 28, bold: true,
      color: dark ? 'FFFFFF' : '111827', fontFace: 'PingFang SC', align: idx === 0 ? 'center' : 'left',
    });
    if (idx === 0 && slides.length > 1) {
      slide.addText('由 OpenBuddy 生成', { x: 0.7, y: 3.5, w: 11.9, h: 0.5, fontSize: 14, color: '9CA3AF', align: 'center' });
    } else if (s.bullets.length) {
      slide.addText(s.bullets.map((b) => ({ text: b, options: { bullet: { code: '25CF' }, breakLine: true } })), {
        x: 0.8, y: idx === 0 ? 3.6 : 1.75, w: 11.7, h: idx === 0 ? 2.4 : 4.8,
        fontSize: idx === 0 ? 18 : 17, color: dark ? 'E5E7EB' : '374151', fontFace: 'PingFang SC', lineSpacingMultiple: 1.3, valign: 'top',
      });
    }
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 6.95, w: 13.333, h: 0.55, fill: { color: idx === 0 ? '111827' : 'F3F4F6' }, line: { color: 'FFFFFF', transparency: 100 } });
    slide.addText(`${idx + 1} / ${slides.length}  ·  OpenBuddy`, { x: 0.5, y: 7.0, w: 12.3, h: 0.42, fontSize: 10, color: '9CA3AF', align: 'right', fontFace: 'PingFang SC' });
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await pptx.writeFile({ fileName: outPath });
  return outPath;
}

export function parseSheetRows(content) {
  const lines = String(content || '').split('\n');
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('|') && lines[i + 1] && isTableSeparator(lines[i + 1])) {
      rows.push(splitTableRow(line));
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) rows.push(splitTableRow(lines[j++]));
      i = j - 1;
      continue;
    }
    if (line.startsWith('|')) { rows.push(splitTableRow(line)); continue; }
    if (line.includes('\t')) { rows.push(line.split('\t').map((c) => c.trim())); continue; }
    if (line.includes(',')) { rows.push(line.split(',').map((c) => c.trim())); continue; }
    rows.push([line]);
  }
  return rows.length ? rows : [['内容'], ['（空）']];
}

export async function createXlsx({ title = '表格', content = '', outPath }) {
  const wb = XLSX.utils.book_new();
  const rows = parseSheetRows(content);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // 自动列宽
  const widths = [];
  for (const row of rows) row.forEach((cell, i) => { widths[i] = Math.max(widths[i] || 8, Math.min(48, String(cell).length * 1.6 + 4)); });
  ws['!cols'] = widths.map((w) => ({ wch: Math.round(w) }));
  XLSX.utils.book_append_sheet(wb, ws, String(title).replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Sheet1');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  XLSX.writeFile(wb, outPath);
  return outPath;
}

export async function createDocumentByFormat(format, opts) {
  if (format === 'docx') return createDocx(opts);
  if (format === 'pptx') return createPptx(opts);
  if (format === 'xlsx') return createXlsx(opts);
  if (format === 'md' || format === 'txt' || format === 'html' || format === 'json' || format === 'csv') {
    fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });
    fs.writeFileSync(opts.outPath, opts.content ?? '', 'utf8');
    return opts.outPath;
  }
  throw new Error(`不支持的文档格式：${format}`);
}
