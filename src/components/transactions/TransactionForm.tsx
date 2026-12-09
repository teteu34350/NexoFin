import { ArrowLeftRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useFeedback } from '../../context/FeedbackContext';
import { useAccounts, useCategories } from '../../hooks/useData';
import { PAYMENT_LABELS } from '../../reports/buildReport';
import { ValidationError } from '../../services/schemas';
import { deleteTransaction, duplicateTransaction, saveTransaction } from '../../services/transactions';
import { db } from '../../db/database';
import { DEFAULT_CATEGORY_ORDER } from '../../db/defaults';
import type { TransactionPreset } from '../../context/EditorContext';
import type { PaymentMethod, Transaction, TransactionType } from '../../types';
import { addDays, todayISO } from '../../utils/dates';
import { centsToInput, parseMoney, validateAmount } from '../../utils/money';
import { CategoryForm } from '../categories/CategoryForm';
import { Chip, Segmented } from '../ui/Controls';
import { Field } from '../ui/Field';
import { IconChip } from '../ui/Icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

const LAST_ACCOUNT = 'nexofin:lastAccount';
const LAST_PAYMENT = 'nexofin:lastPayment';

interface Props {
  initialType?: TransactionType;
  transaction?: Transaction;
  preset?: TransactionPreset;
  onClose: () => void;
}

