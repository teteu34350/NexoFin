import { ChevronDown, CreditCard, Landmark, Plus, Receipt, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryDonut, DailySpendingChart } from '../components/charts/LazyCharts';
import { EmptyState, ProgressBar, Segmented } from '../components/ui/Controls';
import { IconChip } from '../components/ui/Icons';
import { Money } from '../components/ui/Money';
import { MonthSwitcher } from '../components/ui/MonthSwitcher';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAccounts, useById, useCategories, useTransactions } from '../hooks/useData';
import { PAYMENT_LABELS } from '../reports/buildReport';
import type { PaymentMethod } from '../types';
import { addMonthKey, diffDays, periodOf, relativeDayLabel, todayISO } from '../utils/dates';
import { change, dailyExpenses, groupExpenses, type ExpenseGrouping } from '../utils/finance';
import { formatPercent } from '../utils/money';

const NEUTRAL = '#8a8f98';

function Trend({ current, previous }: { current: number; previous: number }) {
  const pct = change(current, previous);
  if (pct === null) return <span className="tiny subtle">novo neste mês</span>;
  if (Math.abs(pct) < 1) return <span className="tiny subtle">igual ao mês anterior</span>;
  const up = pct > 0;
  return (
    <span className={`delta ${up ? 'expense' : 'income'}`} style={{ fontSize: 11.5 }}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {formatPercent(Math.abs(pct))} {up ? 'a mais' : 'a menos'}
    </span>
  );
}

