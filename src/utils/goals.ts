import type { Cents, Goal, GoalContribution, ISODate } from '../types';
import { addDays, addMonths, diffDays, localDateOf, todayISO } from './dates';

export interface GoalProgress {
  saved: Cents;
  remaining: Cents;
  percent: number; // 0–100
  completed: boolean;
  daysLeft: number | null;
  monthsLeft: number | null;
  /** Quanto guardar por mês / semana para cumprir o prazo. */
  monthlyNeeded: Cents | null;
  weeklyNeeded: Cents | null;
  /** Ritmo atual: média mensal líquida de aportes (últimos 90 dias ou desde a criação). */
  monthlyPace: Cents;
  estimatedDate: ISODate | null;
  status: 'completed' | 'on-track' | 'late' | 'overdue' | 'no-deadline' | 'no-pace';
}

export function goalSaved(contribs: GoalContribution[]): Cents {
  return contribs.reduce((sum, c) => sum + (c.kind === 'deposit' ? c.amount : -c.amount), 0);
}

/** Meses fracionários entre duas datas (30,44 dias = 1 mês). */
export function monthsBetween(from: ISODate, to: ISODate): number {
  return diffDays(to, from) / 30.4375;
}

/** Ritmo mensal de economia baseado nos aportes recentes. */
export function monthlyPace(goal: Pick<Goal, 'createdAt'>, contribs: GoalContribution[], today = todayISO()): Cents {
  if (!contribs.length) return 0;
  const created = localDateOf(goal.createdAt);
  const firstContribution = contribs.reduce((min, c) => (c.date < min ? c.date : min), contribs[0].date);
  const since = [created, firstContribution].sort()[0];
  const windowStart = addDays(today, -90);
  const start = since > windowStart ? since : windowStart;
  const net = contribs.filter((c) => c.date >= start && c.date <= today).reduce((s, c) => s + (c.kind === 'deposit' ? c.amount : -c.amount), 0);
  // Mínimo de 1 mês para não superestimar um aporte feito hoje.
  const months = Math.max(1, monthsBetween(start, today));
  return Math.round(net / months);
}

/** Data em que a meta será alcançada guardando `perMonth` por mês. */
export function projectCompletion(remaining: Cents, perMonth: Cents, from = todayISO()): ISODate | null {
  if (remaining <= 0) return from;
  if (perMonth <= 0) return null;
  const months = remaining / perMonth;
  if (months > 1200) return null;
  const whole = Math.floor(months);
  const extraDays = Math.ceil((months - whole) * 30.4375);
  return addDays(addMonths(from, whole), extraDays);
}

export function goalProgress(goal: Goal, contribs: GoalContribution[], today = todayISO()): GoalProgress {
  const saved = goalSaved(contribs);
  const remaining = Math.max(0, goal.targetAmount - saved);
  const pct = goal.targetAmount > 0 ? Math.min(100, Math.max(0, (saved / goal.targetAmount) * 100)) : 0;
  const completed = saved >= goal.targetAmount && goal.targetAmount > 0;
  const pace = monthlyPace(goal, contribs, today);
  const estimatedDate = completed ? today : projectCompletion(remaining, pace, today);

  let daysLeft: number | null = null;
  let monthsLeft: number | null = null;
  let monthlyNeeded: Cents | null = null;
  let weeklyNeeded: Cents | null = null;
  if (goal.deadline) {
    daysLeft = diffDays(goal.deadline, today);
    monthsLeft = Math.max(0, monthsBetween(today, goal.deadline));
    if (!completed) {
      if (daysLeft <= 0) {
        monthlyNeeded = remaining;
        weeklyNeeded = remaining;
      } else {
        monthlyNeeded = Math.ceil(remaining / Math.max(1, monthsLeft));
        weeklyNeeded = Math.ceil(remaining / Math.max(1, daysLeft / 7));
      }
    }
  }

  let status: GoalProgress['status'];
  if (completed) status = 'completed';
  else if (goal.deadline && daysLeft !== null && daysLeft < 0) status = 'overdue';
  else if (!goal.deadline) status = 'no-deadline';
  else if (!estimatedDate) status = 'no-pace';
  else status = estimatedDate <= goal.deadline ? 'on-track' : 'late';

  return {
    saved,
    remaining,
    percent: pct,
    completed,
    daysLeft,
    monthsLeft,
    monthlyNeeded,
    weeklyNeeded,
    monthlyPace: pace,
    estimatedDate,
    status,
  };
}

export const GOAL_STATUS_LABEL: Record<GoalProgress['status'], string> = {
  completed: 'Meta concluída',
  'on-track': 'Dentro do prazo',
  late: 'Ritmo abaixo do necessário',
  overdue: 'Prazo encerrado',
  'no-deadline': 'Sem prazo definido',
  'no-pace': 'Sem aportes recentes',
};

/** Simulação: guardando X por mês, quanto tempo leva? */
export function simulateSavings(target: Cents, current: Cents, perMonth: Cents, monthlyRatePct = 0) {
  const remaining = Math.max(0, target - current);
  if (remaining === 0) return { months: 0, totalDeposited: 0, interest: 0 };
  if (perMonth <= 0 && monthlyRatePct <= 0) return null;
  const r = monthlyRatePct / 100;
  let balance = current;
  let months = 0;
  let deposited = 0;
  while (balance < target && months < 1200) {
    balance = balance * (1 + r) + perMonth;
    deposited += perMonth;
    months++;
  }
  if (balance < target) return null;
  return { months, totalDeposited: deposited, interest: Math.round(balance - current - deposited) };
}