export function TransactionForm({ initialType = 'expense', transaction, preset, onClose }: Props) {
  const { toast, error, confirm } = useFeedback();
  const allAccounts = useAccounts(false);
  const categories = useCategories();
  const editing = Boolean(transaction);

  const [type, setType] = useState<TransactionType>(transaction?.type ?? initialType);
  // Caixinhas (contas do tipo reserva) só aparecem em transferências (Guardar/Resgatar).
  const accounts = useMemo(() => {
    if (!allAccounts) return undefined;
    const everyday = allAccounts.filter((a) => a.type !== 'reserve');
    return type === 'transfer' || !everyday.length ? allAccounts : everyday;
  }, [allAccounts, type]);
  /** Com uma conta só, ela é usada sem perguntar. */
  const singleAccount = accounts?.length === 1;
  const [amount, setAmount] = useState(transaction ? centsToInput(transaction.amount) : preset?.amount ? centsToInput(preset.amount) : '');
  const [description, setDescription] = useState(transaction?.description ?? preset?.description ?? '');
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? preset?.categoryId ?? '');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [date, setDate] = useState(transaction?.date ?? preset?.date ?? todayISO());
  const [accountId, setAccountId] = useState(transaction?.accountId ?? preset?.accountId ?? localStorage.getItem(LAST_ACCOUNT) ?? '');
  const [toAccountId, setToAccountId] = useState(transaction?.toAccountId ?? preset?.toAccountId ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>(transaction?.paymentMethod ?? preset?.paymentMethod ?? ((localStorage.getItem(LAST_PAYMENT) as PaymentMethod) || 'pix'));
  const [notes, setNotes] = useState(transaction?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [history, setHistory] = useState<Transaction[]>([]);

  // Categorias mais usadas primeiro; depois a ordem padrão
  const kindCategories = useMemo(() => {
    const usage = new Map<string, number>();
    for (const t of history) if (t.categoryId) usage.set(t.categoryId, (usage.get(t.categoryId) ?? 0) + 1);
    const order = (id: string) => {
      const i = DEFAULT_CATEGORY_ORDER.indexOf(id);
      return i < 0 ? 999 : i;
    };
    return (categories ?? [])
      .filter((c) => c.kind === type && (!c.archived || c.id === categoryId))
      .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || order(a.id) - order(b.id) || a.name.localeCompare(b.name, 'pt-BR'));
  }, [categories, type, categoryId, history]);

  // Conta padrão válida
  useEffect(() => {
    if (!accounts?.length) return;
    if (!accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id);
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      const other = accounts.find((a) => a.id !== accountId);
      if (other) setToAccountId(other.id);
    }
  }, [accounts, accountId, toAccountId, type]);

  // Histórico para sugestões de descrição e categoria
  useEffect(() => {
    db.transactions
      .orderBy('date')
      .reverse()
      .limit(400)
      .toArray()
      .then(setHistory)
      .catch(() => undefined);
  }, []);

  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    return history
      .filter((t) => t.type === type)
      .map((t) => t.description)
      .filter((d) => (seen.has(d.toLowerCase()) ? false : (seen.add(d.toLowerCase()), true)))
      .slice(0, 30);
  }, [history, type]);

  const onDescription = (v: string) => {
    setDescription(v);
    if (!categoryId || !editing) {
      const match = history.find((t) => t.type === type && t.description.toLowerCase() === v.trim().toLowerCase());
      if (match?.categoryId) setCategoryId(match.categoryId);
    }
  };

  const changeType = (t: TransactionType) => {
    setType(t);
    setErrors({});
    if (categories?.find((c) => c.id === categoryId)?.kind !== t) setCategoryId('');
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const cents = parseMoney(amount);
    const errs: Record<string, string> = {};
    const amountErr = validateAmount(cents);
    if (amountErr) errs.amount = amountErr;
    if (!description.trim()) errs.description = 'Informe uma descrição.';
    if (type !== 'transfer' && !categoryId) errs.categoryId = 'Escolha uma categoria.';
    if (type === 'transfer' && accountId === toAccountId) errs.toAccountId = 'Escolha contas diferentes.';
    if (!date) errs.date = 'Informe a data.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await saveTransaction(
        {
          type,
          amount: cents!,
          description,
          categoryId: categoryId || undefined,
          date,
          accountId,
          toAccountId: type === 'transfer' ? toAccountId : undefined,
          paymentMethod: type === 'expense' ? (paymentMethod as PaymentMethod) || undefined : undefined,
          notes,
          recurrenceId: transaction?.recurrenceId,
          recurrenceDate: transaction?.recurrenceDate,
        },
        transaction?.id,
      );
      localStorage.setItem(LAST_ACCOUNT, accountId);
      if (type === 'expense' && paymentMethod) localStorage.setItem(LAST_PAYMENT, paymentMethod);
      toast(editing ? 'Lançamento atualizado' : type === 'expense' ? 'Despesa registrada' : type === 'income' ? 'Entrada registrada' : 'Transferência registrada');
      onClose();
    } catch (err) {
      if (err instanceof ValidationError && err.field) setErrors({ [err.field]: err.message });
      else error(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!transaction) return;
    const ok = await confirm({ title: 'Excluir lançamento?', message: `“${transaction.description}” será removido permanentemente.`, confirmLabel: 'Excluir', danger: true });
    if (!ok) return;
    try {
      await deleteTransaction(transaction.id);
      toast('Lançamento excluído');
      onClose();
    } catch (err) {
      error(err);
    }
  };

  const duplicate = async () => {
    if (!transaction) return;
    try {
      await duplicateTransaction(transaction.id, todayISO());
      toast('Lançamento duplicado com a data de hoje');
      onClose();
    } catch (err) {
      error(err);
    }
  };

  const today = todayISO();
  const title = editing ? 'Editar lançamento' : type === 'expense' ? 'Nova despesa' : type === 'income' ? 'Nova entrada' : 'Nova transferência';

  return (
    <Sheet
      title={title}
      onClose={onClose}
      headerAction={
        editing && (
          <>
            <button className="icon-btn" onClick={duplicate} aria-label="Duplicar" title="Duplicar">
              <Copy size={18} />
            </button>
            <button className="icon-btn" onClick={remove} aria-label="Excluir" title="Excluir" style={{ color: 'var(--expense)' }}>
              <Trash2 size={18} />
            </button>
          </>
        )
      }
      footer={
        <button className="btn btn-primary btn-lg" onClick={() => submit()} disabled={saving}>
          {saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Salvar'}
        </button>
      }
    >
      <form className="stack-lg" onSubmit={submit} noValidate>
        <Segmented
          label="Tipo de lançamento"
          value={type}
          onChange={changeType}
          options={[
            { value: 'expense', label: 'Despesa' },
            { value: 'income', label: 'Entrada' },
            { value: 'transfer', label: 'Transferência' },
          ]}
        />

        <div>
          <MoneyInput value={amount} onChange={setAmount} autoFocus={!editing} invalid={Boolean(errors.amount)} />
          {errors.amount && <span className="field-error">{errors.amount}</span>}
        </div>

        <Field label="Descrição" error={errors.description}>
          {(id) => (
            <>
              <input
                id={id}
                className="input"
                value={description}
                onChange={(e) => onDescription(e.target.value)}
                placeholder={type === 'expense' ? 'Ex.: Mercado, Uber, Farmácia' : type === 'income' ? 'Ex.: Salário, Freela' : 'Ex.: Guardar na reserva'}
                list="tx-suggestions"
                maxLength={120}
                aria-invalid={Boolean(errors.description) || undefined}
                enterKeyHint="done"
              />
              <datalist id="tx-suggestions">
                {suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </>
          )}
        </Field>

        {type !== 'transfer' && (
          <div className="field">
            <span className="field-label">Categoria</span>
            <div className="chips">
              {kindCategories.map((c) => (
                <Chip key={c.id} active={categoryId === c.id} onClick={() => setCategoryId(c.id)} color={c.color}>
                  {c.name}
                </Chip>
              ))}
              <button type="button" className="chip chip-add" onClick={() => setCreatingCategory(true)}>
                <Plus size={14} /> Nova categoria
              </button>
            </div>
            {errors.categoryId && <span className="field-error">{errors.categoryId}</span>}
          </div>
        )}

        <div className="field">
          <span className="field-label">Data</span>
          <div className="row wrap">
            <Chip active={date === today} onClick={() => setDate(today)}>
              Hoje
            </Chip>
            <Chip active={date === addDays(today, -1)} onClick={() => setDate(addDays(today, -1))}>
              Ontem
            </Chip>
            <input type="date" className="input grow" style={{ maxWidth: 200 }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data" required />
          </div>
          {errors.date && <span className="field-error">{errors.date}</span>}
        </div>

        {type === 'transfer' ? (
          <div className="form-grid two" style={{ alignItems: 'end' }}>
            <Field label="De">
              {(id) => (
                <select id={id} className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {accounts?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={<span className="row">Para <ArrowLeftRight size={12} /></span>} error={errors.toAccountId}>
              {(id) => (
                <select id={id} className="select" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                  {accounts?.map((a) => (
                    <option key={a.id} value={a.id} disabled={a.id === accountId}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <p className="field-hint" style={{ gridColumn: '1 / -1' }}>
              Transferências não contam como entrada nem despesa nos relatórios.
            </p>
          </div>
        ) : (
          <div className={`form-grid ${type === 'expense' && !singleAccount ? 'two' : ''}`}>
            {!singleAccount && <Field label={type === 'income' ? 'Recebido em' : 'Conta ou carteira'}>
              {(id) => (
                <select id={id} className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {accounts?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>}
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
          </div>
        )}

        <details className="disclosure" open={Boolean(notes)}>
          <summary>+ Observações</summary>
          <textarea className="textarea" style={{ marginTop: 8 }} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Opcional" aria-label="Observações" />
        </details>

        {transaction?.recurrenceId && (
          <div className="banner info small">
            <IconChip name="repeat" size={28} />
            <span>Gerado automaticamente por uma recorrência. Alterações aqui valem só para este lançamento.</span>
          </div>
        )}
        <button type="submit" hidden />
      </form>
      {creatingCategory && categories && type !== 'transfer' && (
        <CategoryForm kind={type} all={categories} onClose={() => setCreatingCategory(false)} onSaved={(c) => setCategoryId(c.id)} />
      )}
    </Sheet>
  );
}
