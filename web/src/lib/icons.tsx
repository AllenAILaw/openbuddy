import React from 'react';
import {
  FileText, Presentation, Table2, Microscope, Code2, ShieldCheck, PenLine, ClipboardList, Scale, Gavel,
  AlignLeft, Languages, LayoutTemplate, CalendarDays, Sigma, Mail, MessageCircle, Headset, Bot, Zap, Send, Bell, Clock,
  FileSpreadsheet, Video, BookOpen, Library, Cloud, FolderKanban, Lightbulb, Plug, Sparkles, Users, TrendingUp,
  Image as ImageIcon, Megaphone, Briefcase, GraduationCap, Palette, Database, BarChart3, Rocket, Stethoscope,
  HeartHandshake, Landmark, ShoppingBag, Globe2, Brain, Compass, Gem, Settings, Search, Film, Music, Camera,
} from 'lucide-react';

const MAP: Record<string, any> = {
  'file-text': FileText, presentation: Presentation, table: Table2, Table2, microscope: Microscope, code: Code2, 'shield-check': ShieldCheck,
  'pen-line': PenLine, 'clipboard-list': ClipboardList, scale: Scale, gavel: Gavel, 'align-left': AlignLeft, languages: Languages,
  layout: LayoutTemplate, 'calendar-days': CalendarDays, sigma: Sigma, mail: Mail, 'message-circle': MessageCircle, headset: Headset,
  bot: Bot, zap: Zap, send: Send, bell: Bell, clock: Clock, 'file-spreadsheet': FileSpreadsheet, video: Video, 'book-open': BookOpen,
  library: Library, cloud: Cloud, 'folder-kanban': FolderKanban, lightbulb: Lightbulb, plug: Plug, sparkles: Sparkles, users: Users,
  'trending-up': TrendingUp, image: ImageIcon, megaphone: Megaphone, briefcase: Briefcase, 'graduation-cap': GraduationCap,
  palette: Palette, database: Database, 'bar-chart': BarChart3, rocket: Rocket, stethoscope: Stethoscope,
  'heart-handshake': HeartHandshake, landmark: Landmark, 'shopping-bag': ShoppingBag, globe: Globe2, brain: Brain,
  compass: Compass, gem: Gem, settings: Settings, search: Search, film: Film, music: Music, camera: Camera,
};

export function DynIcon({ name, size = 16, className, style, strokeWidth = 1.8 }: { name?: string; size?: number; className?: string; style?: React.CSSProperties; strokeWidth?: number }) {
  const Cmp = (name && MAP[name]) || Plug;
  return <Cmp size={size} className={className} style={style} strokeWidth={strokeWidth} />;
}

export const CATEGORY_ICONS: Record<string, string> = {
  内容创作: 'pen-line', 投资分析: 'trending-up', 法律咨询: 'scale', 数据智能: 'bar-chart', 技术工程: 'code',
  产品设计: 'palette', 营销增长: 'megaphone', 教育学习: 'graduation-cap', 销售商务: 'briefcase', 我的专家: 'sparkles',
};
