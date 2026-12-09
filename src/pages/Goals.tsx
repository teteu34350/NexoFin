import { Plus, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GoalForm } from '../components/goals/GoalForm';
import { EmptyState, ProgressBar } from '../components/ui/Controls';
import { IconChip } from '../components/ui/Icons';
import { Money } from '../components/ui/Money';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { useGoalContributions, useGoals } from '../hooks/useData';
import type { Goal } from '../types';
import { formatPercent } from '../utils/money';
import { GOAL_STATUS_LABEL, goalProgress, type GoalProgress } from '../utils/goals';

const STATUS_TONE: Record<GoalProgress['status'], string> = {
  completed: 'success',
  'on-track': 'success',
  late: 'warning',
  overdue: 'danger',
  'no-deadline': '',
  'no-pace': '',
};

function GoalCard({ goal, p }: { goal: Goal; p: GoalProgress }) {
  return (
    <Link to={`/metas/${goal.id}`} className="card stack" style={{ color: 'inherit', gap: 14 }}>
      <div className="row" style={{ gap: 12 }}>
        {goal.image ? <img src={goal.image} alt="" className="goal-cover" /> : <IconChip name={goal.icon} color={goal.color} size={48} />}
        <div className="grow">
          <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.name}</h3>
          <span className={`badge ${STATUS_TONE[p.status]}`}>{GOAL_STATUS_LABEL[p.status]}</span>
        </div>
        <strong className="num">{formatPercent(p.percent)}</strong>
      </div>
      <ProgressBar value={p.percent} color={goal.color} label={`Progresso de ${goal.name}`} />
      <div className="row-between small">
        <span>
          <Money value={p.saved} /> <span className="subtle">de</span> <Money value={goal.targetAmount} />
        </span>
        {p.monthlyNeeded !== null && !p.completed && (
          <span className="muted">
            <Money value={p.monthlyNeeded} />
            /mês
          </span>
        )}
      </div>
    </Link>
  );
}

export default function Goals() {
  const goals = useGoals();
  const contributions = useGoalContributions();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (params.get('nova')) {
      setCreating(true);
      params.delete('nova');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const items = useMemo(() => {
    if (!goals || !contributions) return [];
    return goals
      .map((g) => ({ goal: g, p: goalProgress(g, contributions.filter((c) => c.goalId === g.id)) }))
      .sort((a, b) => Number(a.p.completed) - Number(b.p.completed) || (a.goal.deadline ?? '9999').localeCompare(b.goal.deadline ?? '9999'));
  }, [goals, contributions]);

  const active = items.filter((i) => !i.goal.archived);
  const archived = items.filter((i) => i.goal.archived);
  const totalSaved = active.reduce((s, i) => s + i.p.saved, 0);
  const totalTarget = active.reduce((s, i) => s + i.goal.targetAmount, 0);

  return (
    <div className="page">
      <PageHeader
        title="Metas"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
              <Plus size={16} /> Nova meta
            </button>
          </>
        }
      />
      {active.length > 0 && (
        <section className="hero">
          <div className="hero-label">Guardado para suas metas</div>
          <div className="hero-value">
            <Money value={totalSaved} />
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            de <Money value={totalTarget} /> no total · {active.filter((i) => i.p.completed).length} de {active.length} concluídas
          </div>
        </section>
      )}
      {goals && goals.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Target size={24} />}
            title="Crie sua primeira meta"
            text="Notebook, moto, viagem, reserva de emergência… O NexoFin calcula quanto guardar por mês e quando você vai chegar lá."
            action={
              <button className="btn btn-primary" onClick={() => setCreating(true)}>
                <Plus size={16} /> Nova meta
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid-2">
          {active.map(({ goal, p }) => (
            <GoalCard key={goal.id} goal={goal} p={p} />
          ))}
        </div>
      )}
      {archived.length > 0 && (
        <section className="stack">
          <h2 className="muted">Arquivadas</h2>
          <div className="grid-2" style={{ opacity: 0.7 }}>
            {archived.map(({ goal, p }) => (
              <GoalCard key={goal.id} goal={goal} p={p} />
            ))}
          </div>
        </section>
      )}
      {creating && <GoalForm onClose={() => setCreating(false)} />}
    </div>
  );
}