/** "Para onde foi meu dinheiro": gastos do mês agrupados e detalhados. */
export default function Spending() {
  const { month, period, settings } = useApp();
  const { showTransaction, newTransaction } = useEditor();
  const txs = useTransactions();
  const categories = useCategories();
  const accounts = useAccounts();
  const catMap = useById(categories);
  const accMap = useById(accounts);
  const [by, setBy] = useState<ExpenseGrouping>('category');
  const [open, setOpen] = useState<string | null>(null);

  const prevPeriod = useMemo(() => periodOf(addMonthKey(month, -1), settings.monthStartDay), [month, settings.monthStartDay]);

  const data = useMemo(() => {
    if (!txs) return null;
    const groups = groupExpenses(txs, period, by, prevPeriod);
    const total = groups.reduce((s, g) => s + g.total, 0);
    const previousTotal = txs.filter((t) => t.type === 'expense' && t.date >= prevPeriod.start && t.date <= prevPeriod.end).reduce((s, t) => s + t.amount, 0);
    const today = todayISO();
    const elapsedEnd = period.end < today ? period.end : today;
    const days = Math.max(1, diffDays(elapsedEnd, period.start) + 1);
    const top = groups
      .flatMap((g) => g.transactions)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
    return { groups, total, previousTotal, avgPerDay: period.start > today ? 0 : Math.round(total / days), daily: dailyExpenses(txs, period), top, count: groups.reduce((s, g) => s + g.count, 0) };
  }, [txs, period, prevPeriod, by]);

  const describe = (key: string) => {
    if (by === 'category') {
      const c = catMap.get(key);
      return { name: c?.name ?? 'Sem categoria', color: c?.color ?? NEUTRAL, icon: <IconChip name={c?.icon ?? 'circle-ellipsis'} color={c?.color} /> };
    }
    if (by === 'account') {
      const a = accMap.get(key);
      const color = a?.color ?? NEUTRAL;
      return {
        name: a?.name ?? 'Conta removida',
        color,
        icon: (
          <span className="icon-chip" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>
            <Landmark size={18} />
          </span>
        ),
      };
    }
    return {
      name: key === '__none__' ? 'Não informada' : PAYMENT_LABELS[key as PaymentMethod],
      color: 'var(--text)',
      icon: (
        <span className="icon-chip">
          <CreditCard size={18} />
        </span>
      ),
    };
  };

  return (
    <div className="page">
      <PageHeader title="Gastos" subtitle="Para onde foi o seu dinheiro" actions={<PrivacyToggle />} />
      <div className="row-between wrap">
        <MonthSwitcher />
      </div>

      {data && data.total === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Receipt size={24} />}
            title="Nenhum gasto neste mês"
            text="Quando você registrar despesas, elas aparecem aqui organizadas por categoria."
            action={
              <button className="btn btn-primary" onClick={() => newTransaction('expense')}>
                <Plus size={16} /> Registrar despesa
              </button>
            }
          />
        </div>
      ) : (
        data && (
          <>
            <section className="hero">
              <div className="hero-label">Total gasto no mês</div>
              <div className="hero-value">
                <Money value={data.total} />
              </div>
              <div className="row wrap small muted" style={{ marginTop: 6, gap: 12 }}>
                <span>{data.count} despesas</span>
                {data.avgPerDay > 0 && (
                  <span>
                    <Money value={data.avgPerDay} /> por dia
                  </span>
                )}
                {data.previousTotal > 0 && <Trend current={data.total} previous={data.previousTotal} />}
              </div>
            </section>

            <Segmented
              label="Agrupar por"
              value={by}
              onChange={(v) => {
                setBy(v);
                setOpen(null);
              }}
              options={[
                { value: 'category', label: 'Categoria' },
                { value: 'paymentMethod', label: 'Pagamento' },
                { value: 'account', label: 'Conta' },
              ]}
            />

            {by === 'category' && (
              <section className="card">
                <div className="card-header">
                  <h2>Gastos por categoria</h2>
                </div>
                <CategoryDonut
                  totals={data.groups.map((g) => ({ categoryId: g.key, total: g.total, count: g.count }))}
                  categories={catMap}
                  size={172}
                  responsive
                  center={
                    <>
                      <span className="tiny">Total</span>
                      <strong>
                        <Money value={data.total} />
                      </strong>
                    </>
                  }
                />
              </section>
            )}

            <section className="card-flat list" aria-label="Gastos agrupados">
              {data.groups.map((g) => {
                const d = describe(g.key);
                const share = (g.total / data.total) * 100;
                const expanded = open === g.key;
                return (
                  <div key={g.key}>
                    <button className="list-item" onClick={() => setOpen(expanded ? null : g.key)} aria-expanded={expanded} style={{ alignItems: 'flex-start' }}>
                      {d.icon}
                      <div className="grow stack" style={{ gap: 6 }}>
                        <div className="row-between">
                          <span className="title">{d.name}</span>
                          <span className="value">
                            <Money value={g.total} />
                          </span>
                        </div>
                        <ProgressBar value={share} size="thin" color={d.color} label={`${d.name}: ${Math.round(share)}% dos gastos`} />
                        <div className="row-between tiny subtle">
                          <span>
                            {formatPercent(share, share < 10 ? 1 : 0)} · {g.count} {g.count === 1 ? 'despesa' : 'despesas'}
                          </span>
                          <Trend current={g.total} previous={g.previous} />
                        </div>
                      </div>
                      <ChevronDown size={18} className="subtle" style={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform .2s', marginTop: 10 }} />
                    </button>
                    {expanded && (
                      <div style={{ background: 'var(--surface-2)' }}>
                        {g.transactions.map((t) => (
                          <button key={t.id} className="list-item" style={{ minHeight: 52, paddingLeft: 66 }} onClick={() => showTransaction(t.id)}>
                            <div className="grow">
                              <div className="title" style={{ fontWeight: 500 }}>
                                {t.description}
                              </div>
                              <div className="meta">
                                {relativeDayLabel(t.date)}
                                {by !== 'category' && t.categoryId ? ` · ${catMap.get(t.categoryId)?.name ?? ''}` : ''}
                                {by !== 'account' ? ` · ${accMap.get(t.accountId)?.name ?? ''}` : ''}
                              </div>
                            </div>
                            <span className="value">
                              <Money value={t.amount} />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            <div className="grid-2">
              <section className="card">
                <div className="card-header">
                  <h2>Gastos por dia</h2>
                </div>
                <DailySpendingChart data={data.daily} />
              </section>
              <section className="card-flat">
                <h2 style={{ padding: '16px 16px 6px' }}>Maiores despesas</h2>
                <div className="list">
                  {data.top.map((t, i) => {
                    const c = t.categoryId ? catMap.get(t.categoryId) : undefined;
                    return (
                      <button key={t.id} className="list-item" onClick={() => showTransaction(t.id)}>
                        <span className="subtle num" style={{ width: 16, textAlign: 'center', fontWeight: 600 }}>
                          {i + 1}
                        </span>
                        <IconChip name={c?.icon ?? 'circle-ellipsis'} color={c?.color} size={34} />
                        <div className="grow">
                          <div className="title">{t.description}</div>
                          <div className="meta">
                            {c?.name} · {relativeDayLabel(t.date)}
                          </div>
                        </div>
                        <span className="value">
                          <Money value={t.amount} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </>
        )
      )}
    </div>
  );
}
