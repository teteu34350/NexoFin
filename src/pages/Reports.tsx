import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, ListFilter } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryDonut, IncomeExpenseChart } from '../components/charts/LazyCharts';
import { Chip, Segmented } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { Money } from '../components/ui/Money';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAccounts, useById, useCategories, useTransactions } from '../hooks/useData';
import { buildReport, PAYMENT_LABELS, type ReportFilters } from '../reports/buildReport';
import { transactionsToCsv } from '../reports/exportCsv';
import type { PaymentMethod, TransactionType } from '../types';
import { addDays, addMonthKey, formatDate, monthLabel, periodOf, todayISO } from '../utils/dates';
import { saveFile } from '../utils/download';
import { formatPercent } from '../utils/money';

type Mode = 'month' | 'year' | 'custom';

export default function Reports() {
  const { settings, currentMonth, currency, profile } = useApp();
  const { toast, error } = useFeedback();
  const txs = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const catMap = useById(categories);

  const [mode, setMode] = useState<Mode>('month');
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(Number(currentMonth.slice(0, 4)));
  const [from, setFrom] = useState(addDays(todayISO(), -90));
  const [to, setTo] = useState(todayISO());
  const [type, setType] = useState<TransactionType | 'all'>('all');
  const [accountId, setAccountId] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [showFilters, setShowFilters] = useState(false);
  const [exporting, setExporting] = useState<'' | 'xlsx' | 'csv'>('');

  const filters: ReportFilters = useMemo(() => {
    let range: { start: string; end: string };
    if (mode === 'month') range = periodOf(month, settings.monthStartDay);
    else if (mode === 'year') range = { start: periodOf(`${year}-01`, settings.monthStartDay).start, end: periodOf(`${year}-12`, settings.monthStartDay).end };
    else range = from <= to ? { start: from, end: to } : { start: to, end: from };
    return { from: range.start, to: range.end, type, accountId: accountId || undefined, categoryIds, paymentMethod: paymentMethod || undefined };
  }, [mode, month, year, from, to, type, accountId, categoryIds, paymentMethod, settings.monthStartDay]);

  const title = mode === 'month' ? `Relatório de ${monthLabel(month)}` : mode === 'year' ? `Relatório anual de ${year}` : 'Relatório do período';

  const report = useMemo(() => {
    if (!txs || !accounts || !categories) return null;
    return buildReport({ transactions: txs, accounts, categories, filters, monthStartDay: settings.monthStartDay, title });
  }, [txs, accounts, categories, filters, settings.monthStartDay, title]);

  const exportXlsx = async () => {
    if (!report || !accounts || !categories) return;
    setExporting('xlsx');
    try {
      const { exportReportXlsx, reportFileName } = await import('../reports/exportXlsx');
      const blob = await exportReportXlsx({ report, accounts, categories, currency, profileName: profile.name || undefined });
      const r = await saveFile(blob, reportFileName(report, 'xlsx'), { description: 'Planilha do Excel' });
      if (r !== 'cancelled') toast(r === 'saved' ? 'Planilha salva' : 'Planilha gerada — verifique seus downloads');
    } catch (e) {
      error(e);
    } finally {
      setExporting('');
    }
  };

  const exportCsv = async () => {
    if (!report || !accounts || !categories) return;
    setExporting('csv');
    try {
      const csv = transactionsToCsv(report.transactions, accounts, categories);
      const r = await saveFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nexofin-lancamentos-${report.period.start}_a_${report.period.end}.csv`, { description: 'CSV' });
      if (r !== 'cancelled') toast(r === 'saved' ? 'CSV salvo' : 'CSV gerado — verifique seus downloads');
    } catch (e) {
      error(e);
    } finally {
      setExporting('');
    }
  };

  const activeFilters = (accountId ? 1 : 0) + (categoryIds.length ? 1 : 0) + (paymentMethod ? 1 : 0);

  return (
    <div className="page">
      <PageHeader title="Relatórios" actions={<PrivacyToggle />} />

      <div className="stack">
        <Segmented
          label="Tipo de relatório"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'month', label: 'Mensal' },
            { value: 'year', label: 'Anual' },
            { value: 'custom', label: 'Período' },
          ]}
        />
        <div className="row wrap" style={{ gap: 8 }}>
          {mode === 'month' && (
            <div className="month-switcher">
              <button className="icon-btn sm" onClick={() => setMonth(addMonthKey(month, -1))} aria-label="Mês anterior">
                <ChevronLeft size={18} />
              </button>
              <span className="label">{monthLabel(month)}</span>
              <button className="icon-btn sm" onClick={() => setMonth(addMonthKey(month, 1))} aria-label="Próximo mês">
                <ChevronRight size={18} />
              </button>
            </div>
          )}
          {mode === 'year' && (
            <div className="month-switcher">
              <button className="icon-btn sm" onClick={() => setYear(year - 1)} aria-label="Ano anterior">
                <ChevronLeft size={18} />
              </button>
              <span className="label">{year}</span>
              <button className="icon-btn sm" onClick={() => setYear(year + 1)} aria-label="Próximo ano">
                <ChevronRight size={18} />
              </button>
            </div>
          )}
          {mode === 'custom' && (
            <div className="row" style={{ gap: 6 }}>
              <input type="date" className="input" style={{ height: 40, width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
              <span className="subtle">até</span>
              <input type="date" className="input" style={{ height: 40, width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
            </div>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => setShowFilters(true)}>
            <ListFilter size={16} /> Filtros {activeFilters > 0 && <span className="badge accent">{activeFilters}</span>}
          </button>
        </div>
        <div className="chips">
          {(
            [
              ['all', 'Tudo'],
              ['expense', 'Despesas'],
              ['income', 'Entradas'],
              ['transfer', 'Transferências'],
            ] as const
          ).map(([v, l]) => (
            <Chip key={v} active={type === v} onClick={() => setType(v)}>
              {l}
            </Chip>
          ))}
        </div>
      </div>

      {report && (
        <>
          <div className="card stack" style={{ gap: 4 }}>
            <h2>{report.title}</h2>
            <span className="small muted">
              {formatDate(report.period.start, settings.dateFormat)} a {formatDate(report.period.end, settings.dateFormat)} · {report.transactions.length} lançamentos
              {report.filterDescription.length ? ` · ${report.filterDescription.join(' · ')}` : ''}
            </span>
            <div className="row wrap" style={{ marginTop: 12, gap: 8 }}>
              <button className="btn btn-primary" onClick={exportXlsx} disabled={Boolean(exporting)}>
                <FileSpreadsheet size={16} /> {exporting === 'xlsx' ? 'Gerando…' : 'Exportar Excel'}
              </button>
              <button className="btn btn-secondary" onClick={exportCsv} disabled={Boolean(exporting)}>
                <FileText size={16} /> CSV
              </button>
            </div>
          </div>

          <section className="stats">
            <div className="stat">
              <div className="stat-label">Saldo inicial</div>
              <div className="stat-value">
                <Money value={report.openingBalance} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Entradas</div>
              <div className="stat-value income">
                <Money value={report.income} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Despesas</div>
              <div className="stat-value">
                <Money value={report.expense} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Saldo final</div>
              <div className="stat-value">
                <Money value={report.closingBalance} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Economia</div>
              <div className="stat-value">
                <Money value={report.net} signed tone="auto" />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Taxa de economia</div>
              <div className="stat-value">{report.savingsRate === null ? '—' : formatPercent(report.savingsRate, 1)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Gasto médio por dia</div>
              <div className="stat-value">
                <Money value={report.avgDailyExpense} />
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Maior despesa</div>
              <div className="stat-value" style={{ fontSize: 15 }}>
                {report.largestExpense ? <Money value={report.largestExpense.amount} /> : '—'}
              </div>
              {report.largestExpense && <div className="stat-foot" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{report.largestExpense.description}</div>}
            </div>
          </section>
          {accountId && (
            <p className="small muted">
              Transferências: recebidas <Money value={report.transferIn} />, enviadas <Money value={report.transferOut} />.
            </p>
          )}

          <div className="grid-2">
            {report.monthly.length > 1 && (
              <section className="card">
                <div className="card-header">
                  <h2>Entradas × despesas</h2>
                </div>
                <IncomeExpenseChart data={report.monthly} />
              </section>
            )}
            <section className="card">
              <div className="card-header">
                <h2>Despesas por categoria</h2>
              </div>
              {report.expenseByCategory.length ? (
                <CategoryDonut totals={report.expenseByCategory.map((r) => ({ categoryId: r.categoryId, total: r.total, count: r.count }))} categories={catMap} />
              ) : (
                <p className="muted small">Sem despesas no período.</p>
              )}
            </section>
          </div>

          <div className="grid-2">
            {[
              ['Despesas por categoria', report.expenseByCategory, report.expense] as const,
              ['Entradas por categoria', report.incomeByCategory, report.income] as const,
            ].map(([label, rows, total]) =>
              rows.length ? (
                <section key={label} className="card-flat">
                  <h2 style={{ padding: '14px 16px 6px' }}>{label}</h2>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Categoria</th>
                          <th className="r">Qtd.</th>
                          <th className="r">Total</th>
                          <th className="r">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.categoryId}>
                            <td>
                              <span className="legend-item">
                                <span className="legend-swatch" style={{ background: r.color }} />
                                {r.name}
                              </span>
                            </td>
                            <td className="r">{r.count}</td>
                            <td className="r">
                              <Money value={r.total} />
                            </td>
                            <td className="r">{formatPercent(r.share, 1)}</td>
                          </tr>
                        ))}
                        <tr>
                          <td>
                            <strong>Total</strong>
                          </td>
                          <td className="r">{rows.reduce((s, r) => s + r.count, 0)}</td>
                          <td className="r">
                            <strong>
                              <Money value={total} />
                            </strong>
                          </td>
                          <td className="r">100%</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null,
            )}
          </div>

          {report.byAccount.length > 0 && (
            <section className="card-flat">
              <h2 style={{ padding: '14px 16px 6px' }}>Por conta</h2>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Conta</th>
                      <th className="r">Saldo inicial</th>
                      <th className="r">Entradas</th>
                      <th className="r">Despesas</th>
                      <th className="r">Transf. (líquido)</th>
                      <th className="r">Saldo final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.byAccount.map((a) => (
                      <tr key={a.accountId}>
                        <td>{a.name}</td>
                        <td className="r"><Money value={a.opening} /></td>
                        <td className="r"><Money value={a.income} /></td>
                        <td className="r"><Money value={a.expense} /></td>
                        <td className="r"><Money value={a.transferIn - a.transferOut} signed /></td>
                        <td className="r"><strong><Money value={a.closing} /></strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <p className="tiny subtle">Saldos consideram todas as movimentações das contas. Transferências entre contas não entram como entrada nem despesa.</p>
        </>
      )}

      {showFilters && (
        <Sheet
          title="Filtros do relatório"
          onClose={() => setShowFilters(false)}
          footer={
            <>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setAccountId('');
                  setCategoryIds([]);
                  setPaymentMethod('');
                }}
              >
                Limpar
              </button>
              <button className="btn btn-primary" onClick={() => setShowFilters(false)}>
                Aplicar
              </button>
            </>
          }
        >
          <div className="stack-lg">
            <Field label="Conta">
              {(id) => (
                <select id={id} className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">Todas as contas</option>
                  {accounts?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Forma de pagamento">
              {(id) => (
                <select id={id} className="select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}>
                  <option value="">Todas</option>
                  {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((p) => (
                    <option key={p} value={p}>
                      {PAYMENT_LABELS[p]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <div className="field">
              <span className="field-label">Categorias</span>
              <div className="chips">
                {categories?.map((c) => (
                  <Chip key={c.id} color={c.color} active={categoryIds.includes(c.id)} onClick={() => setCategoryIds((ids) => (ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
