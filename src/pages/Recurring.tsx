import { CalendarClock, Check, Plus, Repeat } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState, Segmented, Switch } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { IconChip } from '../components/ui/Icons';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAccounts, useById, useCategories, useRecurrences, useTransactions } from '../hooks/useData';
import { PAYMENT_LABELS } from '../reports/buildReport';
import { deleteRecurrence, listOccurrences, processRecurrences, registerOccurrence, saveRecurrence } from '../services/recurrences';
import type { Frequency, PaymentMethod, Recurrence } from '../types';
import { addDays, diffDays, formatDate, relativeDayLabel, todayISO } from '../utils/dates';
import { centsToInput, parseMoney, validateAmount } from '../utils/money';
import { FREQUENCY_LABELS, monthlyEquivalent, nextOccurrence } from '../utils/recurrence';

function RecurrenceForm({ rec, onClose }: { rec?: Recurrence; onClose: () => void }) {
  const { toast, error, confirm } = useFeedback();
  const categories = useCategories();
  const accounts = useAccounts(false);
  const [type, setType] = useState<'expense' | 'income'>(rec?.type ?? 'expense');
  const [amount, setAmount] = useState(rec ? centsToInput(rec.amount) : '');
  const [description, setDescription] = useState(rec?.description ?? '');
  const [categoryId, setCategoryId] = useState(rec?.categoryId ?? '');
  const [accountId, setAccountId] = useState(rec?.accountId ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(rec?.paymentMethod ?? 'boleto');
  const [frequency, setFrequency] = useState<Frequency>(rec?.frequency ?? 'monthly');
  const [startDate, setStartDate] = useState(rec?.startDate ?? todayISO());
  const [endDate, setEndDate] = useState(rec?.endDate ?? '');
  const [autoGenerate, setAutoGenerate] = useState(rec?.autoGenerate ?? true);
  const [active, setActive] = useState(rec?.active ?? true);
  const [notes, setNotes] = useState(rec?.notes ?? '');
  const [err, setErr] = useState('');

  const cats = (categories ?? []).filter((c) => c.kind === type);
  const accountValue = accountId || accounts?.[0]?.id || '';
  const pastCount = !rec && autoGenerate && startDate < todayISO();

  const save = async () => {
    const cents = parseMoney(amount);
    const msg = validateAmount(cents) ?? (!description.trim() ? 'Informe uma descrição.' : !categoryId ? 'Escolha uma categoria.' : !startDate ? 'Informe o primeiro vencimento.' : '');
    if (msg) return setErr(msg);
    try {
      await saveRecurrence(
        { type, amount: cents!, description, categoryId, accountId: accountValue, paymentMethod: type === 'expense' ? paymentMethod : undefined, frequency, startDate, endDate: endDate || undefined, autoGenerate, active, notes },
        rec?.id,
      );
      const created = await processRecurrences();
      toast(created ? `Recorrência salva — ${created} lançamento(s) gerado(s)` : 'Recorrência salva');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  const remove = async () => {
    if (!rec) return;
    const ok = await confirm({
      title: `Excluir “${rec.description}”?`,
      message: 'Os lançamentos já gerados continuam no seu histórico. Novos lançamentos deixarão de ser criados.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteRecurrence(rec.id, true);
      toast('Recorrência excluída');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title={rec ? 'Editar recorrência' : 'Nova recorrência'}
      onClose={onClose}
      footer={
        <>
          {rec && (
            <button className="btn btn-danger-ghost" onClick={remove}>
              Excluir
            </button>
          )}
          <button className="btn btn-primary" onClick={save}>
            Salvar
          </button>
        </>
      }
    >
      <div className="stack-lg">
        <Segmented
          value={type}
          onChange={(t) => {
            setType(t);
            setCategoryId('');
          }}
          options={[
            { value: 'expense', label: 'Despesa fixa' },
            { value: 'income', label: 'Entrada fixa' },
          ]}
        />
        <MoneyInput value={amount} onChange={setAmount} autoFocus={!rec} />
        <Field label="Descrição">{(id) => <input id={id} className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Aluguel, Internet, Academia" maxLength={120} />}</Field>
        <div className="form-grid two">
          <Field label="Categoria">
            {(id) => (
              <select id={id} className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Escolha…</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Conta">
            {(id) => (
              <select id={id} className="select" value={accountValue} onChange={(e) => setAccountId(e.target.value)}>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Frequência">
            {(id) => (
              <select id={id} className="select" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {type === 'expense' && (
            <Field label="Forma de pagamento">
              {(id) => (
                <select id={id} className="select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
                  {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((p) => (
                    <option key={p} value={p}>
                      {PAYMENT_LABELS[p]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label="Primeiro vencimento" hint="Define o dia de vencimento das próximas.">
            {(id) => <input id={id} type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
          </Field>
          <Field label="Data final (opcional)">{(id) => <input id={id} type="date" className="input" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>
        </div>
        <div className="row-between">
          <div>
            <div style={{ fontWeight: 550 }}>Lançar automaticamente</div>
            <div className="field-hint">Cria o lançamento no dia do vencimento. Desligado, você confirma cada pagamento.</div>
          </div>
          <Switch checked={autoGenerate} onChange={setAutoGenerate} label="Lançar automaticamente" />
        </div>
        {rec && (
          <div className="row-between">
            <div>
              <div style={{ fontWeight: 550 }}>Ativa</div>
              <div className="field-hint">Pausar interrompe novos lançamentos e previsões.</div>
            </div>
            <Switch checked={active} onChange={setActive} label="Ativa" />
          </div>
        )}
        {pastCount && <div className="banner info small">O primeiro vencimento está no passado: os lançamentos vencidos até hoje serão criados ao salvar.</div>}
        <details className="disclosure" open={Boolean(notes)}>
          <summary>+ Observações</summary>
          <textarea className="textarea" style={{ marginTop: 8 }} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} aria-label="Observações" />
        </details>
        {err && <div className="field-error">{err}</div>}
      </div>
    </Sheet>
  );
}

export default function Recurring() {
  const recs = useRecurrences();
  const txs = useTransactions();
  const categories = useCategories();
  const catMap = useById(categories);
  const { settings } = useApp();
  const { toast, error } = useFeedback();
  const { showTransaction } = useEditor();
  const [editing, setEditing] = useState<Recurrence | 'new' | null>(null);
  const [horizon, setHorizon] = useState<'30' | '90'>('30');
  const today = todayISO();

  const occurrences = useMemo(() => {
    if (!recs || !txs) return [];
    // Inclui até 60 dias para trás para mostrar contas manuais em atraso
    return listOccurrences(recs, txs, addDays(today, -60), addDays(today, Number(horizon))).filter((o) => o.date >= today || !o.transactionId);
  }, [recs, txs, today, horizon]);

  const monthlyFixed = useMemo(
    () => (recs ?? []).filter((r) => r.active && r.type === 'expense').reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency), 0),
    [recs],
  );
  const forecast = occurrences.filter((o) => !o.transactionId && o.recurrence.type === 'expense').reduce((s, o) => s + o.recurrence.amount, 0);

  const register = async (recId: string, date: string) => {
    try {
      await registerOccurrence(recId, date);
      toast('Pagamento registrado');
    } catch (e) {
      error(e);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Recorrentes"
        subtitle="Contas fixas e vencimentos"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
              <Plus size={16} /> Nova
            </button>
          </>
        }
      />

      <div className="stats" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
        <div className="stat">
          <div className="stat-label">Despesas fixas por mês</div>
          <div className="stat-value">
            <Money value={monthlyFixed} />
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">A pagar nos próximos {horizon} dias</div>
          <div className="stat-value">
            <Money value={forecast} />
          </div>
        </div>
      </div>

      <section className="stack">
        <div className="row-between">
          <h2>Previstos</h2>
          <Segmented
            value={horizon}
            onChange={setHorizon}
            options={[
              { value: '30', label: '30 dias' },
              { value: '90', label: '90 dias' },
            ]}
          />
        </div>
        {occurrences.length === 0 ? (
          <p className="muted small">Nenhum vencimento previsto neste período.</p>
        ) : (
          <div className="card-flat list">
            {occurrences.map((o) => {
              const days = diffDays(o.date, today);
              const late = days < 0 && !o.transactionId;
              const soon = days >= 0 && days <= settings.notifyDaysBefore && !o.transactionId;
              const cat = catMap.get(o.recurrence.categoryId);
              return (
                <div key={o.recurrence.id + o.date} className="list-item">
                  <IconChip name={cat?.icon ?? 'repeat'} color={cat?.color} />
                  <div className="grow">
                    <div className="title">{o.recurrence.description}</div>
                    <div className="meta">
                      {relativeDayLabel(o.date)}
                      {late && <span className="badge danger" style={{ marginLeft: 6 }}>Atrasada</span>}
                      {soon && <span className="badge warning" style={{ marginLeft: 6 }}>Vence em breve</span>}
                    </div>
                  </div>
                  <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
                    <span className="value">
                      <Money value={o.recurrence.amount} tone={o.recurrence.type === 'income' ? 'income' : 'none'} />
                    </span>
                    {o.transactionId ? (
                      <button className="badge success" style={{ border: 0 }} onClick={() => showTransaction(o.transactionId!)}>
                        <Check size={12} /> Lançado
                      </button>
                    ) : (
                      <button className="btn btn-secondary btn-sm" style={{ height: 28 }} onClick={() => register(o.recurrence.id, o.date)}>
                        {o.recurrence.type === 'income' ? 'Recebi' : 'Paguei'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="stack">
        <h2>Todas as recorrências</h2>
        {recs && recs.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<Repeat size={24} />}
              title="Nenhuma recorrência"
              text="Cadastre aluguel, internet, academia, faculdade e outras contas fixas para prever seus gastos."
              action={
                <button className="btn btn-primary" onClick={() => setEditing('new')}>
                  <Plus size={16} /> Nova recorrência
                </button>
              }
            />
          </div>
        ) : (
          <div className="card-flat list">
            {recs?.map((r) => {
              const next = r.active ? nextOccurrence(r, today) : null;
              return (
                <button key={r.id} className="list-item" onClick={() => setEditing(r)} style={{ opacity: r.active ? 1 : 0.55 }}>
                  <span className="icon-chip">
                    <CalendarClock size={18} />
                  </span>
                  <div className="grow">
                    <div className="title">{r.description}</div>
                    <div className="meta">
                      {FREQUENCY_LABELS[r.frequency]} · {r.active ? (next ? `próximo ${formatDate(next, settings.dateFormat)}` : 'encerrada') : 'pausada'}
                      {r.autoGenerate ? ' · automático' : ' · manual'}
                    </div>
                  </div>
                  <span className="value">
                    <Money value={r.amount} tone={r.type === 'income' ? 'income' : 'none'} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
      {editing && <RecurrenceForm rec={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
