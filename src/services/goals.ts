import { db } from '../db/database';
import type { Goal, GoalContribution, ISODate } from '../types';
import { todayISO } from '../utils/dates';
import { goalSaved } from '../utils/goals';
import { newId, nowISO } from '../utils/id';
import { goalContributionSchema, goalSchema, validate } from './schemas';

export const GOAL_CATEGORIES = ['Tecnologia', 'Veículo', 'Viagem', 'Reserva de emergência', 'Imóvel', 'Educação', 'Casamento', 'Saúde', 'Outro'];

export interface GoalInput {
  name: string;
  description?: string;
  targetAmount: number;
  deadline?: ISODate;
  category: string;
  icon: string;
  image?: string;
  color: string;
}

/** Cria/atualiza uma meta. `initialSaved` (apenas na criação) vira o primeiro aporte. */
export async function saveGoal(input: GoalInput, id?: string, initialSaved = 0): Promise<Goal> {
  const now = nowISO();
  const existing = id ? await db.goals.get(id) : undefined;
  const record = validate(goalSchema, {
    ...input,
    name: input.name.trim(),
    description: input.description?.trim() || undefined,
    deadline: input.deadline || undefined,
    image: input.image || undefined,
    archived: existing?.archived ?? false,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Goal;
  await db.transaction('rw', db.goals, db.goalContributions, async () => {
    await db.goals.put(record);
    if (!existing && initialSaved > 0) {
      await db.goalContributions.add({
        id: newId(),
        goalId: record.id,
        kind: 'deposit',
        amount: initialSaved,
        date: todayISO(),
        note: 'Valor já acumulado',
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  return record;
}

export async function setGoalArchived(id: string, archived: boolean) {
  await db.goals.update(id, { archived, updatedAt: nowISO() });
}

export async function deleteGoal(id: string) {
  await db.transaction('rw', db.goals, db.goalContributions, async () => {
    await db.goalContributions.where('goalId').equals(id).delete();
    await db.goals.delete(id);
  });
}

export async function addContribution(goalId: string, kind: 'deposit' | 'withdraw', amount: number, date: ISODate, note?: string): Promise<GoalContribution> {
  return db.transaction('rw', db.goals, db.goalContributions, async () => {
    if (!(await db.goals.get(goalId))) throw new Error('Meta não encontrada.');
    if (kind === 'withdraw') {
      const saved = goalSaved(await db.goalContributions.where('goalId').equals(goalId).toArray());
      if (amount > saved) throw new Error('A retirada é maior que o valor acumulado na meta.');
    }
    const now = nowISO();
    const record = validate(goalContributionSchema, {
      id: newId(),
      goalId,
      kind,
      amount,
      date,
      note: note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    }) as GoalContribution;
    await db.goalContributions.add(record);
    return record;
  });
}

export async function deleteContribution(id: string) {
  await db.goalContributions.delete(id);
}
