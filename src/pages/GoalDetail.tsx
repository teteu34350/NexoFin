import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, ArrowLeft, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ContributionForm } from '../components/goals/ContributionForm';
import { GoalForm } from '../components/goals/GoalForm';
import { ProgressBar } from '../components/ui/Controls';
import { IconChip } from '../components/ui/Icons';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PrivacyToggle } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { db } from '../db/database';
import { deleteContribution, deleteGoal, setGoalArchived } from '../services/goals';
import { diffDays, formatDate, localDateOf, todayISO } from '../utils/dates';
import { GOAL_STATUS_LABEL, goalProgress, projectCompletion } from '../utils/goals';
import { centsToInput, formatPercent, parseMoney } from '../utils/money';

function months(n: number) {
  if (n < 1) return 'menos de 1 mês';
  const y = Math.floor(n / 12);
  const m = Math.round(n % 12);
  const parts = [];
  if (y) parts.push(`${y} ${y === 1 ? 'ano' : 'anos'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'mês' : 'meses'}`);
  return parts.join(' e ');
}

export default function GoalDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useApp();
  const { confirm, toast, error } = useFeedback();
  const goal = useLiveQuery(() => db.goals.get(id), [id]);
  const contributions = useLiveQuery(() => db.goalContributions.where('goalId').equals(id).toArray(), [id]);
  const [editing, setEditing] = useState(false);
  const [contrib, setContrib] = useState<'deposit' | 'withdraw' | null>(null);
  const [simValue, setSimValue] = useState<string | null>(null);

  const p = useMemo(() => (goal && contributions ? goalProgress(goal, contributions) : null), [goal, contributions]);

  if (goal === undefined || !contributions) return <div className="page" aria-busy="true" />;
  if (!goal || !p) {
    return (
      <div className="page">
        <p className="muted">Meta não encontrada.</p>
        <Link to="/metas">Voltar para metas</Link>
      </div>
    );
  }

  const today = todayISO();
  const defaultSim = p.monthlyPace > 0 ? p.monthlyPace : (p.monthlyNeeded ?? 10000);
  const simCents = simValue === null ? defaultSim : (parseMoney(simValue) ?? 0);
  const simDate = projectCompletion(p.remaining, simCents, today);
  const simMonths = simCents > 0 ? p.remaining / simCents : null;
  const history = [...contributions].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const remove = async () => {
    const ok = await confirm({ title: `Excluir a meta “${goal.name}”?`, message: 'A meta e todo o histórico de aportes serão apagados.', confirmLabel: 'Excluir', danger: true });
    if (!ok) return;
    try {
      await deleteGoal(goal.id);
      toast('Meta excluída');
      navigate('/metas');
    } catch (e) {
      error(e);
    }
  };

  return (
    <div className="page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => navigate('/metas')} aria-label="Voltar">
          <ArrowLeft size={20} />
        </button>
        <div className="topbar-actions">
          <PrivacyToggle />
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Editar meta" title="Editar">
            <Pencil size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={async () => {
              await setGoalArchived(goal.id, !goal.archived);
              toast(goal.archived ? 'Meta reativada' : 'Meta arquivada');
            }}
            aria-label={goal.archived ? 'Reativar meta' : 'Arquivar meta'}
            title={goal.archived ? 'Reativar' : 'Arquivar'}
          >
            {goal.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
          </button>
          <button className="icon-btn" onClick={remove} aria-label="Excluir meta" title="Excluir" style={{ color: 'var(--expense)' }}>
            <Trash2 size={18} />
          </button>
        </div>
      </header>

      <section className="stack" style={{ gap: 16 }}>
        <div className="row" style={{ gap: 14 }}>
          {goal.image ? <img src={goal.image} alt="" className="goal-cover" style={{ width: 64, height: 64, borderRadius: 18 }} /> : <IconChip name={goal.icon} color={goal.color} size={56} />}
          <div className="grow">
            <h1 style={{ fontSize: 24 }}>{goal.name}</h1>
            <div className="small muted">
              {goal.category} · criada em {formatDate(localDateOf(goal.createdAt), settings.dateFormat)}
            </div>
          </div>
        </div>
        {goal.description && <p className="muted">{goal.description}</p>}
        <div>
          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <div className="hero-value" style={{ fontSize: 34 }}>
              <Money value={p.saved} />
            </div>
            <strong style={{ fontSize: 20 }} className="num">
              {formatPercent(p.percent)}
            </strong>
          </div>
          <div className="small muted" style={{ marginBottom: 10 }}>
            de <Money value={goal.targetAmount} />
          </div>
          <ProgressBar value={p.percent} color={goal.color} size="lg" label="Progresso da meta" />
        </div>
        <div className="row" style={{ gap: 10 }}>
          <button className="btn btn-primary grow" onClick={() => setContrib('deposit')}>
            <Plus size={16} /> Guardar
          </button>
          <button className="btn btn-secondary grow" onClick={() => setContrib('withdraw')} disabled={p.saved <= 0}>
            <Minus size={16} /> Retirar
          </button>
        </div>
      </section>

      <section className="stats">
        <div className="stat">
          <div className="stat-label">Falta</div>
          <div className="stat-value">
            <Money value={p.remaining} />
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Prazo</div>
          <div className="stat-value" style={{ fontSize: 16 }}>
            {goal.deadline ? formatDate(goal.deadline, settings.dateFormat) : 'Sem prazo'}
          </div>
          {p.daysLeft !== null && <div className="stat-foot">{p.daysLeft >= 0 ? `${p.daysLeft} dias restantes` : `encerrado há ${-p.daysLeft} dias`}</div>}
        </div>
        <div className="stat">
          <div className="stat-label">Guardar por mês</div>
          <div className="stat-value">{p.monthlyNeeded !== null ? <Money value={p.monthlyNeeded} /> : '—'}</div>
          <div className="stat-foot">para cumprir o prazo</div>
        </div>
        <div className="stat">
          <div className="stat-label">Guardar por semana</div>
          <div className="stat-value">{p.weeklyNeeded !== null ? <Money value={p.weeklyNeeded} /> : '—'}</div>
        </div>
      </section>

      <section className="card stack">
        <div className="row-between">
          <h2>Seu ritmo atual</h2>
          <span className={`badge ${p.status === 'on-track' || p.status === 'completed' ? 'success' : p.status === 'late' ? 'warning' : p.status === 'overdue' ? 'danger' : ''}`}>{GOAL_STATUS_LABEL[p.status]}</span>
        </div>
        {p.completed ? (
          <p>Parabéns! Você alcançou esta meta. 🎉</p>
        ) : p.monthlyPace > 0 ? (
          <p className="muted">
            Você tem guardado em média <strong style={{ color: 'var(--text)' }}><Money value={p.monthlyPace} /></strong> por mês. Nesse ritmo, chega lá em{' '}
            <strong style={{ color: 'var(--text)' }}>{p.estimatedDate ? formatDate(p.estimatedDate, settings.dateFormat) : '—'}</strong>
            {p.estimatedDate && ` (${months(diffDays(p.estimatedDate, today) / 30.4375)})`}.
            {p.status === 'late' && p.monthlyNeeded !== null && (
              <>
                {' '}
                Para cumprir o prazo, aumente para <Money value={p.monthlyNeeded} /> por mês.
              </>
            )}
          </p>
        ) : (
          <p className="muted">Registre aportes para o NexoFin estimar quando você vai alcançar esta meta.</p>
        )}
      </section>

      {!p.completed && (
        <section className="card stack">
          <h2>E se eu guardar…</h2>
          <div className="field">
            <span className="field-label">Valor por mês</span>
            <MoneyInput value={simValue ?? centsToInput(defaultSim)} onChange={setSimValue} compact label="Valor guardado por mês" />
          </div>
          {simCents > 0 && simDate ? (
            <p>
              Você alcança <strong>{goal.name}</strong> em <strong>{formatDate(simDate, settings.dateFormat)}</strong>
              <span className="muted"> — {simMonths !== null ? months(simMonths) : ''}</span>.
              {goal.deadline && (simDate <= goal.deadline ? <span className="income"> Dentro do prazo.</span> : <span className="expense"> Depois do prazo.</span>)}
            </p>
          ) : (
            <p className="muted">Informe um valor maior que zero.</p>
          )}
        </section>
      )}

      <section className="stack">
        <h2>Histórico</h2>
        {history.length === 0 ? (
          <p className="muted small">Nenhum aporte ainda.</p>
        ) : (
          <div className="card-flat list">
            {history.map((c) => (
              <div key={c.id} className="list-item">
                <span className={`icon-chip ${c.kind === 'deposit' ? 'income' : 'expense'}`}>{c.kind === 'deposit' ? <Plus size={18} /> : <Minus size={18} />}</span>
                <div className="grow">
                  <div className="title">{c.kind === 'deposit' ? 'Aporte' : 'Retirada'}</div>
                  <div className="meta">
                    {formatDate(c.date, settings.dateFormat)}
                    {c.note ? ` · ${c.note}` : ''}
                  </div>
                </div>
                <span className="value">
                  <Money value={c.kind === 'deposit' ? c.amount : -c.amount} signed tone={c.kind === 'deposit' ? 'income' : 'expense'} />
                </span>
                <button
                  className="icon-btn sm"
                  aria-label="Excluir registro"
                  onClick={async () => {
                    if (!(await confirm({ title: 'Excluir este registro?', confirmLabel: 'Excluir', danger: true }))) return;
                    await deleteContribution(c.id);
                    toast('Registro excluído');
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {editing && <GoalForm goal={goal} onClose={() => setEditing(false)} />}
      {contrib && <ContributionForm goalId={goal.id} initialKind={contrib} onClose={() => setContrib(null)} />}
    </div>
  );
}
