import type { MonthPoint } from '../utils/finance';
import { monthLabel } from '../utils/dates';
import type { ReportCategoryRow } from './buildReport';

/**
 * Desenha gráficos simples em <canvas> para embutir como imagem na planilha
 * (o formato .xlsx gerado no navegador não suporta gráficos nativos editáveis).
 * Retorna data URLs PNG, ou null fora do navegador.
 */

const INK = '#1f2328';
const MUTED = '#6b7280';
const GRID = '#e5e7eb';
const INCOME = '#008a17';
const EXPENSE = '#ec4647';
const FONT = '"Segoe UI", Inter, system-ui, sans-serif';

function canvas(width: number, height: number) {
  if (typeof document === 'undefined') return null;
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = width * scale;
  c.height = height * scale;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  return { c, ctx };
}

function roundedBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100);

/** Barras horizontais: despesas por categoria (top 7 + "Outros"). */
export function categoryBarsPng(rows: ReportCategoryRow[], currency: string, title = 'Despesas por categoria'): string | null {
  if (!rows.length) return null;
  const top = rows.slice(0, 7);
  const rest = rows.slice(7).reduce((s, r) => s + r.total, 0);
  const data = rest ? [...top, { name: 'Outros', total: rest, color: '#8a8f98', share: 0 }] : top;
  const width = 640;
  const rowH = 34;
  const height = 70 + data.length * rowH + 20;
  const cv = canvas(width, height);
  if (!cv) return null;
  const { c, ctx } = cv;
  ctx.fillStyle = INK;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText(title, 24, 34);
  const max = Math.max(...data.map((d) => d.total));
  const labelW = 170;
  const valueW = 110;
  const barMax = width - 24 - labelW - valueW - 24;
  data.forEach((d, i) => {
    const y = 62 + i * rowH;
    ctx.fillStyle = MUTED;
    ctx.font = `13px ${FONT}`;
    ctx.textBaseline = 'middle';
    const name = d.name.length > 22 ? `${d.name.slice(0, 21)}…` : d.name;
    ctx.fillText(name, 24, y + 12);
    ctx.fillStyle = d.color;
    roundedBar(ctx, 24 + labelW, y + 2, Math.max(3, (d.total / max) * barMax), 20, 4);
    ctx.fillStyle = INK;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(money(d.total, currency), 24 + labelW + Math.max(3, (d.total / max) * barMax) + 8, y + 12);
  });
  return c.toDataURL('image/png');
}

/** Colunas agrupadas: entradas × despesas por mês. */
export function monthlyBarsPng(points: MonthPoint[], currency: string): string | null {
  if (!points.length || points.every((p) => !p.income && !p.expense)) return null;
  const data = points.slice(-12);
  const width = 640;
  const height = 320;
  const cv = canvas(width, height);
  if (!cv) return null;
  const { c, ctx } = cv;
  ctx.fillStyle = INK;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText('Entradas × despesas por mês', 24, 34);

  // Legenda
  const legend = [
    ['Entradas', INCOME],
    ['Despesas', EXPENSE],
  ] as const;
  let lx = width - 200;
  for (const [label, color] of legend) {
    ctx.fillStyle = color;
    roundedBar(ctx, lx, 24, 10, 10, 2);
    ctx.fillStyle = MUTED;
    ctx.font = `12px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + 16, 29);
    lx += 90;
  }

  const left = 84;
  const right = width - 20;
  const top = 60;
  const bottom = height - 40;
  const max = Math.max(1, ...data.flatMap((p) => [p.income, p.expense]));
  const ticks = 4;
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= ticks; i++) {
    const y = bottom - ((bottom - top) * i) / ticks;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(money((max * i) / ticks, currency), left - 8, y);
  }
  ctx.textAlign = 'left';
  const slot = (right - left) / data.length;
  const barW = Math.min(22, slot / 3);
  data.forEach((p, i) => {
    const cx = left + slot * i + slot / 2;
    const hI = ((bottom - top) * p.income) / max;
    const hE = ((bottom - top) * p.expense) / max;
    ctx.fillStyle = INCOME;
    if (hI > 0) roundedBar(ctx, cx - barW - 1, bottom - hI, barW, hI, 4);
    ctx.fillStyle = EXPENSE;
    if (hE > 0) roundedBar(ctx, cx + 1, bottom - hE, barW, hE, 4);
    ctx.fillStyle = MUTED;
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(monthLabel(p.month, 'short'), cx, bottom + 16);
    ctx.textAlign = 'left';
  });
  return c.toDataURL('image/png');
}
