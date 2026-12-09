import { useMemo, useState } from 'react';
import { Segmented } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PageHeader } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useRecurrences, useTransactions } from '../hooks/useData';
import { addMonthKey, addMonths, formatDate, monthLabel, periodOf, todayISO } from '../utils/dates';
import { summarize } from '../utils/finance';
import { simulateSavings } from '../utils/goals';
import { centsToInput, formatPercent, parseMoney } from '../utils/money';
import { monthlyEquivalent, occurrencesBetween } from '../utils/recurrence';

type Tool = 'savings' | 'goal' | 'leftover' | 'future';

const cents = (s: string) => parseMoney(s) ?? 0;
const num = (s: string) => {
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};

function Result({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <span className="muted small">{label}</span>
      <span style={{ fontWeight: strong ? 700 : 600, fontSize: strong ? 18 : 15 }} className="num">
        {children}
      </span>
    </div>
  );
}

function monthsText(n: number) {
  const y = Math.floor(n / 12);
  const m = n % 12;
  return [y ? `${y} ${y === 1 ? 'ano' : 'anos'}` : '', m ? `${m} ${m === 1 ? 'mês' : 'meses'}` : ''].filter(Boolean).join(' e ') || '0 meses';
}

function SavingsCalc() {
  const [income, setIncome] = useState('');
  const [pct, setPct] = useState('20');
  const [rate, setRate] = useState('0');
  const [years, setYears] = useState('1');
  const inc = cents(income);
  const monthly = Math.round((inc * num(pct)) / 100);
  const months = Math.max(1, Math.round(num(years) * 12));
  const r = num(rate) / 100;
  let total = 0;
  for (let i = 0; i < months; i++) total = total * (1 + r) + monthly;
  return (
    <div className="stack-lg">
      <div className="field">
        <span className="field-label">Sua renda mensal</span>
        <MoneyInput value={income} onChange={setIncome} compact label="Renda mensal" />
      </div>
      <div className="form-grid two">
        <Field label="Quanto quer guardar (% da renda)">{(id) => <input id={id} className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} />}</Field>
        <Field label="Por quantos anos">{(id) => <input id={id} className="input" inputMode="decimal" value={years} onChange={(e) => setYears(e.target.value)} />}</Field>
        <Field label="Rendimento mensal (%)" hint="Ex.: 0,8 para uma aplicação conservadora. Use 0 para ignorar.">
          {(id) => <input id={id} className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />}
        </Field>
      </div>
      <div>
        <Result label="Guardar por mês">
          <Money value={monthly} alwaysVisible />
        </Result>
        <Result label="Por semana">
          <Money value={Math.round((monthly * 12) / 52)} alwaysVisible />
        </Result>
        <Result label="Por dia">
          <Money value={Math.round((monthly * 12) / 365)} alwaysVisible />
        </Result>
        <Result label={`Total em ${monthsText(months)}`} strong>
          <Money value={Math.round(total)} alwaysVisible />
        </Result>
        {r > 0 && (
          <Result label="Dos quais rendimentos">
            <Money value={Math.round(total - monthly * months)} alwaysVisible />
          </Result>
        )}
      </div>
    </div>
  );
}

