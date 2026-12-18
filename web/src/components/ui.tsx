import React, { useEffect, useRef, useState } from 'react';
import { X, FileText, FileSpreadsheet, Presentation, Image as ImageIcon, FileCode, FileArchive, FileVideo, FileAudio, File, Check } from 'lucide-react';

export function Modal({
  title, children, onClose, footer, size = 'md', width,
}: {
  title?: React.ReactNode; children: React.ReactNode; onClose: () => void; footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl'; width?: number | string;
}) {
  const sizes: Record<string, number> = { sm: 420, md: 540, lg: 760, xl: 980 };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal-card size-${size}`} style={{ width: width || sizes[size], maxWidth: 'calc(100vw - 32px)' }}>
        {title !== undefined && (
          <div className="modal-head">
            <div className="modal-title">{title}</div>
            <button className="icon-btn sm" onClick={onClose}><X size={17} /></button>
          </div>
        )}
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Switch({ on, checked, onChange, disabled }: { on?: boolean; checked?: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const value = checked !== undefined ? checked : !!on;
  return (
    <button type="button" role="switch" aria-checked={value} disabled={disabled}
      className={`switch ${value ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); if (!disabled) onChange(!value); }}>
      <span className="switch-knob" />
    </button>
  );
}

export function Avatar({ src, name, size = 'md' }: { src?: string; name?: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  const px: Record<string, number> = { xs: 20, sm: 26, md: 34, lg: 48, xl: 72 };
  return (
    <span className={`avatar avatar-${size}`} style={{ width: px[size], height: px[size], fontSize: Math.max(10, px[size] * 0.36) }}>
      {src ? <img src={src} alt="" /> : (name || 'A').trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function Popover({ children, className = '', style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return <div className={`popover ${className}`} style={style} onClick={(e) => e.stopPropagation()}>{children}</div>;
}

export function useClickOutside<T extends HTMLElement>(handler: () => void) {
  const ref = useRef<T | null>(null);
  const cb = useRef(handler);
  cb.current = handler;
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb.current();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  return ref;
}

function extOf(name = '') {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}
const TEXT = ['txt', 'md', 'markdown', 'json', 'csv', 'log', 'yaml', 'yml', 'xml', 'html', 'htm', 'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'css', 'scss', 'sh', 'sql', 'ini', 'conf', 'toml'];
const CODE = ['js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'css', 'scss', 'sh', 'sql', 'json', 'xml', 'yaml', 'yml', 'html', 'htm'];
export function fileKind(name = ''): 'text' | 'code' | 'sheet' | 'slides' | 'doc' | 'image' | 'video' | 'audio' | 'archive' | 'binary' {
  const e = extOf(name);
  if (['xlsx', 'xls', 'numbers', 'csv'].includes(e)) return 'sheet';
  if (['pptx', 'ppt', 'key'].includes(e)) return 'slides';
  if (['docx', 'doc', 'pages', 'rtf', 'pdf', 'md'].includes(e)) return 'doc';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico'].includes(e)) return 'image';
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(e)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'flac'].includes(e)) return 'audio';
  if (['zip', 'tar', 'gz', 'rar', '7z'].includes(e)) return 'archive';
  if (CODE.includes(e)) return 'code';
  if (TEXT.includes(e) || !e) return 'text';
  return 'binary';
}

export function FileIcon({ name, size = 16, className = '', style }: { name: string; size?: number; className?: string; style?: React.CSSProperties }) {
  const k = fileKind(name);
  const common = { size, className, style };
  if (k === 'sheet') return <FileSpreadsheet {...common} color="#118c4f" />;
  if (k === 'slides') return <Presentation {...common} color="#d9541e" />;
  if (k === 'code') return <FileCode {...common} color="#3b6fd8" />;
  if (k === 'image') return <ImageIcon {...common} color="#8e5cd9" />;
  if (k === 'video') return <FileVideo {...common} color="#c0447a" />;
  if (k === 'audio') return <FileAudio {...common} color="#b08027" />;
  if (k === 'archive') return <FileArchive {...common} color="#a06a2c" />;
  if (k === 'doc') return <FileText {...common} color="#2f6fdb" />;
  if (k === 'text') return <FileText {...common} color="#68707d" />;
  return <File {...common} color="#8b8f98" />;
}

export function FileTypeBadge({ name, size = 30 }: { name: string; size?: number }) {
  const k = fileKind(name);
  const map: Record<string, string> = { sheet: '#e7f5ed', slides: '#fdeee6', code: '#eaf1fd', image: '#f4edfd', video: '#fbeaf2', audio: '#faf3e3', archive: '#f6efe5', doc: '#eaf1fd', text: '#eef0f3', binary: '#eef0f3' };
  return (
    <span className="file-type-badge" style={{ width: size, height: size, background: map[k] || '#eef0f3', borderRadius: 7, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <FileIcon name={name} size={Math.round(size * 0.55)} />
    </span>
  );
}

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <span className={`ui-spinner ${className}`} style={{ width: size, height: size }} />;
}

export function EmptyState({ icon, title, hint, children }: { icon?: React.ReactNode; title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="empty-state">
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="empty-title">{title}</div>
      {hint && <div className="empty-hint">{hint}</div>}
      {children && <div style={{ marginTop: 14 }}>{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { value: T; label: React.ReactNode; icon?: React.ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className={`segmented size-${size}`}>
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={`checkbox-row ${disabled ? 'disabled' : ''}`}>
      <button type="button" className={`checkbox ${checked ? 'checked' : ''}`} disabled={disabled} onClick={() => onChange(!checked)}>
        {checked && <Check size={12} strokeWidth={3} />}
      </button>
      {label && <span className="checkbox-label">{label}</span>}
    </label>
  );
}

export function Tag({ children, color = 'gray' }: { children: React.ReactNode; color?: 'gray' | 'green' | 'orange' | 'purple' | 'blue' | 'red' }) {
  return <span className={`tag tag-${color}`}>{children}</span>;
}

export function Field({ label, hint, children, required }: { label?: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; required?: boolean }) {
  return (
    <div className="field">
      {label && <label className="field-label">{label}{required && <span style={{ color: 'var(--red)' }}> *</span>}</label>}
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}
