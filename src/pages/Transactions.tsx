import { ListFilter, Plus, Receipt, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TransactionRow } from '../components/transactions/TransactionRow';
import { Chip, EmptyState, Segmented } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { Money } from '../components/ui/Money';
import { MonthSwitcher } from '../components/ui/MonthSwitcher';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAccounts, useById, useCategories, useTransactions } from '../hooks/useData';
import { PAYMENT_LABELS } from '../reports/buildReport';
import type { PaymentMethod, Transaction, TransactionType } from '../types';
import { addDays, relativeDayLabel, todayISO } from '../utils/dates';
import { effectOn } from '../utils/finance';

type PeriodMode = 'month' | 'custom' | 'all';

interface Filters {
  type: TransactionType | 'all';
  categoryIds: string[];
  accountId: string;
  paymentMethod: PaymentMethod | '';
}

const EMPTY: Filters = { type: 'all', categoryIds: [], accountId: '', paymentMethod: '' };

function normalize(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export default function Transactions() {
  const { period } = useApp();
  const { newTransaction, showTransaction } = useEditor();
  const [params, setParams] = useSearchParams();
  const txs = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const catMap = useById(categories);
  const accMap = useById(accounts);

  const [mode, setMode] = useState<PeriodMode>('month');
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(150);

  // Atalhos do app instalado: #/lancamentos?novo=despesa
  useEffect(() => {
    const novo = params.get('novo');
    if (novo) {
      newTransaction(novo === 'entrada' ? 'income' : novo === 'transferencia' ? 'transfer' : 'expense');
      params.delete('novo');
      setParams(params, { replace: true });
    }
  }, [params, setParams, newTransaction]);

  const filtered = useMemo(() => {
    if (!txs) return [];
    const q = normalize(query.trim());
    const [start, end] = mode === 'month' ? [period.start, period.end] : mode === 'custom' ? [from, to] : ['0000-01-01', '9999-12-31'];
    return txs
      .filter((t) => {
        if (t.date < start || t.date > end) return false;
        if (filters.type !== 'all' && t.type !== filters.type) return false;
        if (filters.categoryIds.length && (!t.categoryId || !filters.categoryIds.includes(t.categoryId))) return false;
        if (filters.accountId && t.accountId !== filters.accountId && t.toAccountId !== filters.accountId) return false;
        if (filters.paymentMethod && t.paymentMethod !== filters.paymentMethod) return false;
        if (q) {
          const hay = normalize(`${t.description} ${t.notes ?? ''} ${t.categoryId ? (catMap.get(t.categoryId)?.name ?? '') : ''}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [txs, mode, period, from, to, filters, query, catMap]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of filtered) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
    }
    return { income, expense };
  }, [filtered]);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of filtered.slice(0, limit)) {
      const list = map.get(t.date) ?? [];
      list.push(t);
      map.set(t.date, list);
    }
    return [...map.entries()];
  }, [filtered, limit]);

  const activeFilterCount = (filters.categoryIds.length ? 1 : 0) + (filters.accountId ? 1 : 0) + (filters.paymentMethod ? 1 : 0);

  return (
    <div className="page">
      <PageHeader
        title="Lançamentos"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => newTransaction('expense')}>
              <Plus size={16} /> Novo
            </button>
          </>
        }
      />

      <div className="stack">
        <div className="row wrap" style={{ gap: 10 }}>
          <Segmented
            label="Período"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'month', label: 'Mês' },
              { value: 'custom', label: 'Período' },
              { value: 'all', label: 'Tudo' },
            ]}
          />
          {mode === 'month' && <MonthSwitcher />}
          {mode === 'custom' && (
            <div className="row" style={{ gap: 6 }}>
              <input type="date" className="input" style={{ height: 40, width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
              <span className="subtle">até</span>
              <input type="date" className="input" style={{ height: 40, width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
            </div>
          )}
        </div>

        <div className="row" style={{ gap: 8 }}>
          <div className="grow" style={{ position: 'relative' }}>
            <Search size={18} className="subtle" style={{ position: 'absolute', left: 14, top: 14 }} />
            <input className="input" style={{ paddingLeft: 42 }} placeholder="Pesquisar descrição…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Pesquisar" type="search" />
          </div>
          <button className="btn btn-secondary" onClick={() => setShowFilters(true)} aria-label="Filtros" style={{ height: 46 }}>
            <ListFilter size={18} />
            {activeFilterCount > 0 && <span className="badge accent">{activeFilterCount}</span>}
          </button>
        </div>

        <div className="chips">
          {(
            [
              ['all', 'Todos'],
              ['expense', 'Despesas'],
              ['income', 'Entradas'],
              ['transfer', 'Transferências'],
            ] as const
          ).map(([value, label]) => (
            <Chip key={value} active={filters.type === value} onClick={() => setFilters((f) => ({ ...f, type: value }))}>
              {label}
            </Chip>
          ))}
          {activeFilterCount > 0 && (
            <button className="chip" onClick={() => setFilters((f) => ({ ...EMPTY, type: f.type }))}>
              <X size={14} /> Limpar filtros
            </button>
          )}
        </div>
      </div>

      <div className="stats" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        <div className="stat">
          <div className="stat-label">Entradas</div>
          <div className="stat-value income" style={{ fontSize: 16 }}>
            <Money value={totals.income} />
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Despesas</div>
          <div className="stat-value" style={{ fontSize: 16 }}>
            <Money value={totals.expense} />
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Resultado</div>
          <div className="stat-value" style={{ fontSize: 16 }}>
            <Money value={totals.income - totals.expense} signed tone="auto" />
          </div>
        </div>
      </div>

      {txs && filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Receipt size={24} />}
            title={txs.length ? 'Nenhum lançamento encontrado' : 'Nenhum lançamento ainda'}
            text={txs.length ? 'Ajuste o período, a busca ou os filtros.' : 'Registre sua primeira entrada ou despesa.'}
            action={
              !txs.length && (
                <button className="btn btn-primary" onClick={() => newTransaction('expense')}>
                  <Plus size={16} /> Novo lançamento
                </button>
              )
            }
          />
        </div>
      ) : (
        <div>
          {groups.map(([date, items]) => {
            const dayTotal = items.reduce((s, t) => s + effectOn(t, filters.accountId || undefined), 0);
            return (
              <section key={date}>
                <div className="day-header">
                  <span>{relativeDayLabel(date)}</span>
                  {dayTotal !== 0 && <Money value={dayTotal} signed />}
                </div>
                <div className="card-flat list">
                  {items.map((t) => (
                    <TransactionRow key={t.id} tx={t} categories={catMap} accounts={accMap} onClick={() => showTransaction(t.id)} />
                  ))}
                </div>
              </section>
            );
          })}
          {filtered.length > limit && (
            <button className="btn btn-secondary btn-block" style={{ marginTop: 16 }} onClick={() => setLimit((l) => l + 300)}>
              Mostrar mais ({filtered.length - limit} restantes)
            </button>
          )}
        </div>
      )}

      {showFilters && (
        <Sheet
          title="Filtros"
          onClose={() => setShowFilters(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setFilters((f) => ({ ...EMPTY, type: f.type }))}>
                Limpar
              </button>
              <button className="btn btn-primary" onClick={() => setShowFilters(false)}>
                Ver {filtered.length} lançamentos
              </button>
            </>
          }
        >
          <div className="stack-lg">
            <div className="field">
              <span className="field-label">Categorias</span>
              <div className="chips">
                {categories?.map((c) => (
                  <Chip
                    key={c.id}
                    color={c.color}
                    active={filters.categoryIds.includes(c.id)}
                    onClick={() =>
                      setFilters((f) => ({
                        ...f,
                        categoryIds: f.categoryIds.includes(c.id) ? f.categoryIds.filter((x) => x !== c.id) : [...f.categoryIds, c.id],
                      }))
                    }
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
            <Field label="Conta ou carteira">
              {(id) => (
                <select id={id} className="select" value={filters.accountId} onChange={(e) => setFilters((f) => ({ ...f, accountId: e.target.value }))}>
                  <option value="">Todas</option>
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
                <select id={id} className="select" value={filters.paymentMethod} onChange={(e) => setFilters((f) => ({ ...f, paymentMethod: e.target.value as PaymentMethod | '' }))}>
                  <option value="">Todas</option>
                  {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((p) => (
                    <option key={p} value={p}>
                      {PAYMENT_LABELS[p]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </Sheet>
      )}
    </div>
  );
}
