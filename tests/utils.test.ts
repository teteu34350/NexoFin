import { describe, expect, it } from 'vitest';
import { addMonths, financialMonthOf, formatDate, periodOf } from '../src/utils/dates';
import { formatMoney, parseMoney, validateAmount } from '../src/utils/money';
import { nthOccurrence, occurrencesBetween } from '../src/utils/recurrence';
import { goalProgress, projectCompletion, simulateSavings } from '../src/utils/goals';
import type { Goal, GoalContribution } from '../src/types';

describe('parseMoney', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234.56', 123456],
    ['R$ 12', 1200],
    ['12,5', 1250],
    ['1.234', 123400],
    ['1.234.567,89', 123456789],
    ['0,99', 99],
    ['  45 ', 4500],
  ])('%s → %i', (input, cents) => expect(parseMoney(input)).toBe(cents));

  it.each(['', 'abc', '12,345,6', '1.2.3', '--5', '1,2,3'])('rejeita %s', (input) => expect(parseMoney(input)).toBeNull());

  it('valida limites', () => {
    expect(validateAmount(0)).toBeTruthy();
    expect(validateAmount(-5)).toBeTruthy();
    expect(validateAmount(null)).toBeTruthy();
    expect(validateAmount(100)).toBeNull();
  });

  it('formata em reais', () => {
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
  });
});

describe('datas', () => {
  it('soma meses preservando fim de mês', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('período financeiro com dia inicial', () => {
    expect(periodOf('2026-03', 5)).toEqual({ start: '2026-03-05', end: '2026-04-04' });
    expect(periodOf('2026-12', 1)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(financialMonthOf('2026-04-03', 5)).toBe('2026-03');
    expect(financialMonthOf('2026-04-05', 5)).toBe('2026-04');
  });
  it('formata datas', () => {
    expect(formatDate('2026-03-09')).toBe('09/03/2026');
    expect(formatDate('2026-03-09', 'MM/dd/yyyy')).toBe('03/09/2026');
  });
});

describe('recorrências', () => {
  it('mensal no dia 31 respeita meses curtos e volta ao dia 31', () => {
    expect([0, 1, 2, 3].map((n) => nthOccurrence('2026-01-31', 'monthly', n))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('semanal, quinzenal e anual', () => {
    expect(nthOccurrence('2026-01-01', 'weekly', 2)).toBe('2026-01-15');
    expect(nthOccurrence('2026-01-01', 'biweekly', 2)).toBe('2026-01-29');
    expect(nthOccurrence('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
  });
  it('lista ocorrências no intervalo e respeita data final', () => {
    const rec = { startDate: '2026-01-10', frequency: 'monthly' as const, endDate: '2026-04-10' };
    expect(occurrencesBetween(rec, '2026-02-01', '2026-12-31')).toEqual(['2026-02-10', '2026-03-10', '2026-04-10']);
    expect(occurrencesBetween({ ...rec, endDate: undefined }, '2030-01-01', '2030-02-28')).toEqual(['2030-01-10', '2030-02-10']);
  });
});

describe('metas', () => {
  const goal: Goal = { id: 'g', name: 'Notebook', targetAmount: 600000, deadline: '2027-06-01', category: 'Tecnologia', icon: 'laptop', color: '#000', archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
  const c = (date: string, amount: number, kind: 'deposit' | 'withdraw' = 'deposit'): GoalContribution => ({ id: date + kind, goalId: 'g', kind, amount, date, createdAt: '', updatedAt: '' });

  it('calcula progresso, falta, necessidade mensal e status', () => {
    const p = goalProgress(goal, [c('2026-09-01', 50000), c('2026-10-01', 50000), c('2026-11-01', 50000), c('2026-11-15', 10000, 'withdraw')], '2026-12-01');
    expect(p.saved).toBe(140000);
    expect(p.remaining).toBe(460000);
    expect(p.percent).toBeCloseTo(23.33, 1);
    expect(p.monthlyNeeded).toBeGreaterThan(0);
    expect(p.weeklyNeeded).toBeGreaterThan(0);
    expect(p.monthlyPace).toBeGreaterThan(0);
    expect(p.estimatedDate).not.toBeNull();
    expect(['on-track', 'late']).toContain(p.status);
  });

  it('projeção e simulação', () => {
    expect(projectCompletion(100000, 50000, '2026-01-15')).toBe('2026-03-15');
    expect(projectCompletion(100000, 0)).toBeNull();
    expect(simulateSavings(120000, 0, 10000)?.months).toBe(12);
    expect(simulateSavings(120000, 0, 0)).toBeNull();
  });

  it('meta concluída', () => {
    expect(goalProgress(goal, [c('2026-01-02', 600000)], '2026-02-01').status).toBe('completed');
  });
});

import { dailyExpenses, groupExpenses } from '../src/utils/finance';
import type { Transaction } from '../src/types';

describe('agrupamento de gastos', () => {
  const tx = (id: string, date: string, amount: number, categoryId: string, paymentMethod: Transaction['paymentMethod'] = 'pix', type: Transaction['type'] = 'expense'): Transaction => ({
    id, type, description: id, amount, date, accountId: 'a', categoryId, paymentMethod, createdAt: '', updatedAt: '',
  });
  const txs = [
    tx('mercado', '2026-03-02', 10000, 'food'),
    tx('feira', '2026-03-05', 5000, 'food', 'cash'),
    tx('uber', '2026-03-05', 3000, 'transport'),
    tx('salario', '2026-03-05', 900000, 'salary', undefined, 'income'),
    tx('mercado-fev', '2026-02-10', 20000, 'food'),
  ];
  const period = { start: '2026-03-01', end: '2026-03-31' };
  const prev = { start: '2026-02-01', end: '2026-02-28' };

  it('agrupa por categoria, ordena e compara com o mês anterior', () => {
    const g = groupExpenses(txs, period, 'category', prev);
    expect(g.map((x) => [x.key, x.total, x.count, x.previous])).toEqual([
      ['food', 15000, 2, 20000],
      ['transport', 3000, 1, 0],
    ]);
    expect(g[0].transactions.map((t) => t.id)).toEqual(['mercado', 'feira']);
  });

  it('agrupa por forma de pagamento e ignora entradas', () => {
    const g = groupExpenses(txs, period, 'paymentMethod');
    expect(g.map((x) => [x.key, x.total])).toEqual([['pix', 13000], ['cash', 5000]]);
  });

  it('soma gastos por dia', () => {
    const d = dailyExpenses(txs, { start: '2026-03-01', end: '2026-03-05' });
    expect(d.map((x) => x.total)).toEqual([0, 10000, 0, 0, 8000]);
  });
});