function GoalSim() {
  const [target, setTarget] = useState('');
  const [current, setCurrent] = useState('');
  const [perMonth, setPerMonth] = useState('');
  const [rate, setRate] = useState('0');
  const [deadlineMonths, setDeadlineMonths] = useState('12');
  const t = cents(target);
  const c = cents(current);
  const pm = cents(perMonth);
  const sim = t > 0 ? simulateSavings(t, c, pm, num(rate)) : null;
  const dm = Math.max(1, Math.round(num(deadlineMonths)));
  const needed = Math.max(0, Math.ceil((t - c) / dm));
  return (
    <div className="stack-lg">
      <div className="form-grid two">
        <div className="field">
          <span className="field-label">Quanto custa o objetivo</span>
          <MoneyInput value={target} onChange={setTarget} compact label="Valor do objetivo" />
        </div>
        <div className="field">
          <span className="field-label">Quanto já tenho</span>
          <MoneyInput value={current} onChange={setCurrent} compact label="Valor atual" />
        </div>
        <div className="field">
          <span className="field-label">Quanto consigo guardar por mês</span>
          <MoneyInput value={perMonth} onChange={setPerMonth} compact label="Valor mensal" />
        </div>
        <Field label="Rendimento mensal (%)">{(id) => <input id={id} className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />}</Field>
      </div>
      <div className="card" style={{ background: 'var(--surface-2)', border: 0 }}>
        {t <= 0 ? (
          <p className="muted">Informe o valor do objetivo.</p>
        ) : sim ? (
          <p style={{ fontSize: 17 }}>
            Guardando <strong><Money value={pm} alwaysVisible /></strong> por mês, você chega lá em <strong>{monthsText(sim.months)}</strong> — por volta de{' '}
            <strong>{formatDate(addMonths(todayISO(), sim.months))}</strong>.
            {sim.interest > 0 && (
              <span className="muted">
                {' '}
                Os rendimentos somam <Money value={sim.interest} alwaysVisible />.
              </span>
            )}
          </p>
        ) : (
          <p className="muted">Com esse valor mensal o objetivo não é alcançado. Aumente o valor guardado.</p>
        )}
      </div>
      <div className="stack">
        <h3>Prefere definir um prazo?</h3>
        <Field label="Quero conseguir em (meses)">{(id) => <input id={id} className="input" inputMode="numeric" value={deadlineMonths} onChange={(e) => setDeadlineMonths(e.target.value)} />}</Field>
        <Result label="Guardar por mês (sem rendimento)" strong>
          <Money value={needed} alwaysVisible />
        </Result>
        <Result label="Por semana">
          <Money value={Math.ceil((needed * 12) / 52)} alwaysVisible />
        </Result>
      </div>
    </div>
  );
}

function LeftoverCalc() {
  const recs = useRecurrences();
  const txs = useTransactions();
  const { settings, currentMonth } = useApp();
  const suggestedFixed = useMemo(() => (recs ?? []).filter((r) => r.active && r.type === 'expense').reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency), 0), [recs]);
  const avgExpense = useMemo(() => {
    if (!txs) return 0;
    let sum = 0;
    for (let i = 1; i <= 3; i++) sum += summarize(txs, periodOf(addMonthKey(currentMonth, -i), settings.monthStartDay)).expense;
    return Math.round(sum / 3);
  }, [txs, currentMonth, settings.monthStartDay]);
  const [income, setIncome] = useState('');
  const [fixed, setFixed] = useState<string | null>(null);
  const [variable, setVariable] = useState('');
  const inc = cents(income);
  const fx = fixed === null ? suggestedFixed : cents(fixed);
  const vr = cents(variable);
  const left = inc - fx - vr;
  return (
    <div className="stack-lg">
      <div className="field">
        <span className="field-label">Renda mensal</span>
        <MoneyInput value={income} onChange={setIncome} compact label="Renda mensal" />
      </div>
      <div className="field">
        <span className="field-label">Despesas fixas</span>
        <MoneyInput value={fixed ?? (suggestedFixed ? centsToInput(suggestedFixed) : '')} onChange={setFixed} compact label="Despesas fixas" />
        {suggestedFixed > 0 && <span className="field-hint">Preenchido com suas recorrências cadastradas.</span>}
      </div>
      <div className="field">
        <span className="field-label">Gastos variáveis (mercado, lazer, transporte…)</span>
        <MoneyInput value={variable} onChange={setVariable} compact label="Gastos variáveis" />
        {avgExpense > 0 && (
          <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setVariable(centsToInput(Math.max(0, avgExpense - fx)))}>
            Usar média dos últimos 3 meses
          </button>
        )}
      </div>
      <div>
        <Result label="Sobra por mês" strong>
          <Money value={left} tone="auto" alwaysVisible />
        </Result>
        <Result label="Percentual da renda que sobra">{inc ? formatPercent((left / inc) * 100, 1) : '—'}</Result>
        <Result label="Comprometido com fixas">{inc ? formatPercent((fx / inc) * 100, 1) : '—'}</Result>
        <Result label="Sobra em 12 meses">
          <Money value={left * 12} tone="auto" alwaysVisible />
        </Result>
      </div>
      {inc > 0 && left < 0 && <div className="banner danger small">Suas despesas superam a renda. Reveja gastos variáveis ou fixos.</div>}
    </div>
  );
}

