import type { DateFormat, ISODate, MonthKey } from '../types';

/**
 * Datas de calendário como strings YYYY-MM-DD. Toda aritmética é feita em UTC
 * para não sofrer com fuso horário / horário de verão.
 */

const pad = (n: number, size = 2) => String(n).padStart(size, '0');

export function toISODate(y: number, m: number, d: number): ISODate {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function parseISODate(iso: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function isValidISODate(iso: unknown): iso is ISODate {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { y, m, d } = parseISODate(iso);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m) && y >= 1900 && y <= 2200;
}

export function todayISO(now = new Date()): ISODate {
  return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Data local (do aparelho) de um instante ISO 8601 — evita o "dia seguinte" do UTC à noite. */
export function localDateOf(isoDateTime: string): ISODate {
  const d = new Date(isoDateTime);
  return Number.isNaN(d.getTime()) ? isoDateTime.slice(0, 10) : todayISO(d);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toUTC(iso: ISODate): number {
  const { y, m, d } = parseISODate(iso);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  const dt = new Date(ms);
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(iso: ISODate, n: number): ISODate {
  return fromUTC(toUTC(iso) + n * 86_400_000);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(a) - toUTC(b)) / 86_400_000);
}

/** Soma meses mantendo o dia âncora; dias inexistentes viram o último dia do mês (31 → 30/28). */
export function addMonths(iso: ISODate, n: number, anchorDay?: number): ISODate {
  const { y, m, d } = parseISODate(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return toISODate(ny, nm, day);
}

export function weekday(iso: ISODate): number {
  return new Date(toUTC(iso)).getUTCDay();
}

/* ---------- Meses e períodos ---------- */

export function monthKeyOf(iso: ISODate): MonthKey {
  return iso.slice(0, 7);
}

export function addMonthKey(key: MonthKey, n: number): MonthKey {
  return monthKeyOf(addMonths(`${key}-01`, n));
}

export function compareMonthKey(a: MonthKey, b: MonthKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Lista de meses entre `from` e `to` (inclusivos). */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  let k = from;
  let guard = 0;
  while (k <= to && guard++ < 1200) {
    out.push(k);
    k = addMonthKey(k, 1);
  }
  return out;
}

export interface Period {
  start: ISODate;
  end: ISODate; // inclusivo
}

/**
 * Período financeiro de um mês, respeitando o "primeiro dia do mês financeiro".
 * Ex.: startDay = 5 → o mês 2026-03 vai de 05/03 a 04/04.
 */
export function periodOf(key: MonthKey, startDay = 1): Period {
  const day = Math.min(Math.max(1, Math.trunc(startDay)), 28);
  const start = `${key}-${pad(day)}`;
  const end = addDays(addMonths(start, 1), -1);
  return { start, end };
}

/** Mês financeiro ao qual uma data pertence. */
export function financialMonthOf(iso: ISODate, startDay = 1): MonthKey {
  const { d } = parseISODate(iso);
  const key = monthKeyOf(iso);
  return d >= Math.min(Math.max(1, startDay), 28) ? key : addMonthKey(key, -1);
}

export function inPeriod(iso: ISODate, p: Period): boolean {
  return iso >= p.start && iso <= p.end;
}

/* ---------- Formatação ---------- */

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function formatDate(iso: ISODate, fmt: DateFormat = 'dd/MM/yyyy'): string {
  if (!iso) return '';
  const { y, m, d } = parseISODate(iso);
  switch (fmt) {
    case 'yyyy-MM-dd':
      return iso;
    case 'MM/dd/yyyy':
      return `${pad(m)}/${pad(d)}/${y}`;
    case 'd MMM yyyy':
      return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
    default:
      return `${pad(d)}/${pad(m)}/${y}`;
  }
}

export function monthLabel(key: MonthKey, style: 'long' | 'short' = 'long'): string {
  const [y, m] = key.split('-').map(Number);
  if (style === 'short') return `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}`;
  const name = MONTHS[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} de ${y}`;
}

export function monthName(m: number, short = false): string {
  return short ? MONTHS_SHORT[m - 1] : MONTHS[m - 1];
}

/** "Hoje", "Ontem", "segunda-feira, 3 de março" */
export function relativeDayLabel(iso: ISODate, today = todayISO()): string {
  const diff = diffDays(today, iso);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  if (diff === -1) return 'Amanhã';
  const { y, m, d } = parseISODate(iso);
  const base = `${WEEKDAYS[weekday(iso)]}, ${d} de ${MONTHS[m - 1]}`;
  return y === parseISODate(today).y ? base : `${base} de ${y}`;
}

/** "Terça-feira, 8 de dezembro" */
export function longDateLabel(iso: ISODate): string {
  const { m, d } = parseISODate(iso);
  const w = WEEKDAYS[weekday(iso)];
  return `${w[0].toUpperCase()}${w.slice(1)}, ${d} de ${MONTHS[m - 1]}`;
}

export function formatDateTime(isoDateTime: string): string {
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return '—';
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} às ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
