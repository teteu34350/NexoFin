import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Pencil, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useAccounts, useCategories } from '../../hooks/useData';
import { deleteReceivable, dueLabel, dueStatus, receivedOf, registerPayment, remainingOf, removePayment, saveReceivable } from '../../services/receivables';
import type { Receivable } from '../../types';
import { addDays, addMonths, formatDate, todayISO } from '../../utils/dates';
import { centsToInput, parseMoney, validateAmount } from '../../utils/money';
import { Chip, ProgressBar, Switch } from '../ui/Controls';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

const LAST_ACCOUNT = 'nexofin:lastAccount';

export const STATUS_BADGE: Record<ReturnType<typeof dueStatus>, string> = {
  overdue: 'danger',
  today: 'warning',
  soon: 'accent',
  later: '',
  undated: '',
  settled: 'success',
};

/* ---------------------------------------------------------------- Cadastro / edição */

export function ReceivableForm({ receivable, person: presetPerson, onClose }: { receivable?: Receivable; person?: string; onClose: () => void }) {
  const { toast, error, confirm } = useFeedback();
  const people = useLiveQuery(async () => [...new Set((await db.receivables.toArray()).map((r) => r.person))].sort((a, b) => a.localeCompare(b, 'pt-BR')), []);
  const [person, setPerson] = useState(receivable?.person ?? presetPerson ?? '');
  const [amount, setAmount] = useState(receivable ? centsToInput(receivable.amount) : '');
  const [description, setDescription] = useState(receivable?.description ?? '');
  const [dueDate, setDueDate] = useState(receivable?.dueDate ?? '');
  const [notes, setNotes] = useState(receivable?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const today = todayISO();

  const save = async () => {
    const cents = parseMoney(amount);
    const errs: Record<string, string> = {};
    const amountErr = validateAmount(cents);
    if (amountErr) errs.amount = amountErr;
    if (!person.trim()) errs.person = 'Informe quem está devendo.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await saveReceivable({ person, amount: cents!, description, dueDate, notes }, receivable?.id);
      toast(receivable ? 'Alterações salvas' : 'Cobrança registrada');
      onClose();
    } catch (e) {
      error(e);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!receivable) return;
    const ok = await confirm({
      title: 'Excluir cobrança?',
      message: `A cobrança de ${receivable.person} será removida. Entradas já lançadas no saldo continuam.`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteReceivable(receivable.id);
      toast('Cobrança excluída');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  const quick: [string, string][] = [
    ['Em 1 semana', addDays(today, 7)],
    ['Em 15 dias', addDays(today, 15)],
    ['Em 1 mês', addMonths(today, 1)],
  ];

  return (
    <Sheet
      title={receivable ? 'Editar cobrança' : 'Alguém te deve'}
      onClose={onClose}
      headerAction={
        receivable && (
          <button className="icon-btn" onClick={remove} aria-label="Excluir" title="Excluir" style={{ color: 'var(--expense)' }}>
            <Trash2 size={18} />
          </button>
        )
      }
      footer={
        <button className="btn btn-primary btn-lg" onClick={save} disabled={saving}>
          {saving ? 'Salvando…' : receivable ? 'Salvar alterações' : 'Salvar'}
        </button>
      }
    >
      <div className="stack-lg">
        <Field label="Quem está devendo" error={errors.person}>
          {(id) => (
            <>
              <input
                id={id}
                className="input"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                placeholder="Nome da pessoa"
                list="receivable-people"
                maxLength={60}
                autoFocus={!receivable && !presetPerson}
                autoComplete="off"
              />
              <datalist id="receivable-people">{people?.map((p) => <option key={p} value={p} />)}</datalist>
            </>
          )}
        </Field>
        <div className="field">
          <span className="field-label">Quanto deve</span>
          <MoneyInput value={amount} onChange={setAmount} invalid={Boolean(errors.amount)} autoFocus={Boolean(presetPerson) && !receivable} />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
          {receivable && receivedOf(receivable) > 0 && (
            <span className="field-hint">
              Já pagou <Money value={receivedOf(receivable)} alwaysVisible />.
            </span>
          )}
        </div>
        <Field label="Do que é (opcional)">
          {(id) => <input id={id} className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Empréstimo, metade da viagem, conserto" maxLength={120} />}
        </Field>
        <div className="field">
          <span className="field-label">Quando combinou de pagar</span>
          <div className="chips">
            <Chip active={!dueDate} onClick={() => setDueDate('')}>
              Sem data
            </Chip>
            {quick.map(([label, date]) => (
              <Chip key={label} active={dueDate === date} onClick={() => setDueDate(date)}>
                {label}
              </Chip>
            ))}
          </div>
          <input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Data combinada" />
        </div>
        <details className="disclosure" open={Boolean(notes)}>
          <summary>+ Observações</summary>
          <textarea className="textarea" style={{ marginTop: 8 }} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Opcional" aria-label="Observações" />
        </details>
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- Registrar pagamento */

export function PaymentForm({ receivable, onClose }: { receivable: Receivable; onClose: () => void }) {
  const { toast, error } = useFeedback();
  const allAccounts = useAccounts(false);
  const categories = useCategories();
  const accounts = useMemo(() => {
    const everyday = (allAccounts ?? []).filter((a) => a.type !== 'reserve');
    return everyday.length ? everyday : allAccounts ?? [];
  }, [allAccounts]);
  const rest = remainingOf(receivable);
  const [amount, setAmount] = useState(centsToInput(rest));
  const [date, setDate] = useState(todayISO());
  const [toBalance, setToBalance] = useState(true);
  const [accountId, setAccountId] = useState(localStorage.getItem(LAST_ACCOUNT) ?? '');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const today = todayISO();

  useEffect(() => {
    if (accounts.length && !accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  const categoryId = useMemo(() => {
    const income = (categories ?? []).filter((c) => c.kind === 'income' && !c.archived);
    return (income.find((c) => c.id === 'cat-inc-other') ?? income[0])?.id;
  }, [categories]);

  const save = async () => {
    const cents = parseMoney(amount);
    const msg = validateAmount(cents);
    if (msg) return setErr(msg);
    if (cents! > rest) return setErr('O valor é maior do que falta receber.');
    setSaving(true);
    try {
      const r = await registerPayment(receivable.id, { amount: cents!, date, accountId: toBalance ? accountId : undefined, categoryId });
      toast(remainingOf(r) === 0 ? `${receivable.person} quitou a dívida` : 'Pagamento registrado');
      onClose();
    } catch (e) {
      error(e);
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={`${receivable.person} pagou`}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-lg" onClick={save} disabled={saving}>
          {saving ? 'Salvando…' : 'Registrar pagamento'}
        </button>
      }
    >
      <div className="stack-lg">
        <div className="field">
          <MoneyInput value={amount} onChange={(v) => (setAmount(v), setErr(''))} autoFocus invalid={Boolean(err)} />
          {err ? (
            <span className="field-error">{err}</span>
          ) : (
            <span className="field-hint">
              Falta receber <Money value={rest} alwaysVisible />. Pode registrar só uma parte.
            </span>
          )}
        </div>
        <div className="field">
          <span className="field-label">Data</span>
          <div className="row wrap">
            <Chip active={date === today} onClick={() => setDate(today)}>
              Hoje
            </Chip>
            <Chip active={date === addDays(today, -1)} onClick={() => setDate(addDays(today, -1))}>
              Ontem
            </Chip>
            <input type="date" className="input grow" style={{ maxWidth: 200 }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data" />
          </div>
        </div>
        <div className="card-flat">
          <div className="row-between" style={{ padding: '12px 14px' }}>
            <div>
              <div style={{ fontWeight: 550 }}>Lançar como entrada no saldo</div>
              <div className="small muted">Desligue se o dinheiro já foi lançado de outro jeito.</div>
            </div>
            <Switch checked={toBalance} onChange={setToBalance} label="Lançar como entrada no saldo" />
          </div>
          {toBalance && accounts.length > 1 && (
            <div style={{ padding: '0 14px 14px' }}>
              <Field label="Recebido em">
                {(id) => (
                  <select id={id} className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------- Detalhes */

export function ReceivableDetails({ id, onClose, onEdit, onPay }: { id: string; onClose: () => void; onEdit: (r: Receivable) => void; onPay: (r: Receivable) => void }) {
  // null = não existe mais; undefined = ainda carregando
  const r = useLiveQuery(() => db.receivables.get(id).then((x) => x ?? null), [id]);
  const { settings } = useApp();
  const { confirm, toast, error } = useFeedback();
  if (r === undefined) return null;
  if (!r) return <Sheet title="Cobrança" onClose={onClose}>Esta cobrança não existe mais.</Sheet>;

  const received = receivedOf(r);
  const rest = remainingOf(r);
  const status = dueStatus(r);

  const undo = async (paymentId: string, hasTx: boolean) => {
    const ok = await confirm({
      title: 'Desfazer pagamento?',
      message: hasTx ? 'O pagamento e a entrada que ele criou no saldo serão removidos.' : 'O pagamento será removido.',
      confirmLabel: 'Desfazer',
      danger: true,
    });
    if (!ok) return;
    try {
      await removePayment(r.id, paymentId);
      toast('Pagamento desfeito');
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title={r.person}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary btn-lg" onClick={() => onEdit(r)}>
            <Pencil size={16} /> Editar
          </button>
          {rest > 0 && (
            <button className="btn btn-primary btn-lg" onClick={() => onPay(r)}>
              <Check size={18} /> Recebi
            </button>
          )}
        </>
      }
    >
      <div className="stack-lg">
        <div>
          {r.description && <div className="muted small">{r.description}</div>}
          <div className="hero-value" style={{ fontSize: 34 }}>
            <Money value={rest > 0 ? rest : r.amount} />
          </div>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <span className={`badge ${STATUS_BADGE[status]}`}>{dueLabel(r)}</span>
            {rest > 0 && received > 0 && <span className="small muted">falta de <Money value={r.amount} /></span>}
          </div>
        </div>
        {received > 0 && rest > 0 && <ProgressBar value={(received / r.amount) * 100} label="Quanto já foi pago" />}
        <div className="card-flat list">
          <div className="row-between" style={{ padding: '11px 14px' }}>
            <span className="muted small">Valor total</span>
            <strong>
              <Money value={r.amount} />
            </strong>
          </div>
          <div className="row-between" style={{ padding: '11px 14px' }}>
            <span className="muted small">Já pagou</span>
            <strong>
              <Money value={received} />
            </strong>
          </div>
          <div className="row-between" style={{ padding: '11px 14px' }}>
            <span className="muted small">Data combinada</span>
            <strong>{r.dueDate ? formatDate(r.dueDate, settings.dateFormat) : '—'}</strong>
          </div>
        </div>
        {r.payments.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <h3 className="field-label">Pagamentos recebidos</h3>
            <div className="card-flat list">
              {[...r.payments]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((p) => (
                  <div key={p.id} className="row-between" style={{ padding: '8px 8px 8px 14px' }}>
                    <span className="small">
                      {formatDate(p.date, settings.dateFormat)}
                      {p.transactionId && <span className="muted"> · no saldo</span>}
                    </span>
                    <span className="row" style={{ gap: 4 }}>
                      <strong className="money income">
                        <Money value={p.amount} />
                      </strong>
                      <button className="icon-btn sm" onClick={() => undo(p.id, Boolean(p.transactionId))} aria-label="Desfazer pagamento" title="Desfazer pagamento">
                        <Undo2 size={16} />
                      </button>
                    </span>
                  </div>
                ))}
            </div>
          </section>
        )}
        {r.notes && (
          <div>
            <div className="field-label">Observações</div>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{r.notes}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