function FutureExpenses() {
  const recs = useRecurrences();
  const { currentMonth, settings } = useApp();
  const [months, setMonths] = useState('6');
  const [extra, setExtra] = useState('');
  const [installments, setInstallments] = useState('1');
  const n = Math.min(36, Math.max(1, Math.round(num(months))));
  const inst = Math.min(48, Math.max(1, Math.round(num(installments))));
  const extraEach = Math.round(cents(extra) / inst);
  const rows = useMemo(() => {
    const out: { month: string; fixed: number; extra: number }[] = [];
    for (let i = 1; i <= n; i++) {
      const m = addMonthKey(currentMonth, i);
      const p = periodOf(m, settings.monthStartDay);
      const fixed = (recs ?? [])
        .filter((r) => r.active && r.type === 'expense')
        .reduce((s, r) => s + occurrencesBetween(r, p.start, p.end).length * r.amount, 0);
      out.push({ month: m, fixed, extra: i <= inst ? extraEach : 0 });
    }
    return out;
  }, [recs, n, currentMonth, settings.monthStartDay, inst, extraEach]);
  const total = rows.reduce((s, r) => s + r.fixed + r.extra, 0);
  return (
    <div className="stack-lg">
      <p className="muted small">Projeta suas despesas recorrentes nos próximos meses e simula uma compra parcelada.</p>
      <div className="form-grid two">
        <Field label="Meses à frente">{(id) => <input id={id} className="input" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} />}</Field>
        <div />
        <div className="field">
          <span className="field-label">Nova despesa (opcional)</span>
          <MoneyInput value={extra} onChange={setExtra} compact label="Nova despesa" />
        </div>
        <Field label="Em quantas parcelas">{(id) => <input id={id} className="input" inputMode="numeric" value={installments} onChange={(e) => setInstallments(e.target.value)} />}</Field>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Mês</th>
              <th className="r">Fixas</th>
              <th className="r">Nova despesa</th>
              <th className="r">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}>
                <td style={{ textTransform: 'capitalize' }}>{monthLabel(r.month, 'short')}</td>
                <td className="r"><Money value={r.fixed} alwaysVisible /></td>
                <td className="r">{r.extra ? <Money value={r.extra} alwaysVisible /> : '—'}</td>
                <td className="r"><strong><Money value={r.fixed + r.extra} alwaysVisible /></strong></td>
              </tr>
            ))}
            <tr>
              <td><strong>Total</strong></td>
              <td />
              <td />
              <td className="r"><strong><Money value={total} alwaysVisible /></strong></td>
            </tr>
          </tbody>
        </table>
      </div>
      {!recs?.length && <p className="small subtle">Cadastre despesas em Recorrentes para que apareçam aqui.</p>}
    </div>
  );
}

export default function Tools() {
  const [tool, setTool] = useState<Tool>('savings');
  return (
    <div className="page">
      <PageHeader title="Calculadoras" subtitle="Tudo calculado aqui no aparelho" />
      <div style={{ overflowX: 'auto', margin: '0 -4px', padding: '0 4px' }}>
        <Segmented
          label="Calculadora"
          value={tool}
          onChange={setTool}
          options={[
            { value: 'savings', label: 'Economia' },
            { value: 'goal', label: 'Metas' },
            { value: 'leftover', label: 'Quanto sobra' },
            { value: 'future', label: 'Futuro' },
          ]}
        />
      </div>
      <section className="card">
        <h2 style={{ marginBottom: 16 }}>
          {tool === 'savings' ? 'Economia mensal' : tool === 'goal' ? 'Simulador de metas' : tool === 'leftover' ? 'Quanto sobra da renda' : 'Despesas futuras'}
        </h2>
        {tool === 'savings' && <SavingsCalc />}
        {tool === 'goal' && <GoalSim />}
        {tool === 'leftover' && <LeftoverCalc />}
        {tool === 'future' && <FutureExpenses />}
      </section>
    </div>
  );
}
