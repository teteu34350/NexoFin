import type { Frequency, ISODate, Recurrence } from '../types';
import { addDays, addMonths, parseISODate } from './dates';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

/** n-ésima ocorrência (0 = data inicial). Mensal/anual preservam o dia (31 → último dia do mês). */
export function nthOccurrence(startDate: ISODate, frequency: Frequency, n: number): ISODate {
  switch (frequency) {
    case 'weekly':
      return addDays(startDate, 7 * n);
    case 'biweekly':
      return addDays(startDate, 14 * n);
    case 'monthly':
      return addMonths(startDate, n, parseISODate(startDate).d);
    case 'yearly':
      return addMonths(startDate, 12 * n, parseISODate(startDate).d);
  }
}

/**
 * Ocorrências de uma recorrência no intervalo [from, to] (inclusivo),
 * limitadas pela data final, se houver.
 */
export function occurrencesBetween(
  rec: Pick<Recurrence, 'startDate' | 'endDate' | 'frequency'>,
  from: ISODate,
  to: ISODate,
  limit = 1000,
): ISODate[] {
  const out: ISODate[] = [];
  const last = rec.endDate && rec.endDate < to ? rec.endDate : to;
  if (last < rec.startDate) return out;
  // Pula rapidamente até perto de `from`
  let n = estimateIndex(rec.startDate, rec.frequency, from);
  while (n > 0 && nthOccurrence(rec.startDate, rec.frequency, n) >= from) n--;
  for (let guard = 0; guard < limit + 400; guard++) {
    const date = nthOccurrence(rec.startDate, rec.frequency, n);
    if (date > last) break;
    if (date >= from) {
      out.push(date);
      if (out.length >= limit) break;
    }
    n++;
  }
  return out;
}

function estimateIndex(start: ISODate, freq: Frequency, target: ISODate): number {
  if (target <= start) return 0;
  const a = parseISODate(start);
  const b = parseISODate(target);
  const months = (b.y - a.y) * 12 + (b.m - a.m);
  const days = months * 30;
  switch (freq) {
    case 'weekly':
      return Math.max(0, Math.floor(days / 7) - 2);
    case 'biweekly':
      return Math.max(0, Math.floor(days / 14) - 2);
    case 'monthly':
      return Math.max(0, months - 1);
    case 'yearly':
      return Math.max(0, Math.floor(months / 12) - 1);
  }
}

/** Próxima ocorrência a partir de uma data (inclusiva). */
export function nextOccurrence(rec: Pick<Recurrence, 'startDate' | 'endDate' | 'frequency'>, from: ISODate): ISODate | null {
  const far = addMonths(from, 13);
  return occurrencesBetween(rec, from, far, 1)[0] ?? null;
}

/** Valor mensal equivalente (para previsões). */
export function monthlyEquivalent(amount: number, freq: Frequency): number {
  switch (freq) {
    case 'weekly':
      return Math.round((amount * 52) / 12);
    case 'biweekly':
      return Math.round((amount * 26) / 12);
    case 'monthly':
      return amount;
    case 'yearly':
      return Math.round(amount / 12);
  }
}
