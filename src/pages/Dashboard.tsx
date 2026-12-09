import { ArrowDownLeft, ArrowUpRight, CalendarClock, Receipt, Sparkles, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BalanceChart, CategoryDonut, IncomeExpenseChart, MonthlyHistoryChart } from '../components/charts/LazyCharts';
import { BackupReminder } from '../components/dashboard/Notices';
import { TransactionRow } from '../components/transactions/TransactionRow';
import { EmptyState, ProgressBar } from '../components/ui/Controls';
import { Money } from '../components/ui/Money';
import { MonthSwitcher } from '../components/ui/MonthSwitcher';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useFeedback } from '../context/FeedbackContext';
import { db } from '../db/database';
import { useAccounts, useById, useCategories, useRecurrences, useTransactions } from '../hooks/useData';
import { loadDemoData } from '../services/demo';
import { listOccurrences, pendingForecast } from '../services/recurrences';
import { addDays, addMonthKey, longDateLabel, periodOf, relativeDayLabel, todayISO } from '../utils/dates';
import { balanceAt, change, dailyBalanceSeries, monthlySeries, summarize, totalsByCategory } from '../utils/finance';
import { formatPercent } from '../utils/money';

function Delta({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value === null || !Number.isFinite(value)) return <span className="stat-foot">sem comparação</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  return (
    <span className={`delta ${Math.abs(value) < 0.5 ? 'subtle' : good ? 'income' : 'expense'}`}>
      {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
      {formatPercent(Math.abs(value))} <span className="subtle" style={{ fontWeight: 500 }}>vs. mês anterior</span>
    </span>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Dashboard() {
  const { month, period, settings, profile, currentMonth } = useApp();
  const { newTransaction, showTransaction } = useEditor();
  const { toast, error } = useFeedback();
  const navigate = useNavigate();
  const txs = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const recurrences = useRecurrences();
  const catMap = useById(categories);
  const accMap = useById(accounts);
  const budgets = useLiveQuery(() => db.budgets.where('month').equals(month).toArray(), [month]);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const today = todayISO();

  const data = useMemo(() => {
    if (!txs || !accounts) return null;
    const prevPeriod = periodOf(addMonthKey(month, -1), settings.monthStartDay);
    const s = summarize(txs, period);
    const prev = summarize(txs, prevPeriod);
    const isPast = period.end < today;
    const balanceDate = isPast ? period.end : today < period.start ? period.end : today;
    const balance = balanceAt(accounts, txs, balanceDate);
    const prevBalance = balanceAt(accounts, txs, prevPeriod.end);
    return {
      s,
      prev,
      isPast,
      isCurrent: month === currentMonth,
      balance,
      prevBalance,
      committed: s.income ? (s.expense / s.income) * 100 : null,
      prevCommitted: prev.income ? (prev.expense / prev.income) * 100 : null,
      sixMonths: monthlySeries(txs, addMonthKey(month, -5), month, settings.monthStartDay),
      twelveMonths: monthlySeries(txs, addMonthKey(month, -11), month, settings.monthStartDay),
      daily: dailyBalanceSeries(accounts, txs, period, period.end < today ? undefined : today < period.start ? period.end : today),
      byCategory: totalsByCategory(txs, 'expense', period),
      recent: txs
        .filter((t) => t.date >= period.start && t.date <= period.end)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
    };
  }, [txs, accounts, period, month, settings.monthStartDay, today, currentMonth]);

  const upcoming = useMemo(() => {
    if (!recurrences || !txs) return [];
    return listOccurrences(recurrences.filter((r) => r.type === 'expense'), txs, today, addDays(today, 7)).filter((o) => !o.transactionId).slice(0, 4);
  }, [recurrences, txs, today]);

  // Saldo previsto: desconta vencimentos ainda não pagos até o fim do mês exibido
  const forecast = useMemo(() => {
    if (!recurrences || !txs || !accounts || !data || data.isPast) return null;
    const from = periodOf(currentMonth, settings.monthStartDay).start;
    const pending = pendingForecast(recurrences, txs, from, period.end);
    const endBalance = balanceAt(accounts, txs, period.end);
    const scheduled = endBalance - data.balance; // lançamentos já registrados com data futura
    if (!pending.expenseCount && !pending.incomeCount && !scheduled) return null;
    return { ...pending, scheduled, value: endBalance - pending.expense + pending.income };
  }, [recurrences, txs, accounts, data, currentMonth, settings.monthStartDay, period.end]);

  const budgetAlerts = useMemo(() => {
    if (!budgets || !txs) return [];
    const spent = new Map(totalsByCategory(txs, 'expense', period).map((t) => [t.categoryId, t.total]));
    return budgets
      .map((b) => ({ b, used: spent.get(b.categoryId) ?? 0 }))
      .filter((x) => x.used / x.b.amount >= 0.8)
      .sort((a, b) => b.used / b.b.amount - a.used / a.b.amount)
      .slice(0, 3);
  }, [budgets, txs, period]);

  if (!data) return <div className="page" aria-busy="true" />;

  const firstName = profile.name.trim().split(/\s+/)[0];
  const noData = txs!.length === 0;

  return (
    <div className="page">
      <PageHeader
        title={firstName ? `${greeting()}, ${firstName}` : 'Início'}
        subtitle={longDateLabel(today)}
        actions={<PrivacyToggle />}
      />

      <div className="row-between wrap">
        <MonthSwitcher />
      </div>

      <BackupReminder />

      <section className="hero" aria-label="Saldo">
        <div className="hero-label">{data.isPast ? 'Saldo no fim do mês' : 'Saldo atual'}</div>
        <div className="hero-value">
          <Money value={data.balance} />
        </div>
        <div className="row small muted" style={{ marginTop: 6, gap: 10 }}>
          <Link to="/contas" className="small">
            {accounts!.length} {accounts!.length === 1 ? 'conta' : 'contas'}
          </Link>
          {!noData && (
            <span>
              <Money value={data.balance - data.prevBalance} signed tone="auto" /> desde o fim do mês anterior
            </span>
          )}
        </div>
        {forecast && (
          <Link to="/recorrentes" className="forecast" aria-label="Saldo previsto para o fim do mês">
            <div className="forecast-main">
              <span className="forecast-label">
                <CalendarClock size={15} /> Previsto para o fim do mês
              </span>
              <span className={`forecast-value ${forecast.value < 0 ? 'expense' : ''}`}>
                <Money value={forecast.value} />
              </span>
            </div>
            <div className="forecast-detail">
              {forecast.expenseCount > 0 && (
                <span>
                  <Money value={-forecast.expense} signed /> em {forecast.expenseCount} {forecast.expenseCount === 1 ? 'conta a vencer' : 'contas a vencer'}
                </span>
              )}
              {forecast.incomeCount > 0 && (
                <span>
                  <Money value={forecast.income} signed /> em {forecast.incomeCount === 1 ? 'entrada prevista' : `${forecast.incomeCount} entradas previstas`}
                </span>
              )}
              {forecast.scheduled !== 0 && (
                <span>
                  <Money value={forecast.scheduled} signed /> em lançamentos agendados
                </span>
              )}
            </div>
          </Link>
        )}
      </section>

      <section className="stats" aria-label="Resumo do mês">
        <div className="stat">
          <div className="stat-label">Entradas</div>
          <div className="stat-value income">
            <Money value={data.s.income} />
          </div>
          <Delta value={change(data.s.income, data.prev.income)} />
        </div>
        <div className="stat">
          <div className="stat-label">Despesas</div>
          <div className="stat-value">
            <Money value={data.s.expense} />
          </div>
          <Delta value={change(data.s.expense, data.prev.expense)} invert />
        </div>
        <div className="stat">
          <div className="stat-label">Economia do mês</div>
          <div className="stat-value">
            <Money value={data.s.net} tone="auto" signed />
          </div>
          <span className="stat-foot">{data.s.income ? `${formatPercent((data.s.net / data.s.income) * 100)} da renda` : '—'}</span>
        </div>
        <div className="stat">
          <div className="stat-label">Renda comprometida</div>
          <div className="stat-value">{data.committed === null ? '—' : formatPercent(data.committed)}</div>
          <div style={{ marginTop: 6 }}>
            <ProgressBar value={data.committed ?? 0} size="thin" color={data.committed !== null && data.committed > 90 ? 'var(--expense)' : undefined} label="Renda comprometida" />
          </div>
        </div>
      </section>

      <section className="quick-actions" aria-label="Atalhos">
        <button className="quick-action" onClick={() => newTransaction('income')}>
          <span className="qa-icon income">
            <ArrowDownLeft size={18} />
          </span>
          Entrada
        </button>
        <button className="quick-action" onClick={() => newTransaction('expense')}>
          <span className="qa-icon expense">
            <ArrowUpRight size={18} />
          </span>
          Despesa
        </button>
        <button className="quick-action" onClick={() => navigate('/metas?nova=1')}>
          <span className="qa-icon">
            <Target size={18} />
          </span>
          Meta
        </button>
        <button className="quick-action" onClick={() => navigate('/gastos')}>
          <span className="qa-icon">
            <Receipt size={18} />
          </span>
          Gastos
        </button>
      </section>

      {noData && (
        <div className="card">
          <EmptyState
            icon={<Sparkles size={24} />}
            title="Comece registrando um lançamento"
            text="Toque em + para adicionar sua primeira entrada ou despesa. Seus dados ficam só neste aparelho."
            action={
              <div className="row wrap" style={{ justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={() => newTransaction('income')}>
                  Registrar entrada
                </button>
                <button
                  className="btn btn-secondary"
                  disabled={loadingDemo}
                  onClick={async () => {
                    setLoadingDemo(true);
                    try {
                      await loadDemoData();
                      toast('Dados de exemplo carregados. Remova-os em Configurações.');
                    } catch (e) {
                      error(e);
                    } finally {
                      setLoadingDemo(false);
                    }
                  }}
                >
                  Ver com dados de exemplo
                </button>
              </div>
            }
          />
        </div>
      )}

      {(upcoming.length > 0 || budgetAlerts.length > 0) && (
        <div className="grid-2">
          {upcoming.length > 0 && (
            <section className="card-flat">
              <div className="section-title" style={{ padding: '14px 16px 4px' }}>
                <h2>Vencimentos próximos</h2>
                <Link to="/recorrentes">Ver todos</Link>
              </div>
              <div className="list">
                {upcoming.map((o) => (
                  <div key={o.recurrence.id + o.date} className="list-item">
                    <span className="icon-chip">
                      <CalendarClock size={18} />
                    </span>
                    <div className="grow">
                      <div className="title">{o.recurrence.description}</div>
                      <div className="meta">{relativeDayLabel(o.date)}</div>
                    </div>
                    <span className="value">
                      <Money value={o.recurrence.amount} />
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {budgetAlerts.length > 0 && (
            <section className="card-flat">
              <div className="section-title" style={{ padding: '14px 16px 4px' }}>
                <h2>Orçamento</h2>
                <Link to="/orcamento">Ver orçamento</Link>
              </div>
              <div className="list">
                {budgetAlerts.map(({ b, used }) => {
                  const pct = (used / b.amount) * 100;
                  return (
                    <div key={b.id} className="stack" style={{ padding: '12px 16px', gap: 6 }}>
                      <div className="row-between small">
                        <strong>{catMap.get(b.categoryId)?.name}</strong>
                        <span className={pct >= 100 ? 'expense' : 'muted'}>
                          {pct >= 100 ? 'Limite ultrapassado' : `${formatPercent(pct)} usado`}
                        </span>
                      </div>
                      <ProgressBar value={pct} size="thin" color={pct >= 100 ? 'var(--expense)' : 'var(--warning)'} />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {!noData && (
        <>
          <div className="grid-2">
            <section className="card">
              <div className="card-header">
                <h2>Entradas × saídas</h2>
                <span className="subtle small">6 meses</span>
              </div>
              <IncomeExpenseChart data={data.sixMonths} />
            </section>
            <section className="card">
              <div className="card-header">
                <h2>Evolução do saldo</h2>
                <span className="subtle small">no mês</span>
              </div>
              <BalanceChart data={data.daily} />
            </section>
            <section className="card">
              <div className="card-header">
                <h2>Gastos por categoria</h2>
                <Link to="/gastos" className="small">
                  Ver detalhes
                </Link>
              </div>
              {data.byCategory.length ? <CategoryDonut totals={data.byCategory} categories={catMap} /> : <p className="muted small">Nenhuma despesa neste mês.</p>}
            </section>
            <section className="card">
              <div className="card-header">
                <h2>Histórico mensal</h2>
                <span className="subtle small">12 meses</span>
              </div>
              <MonthlyHistoryChart data={data.twelveMonths} />
            </section>
          </div>

          <section>
            <div className="section-title" style={{ marginBottom: 8 }}>
              <h2>Lançamentos do mês</h2>
              <Link to="/lancamentos">Ver todos</Link>
            </div>
            <div className="card-flat list">
              {data.recent.length ? (
                data.recent.map((t) => <TransactionRow key={t.id} tx={t} categories={catMap} accounts={accMap} onClick={() => showTransaction(t.id)} showDate={relativeDayLabel(t.date)} />)
              ) : (
                <p className="muted small" style={{ padding: 16 }}>
                  Nenhum lançamento neste mês.
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
