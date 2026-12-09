import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Copy, PieChart, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState, ProgressBar } from '../components/ui/Controls';
import { IconChip } from '../components/ui/Icons';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { MonthSwitcher } from '../components/ui/MonthSwitcher';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { db } from '../db/database';
import { useBudgets, useCategories, useTransactions } from '../hooks/useData';
import { copyBudgets, setBudget } from '../services/budgets';
import type { Category } from '../types';
import { addMonthKey, monthLabel } from '../utils/dates';
import { totalsByCategory } from '../utils/finance';
import { centsToInput, formatPercent, parseMoney } from '../utils/money';

const WARN_AT = 80;

function BudgetEditor({ category, month, current, spent, onClose }: { category: Category; month: string; current?: number; spent: number; onClose: () => void }) {
  const { toast, error } = useFeedback();
  const [value, setValue] = useState(current ? centsToInput(current) : '');
  const [err, setErr] = useState('');
  const save = async (amount: number) => {
    try {
      await setBudget(month, category.id, amount);
      toast(amount ? 'Limite definido' : 'Limite removido');
      onClose();
    } catch (e) {
      error(e);
    }
  };
  return (
    <Sheet
      title={category.name}
      onClose={onClose}
      footer={
        <>
          {current ? (
            <button className="btn btn-danger-ghost" onClick={() => save(0)}>
              Remover limite
            </button>
          ) : null}
          <button
            className="btn btn-primary"
            onClick={() => {
              const c = parseMoney(value);
              if (c === null || c <= 0) return setErr('Informe um valor maior que zero.');
              save(c);
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <div className="stack-lg">
        <div className="field">
          <span className="field-label">Limite para {monthLabel(month)}</span>
          <MoneyInput value={value} onChange={setValue} autoFocus label="Limite mensal" />
          {err && <span className="field-error">{err}</span>}
        </div>
        <p className="small muted">
          Gasto até agora neste mês: <Money value={spent} />
        </p>
      </div>
    </Sheet>
  );
}

export default function Budgets() {
  const { month, period } = useApp();
  const { toast, error } = useFeedback();
  const categories = useCategories();
  const txs = useTransactions();
  const budgets = useBudgets(month);
  const prevMonth = addMonthKey(month, -1);
  const prevCount = useLiveQuery(() => db.budgets.where('month').equals(prevMonth).count(), [prevMonth]);
  const [editing, setEditing] = useState<Category | null>(null);
  const [showAll, setShowAll] = useState(false);

  const spent = useMemo(() => new Map(txs ? totalsByCategory(txs, 'expense', period).map((t) => [t.categoryId, t.total]) : []), [txs, period]);
  const expenseCats = (categories ?? []).filter((c) => c.kind === 'expense' && !c.archived);
  const budgetMap = new Map((budgets ?? []).map((b) => [b.categoryId, b]));
  const withBudget = expenseCats.filter((c) => budgetMap.has(c.id)).sort((a, b) => (spent.get(b.id) ?? 0) / budgetMap.get(b.id)!.amount - (spent.get(a.id) ?? 0) / budgetMap.get(a.id)!.amount);
  const withoutBudget = expenseCats.filter((c) => !budgetMap.has(c.id));

  const planned = (budgets ?? []).reduce((s, b) => s + b.amount, 0);
  const used = withBudget.reduce((s, c) => s + (spent.get(c.id) ?? 0), 0);
  const unplanned = [...spent.entries()].filter(([id]) => !budgetMap.has(id)).reduce((s, [, v]) => s + v, 0);

  return (
    <div className="page">
      <PageHeader title="Orçamento" subtitle="Limites de gasto por categoria" actions={<PrivacyToggle />} />
      <div className="row-between wrap">
        <MonthSwitcher />
        {budgets && budgets.length === 0 && (prevCount ?? 0) > 0 && (
          <button
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              try {
                const n = await copyBudgets(prevMonth, month);
                toast(`${n} limite(s) copiados de ${monthLabel(prevMonth)}`);
              } catch (e) {
                error(e);
              }
            }}
          >
            <Copy size={14} /> Copiar do mês anterior
          </button>
        )}
      </div>

      {withBudget.length > 0 && (
        <>
          <section className="stats" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
            <div className="stat">
              <div className="stat-label">Planejado</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                <Money value={planned} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Utilizado</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                <Money value={used} />
              </div>
              <div className="stat-foot">{planned ? formatPercent((used / planned) * 100) : '—'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Restante</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                <Money value={planned - used} tone={planned - used < 0 ? 'expense' : 'none'} />
              </div>
            </div>
          </section>
          <ProgressBar value={planned ? (used / planned) * 100 : 0} label="Orçamento total utilizado" />
        </>
      )}

      {budgets && withBudget.length === 0 ? (
        <div className="card">
          <EmptyState icon={<PieChart size={24} />} title="Sem limites neste mês" text="Defina quanto quer gastar em cada categoria. O NexoFin avisa quando você estiver perto do limite." />
        </div>
      ) : (
        <div className="card-flat list">
          {withBudget.map((c) => {
            const b = budgetMap.get(c.id)!;
            const s = spent.get(c.id) ?? 0;
            const pct = (s / b.amount) * 100;
            const over = pct >= 100;
            const warn = pct >= WARN_AT && !over;
            return (
              <button key={c.id} className="list-item" onClick={() => setEditing(c)} style={{ alignItems: 'flex-start' }}>
                <IconChip name={c.icon} color={c.color} />
                <div className="grow stack" style={{ gap: 6 }}>
                  <div className="row-between">
                    <span className="title">{c.name}</span>
                    <span className="small num">
                      <Money value={s} /> <span className="subtle">/ <Money value={b.amount} /></span>
                    </span>
                  </div>
                  <ProgressBar value={pct} size="thin" color={over ? 'var(--expense)' : warn ? 'var(--warning)' : c.color} label={`${c.name}: ${Math.round(pct)}% usado`} />
                  <div className="row-between tiny">
                    <span className={over ? 'expense' : warn ? '' : 'subtle'} style={warn ? { color: 'var(--warning)' } : undefined}>
                      {(over || warn) && <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 4 }} />}
                      {over ? 'Limite ultrapassado' : warn ? 'Perto do limite' : `${formatPercent(pct)} usado`}
                    </span>
                    <span className="subtle">
                      {over ? (
                        <>
                          <Money value={s - b.amount} /> acima
                        </>
                      ) : (
                        <>
                          Restam <Money value={b.amount - s} />
                        </>
                      )}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {unplanned > 0 && withBudget.length > 0 && (
        <p className="small muted">
          Gastos em categorias sem limite: <Money value={unplanned} />
        </p>
      )}

      <section className="stack">
        <button className="row-between link-btn" style={{ color: 'var(--text)' }} onClick={() => setShowAll((s) => !s)}>
          <h2>Definir limites</h2>
          <span className="small" style={{ color: 'var(--accent)' }}>
            {showAll ? 'Ocultar' : `${withoutBudget.length} categorias`}
          </span>
        </button>
        {(showAll || withBudget.length === 0) && (
          <div className="card-flat list">
            {withoutBudget.map((c) => (
              <button key={c.id} className="list-item" onClick={() => setEditing(c)}>
                <IconChip name={c.icon} color={c.color} />
                <div className="grow">
                  <div className="title">{c.name}</div>
                  <div className="meta">
                    Gasto no mês: <Money value={spent.get(c.id) ?? 0} />
                  </div>
                </div>
                <Plus size={18} className="subtle" />
              </button>
            ))}
          </div>
        )}
      </section>

      {editing && <BudgetEditor category={editing} month={month} current={budgetMap.get(editing.id)?.amount} spent={spent.get(editing.id) ?? 0} onClose={() => setEditing(null)} />}
    </div>
  );
}
