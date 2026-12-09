import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { useFeedback } from '../../context/FeedbackContext';
import { PAYMENT_LABELS, TYPE_LABELS } from '../../reports/buildReport';
import { deleteTransaction, duplicateTransaction } from '../../services/transactions';
import type { Transaction } from '../../types';
import { formatDate, formatDateTime, todayISO } from '../../utils/dates';
import { Money } from '../ui/Money';
import { Sheet } from '../ui/Sheet';

/** Consulta de detalhes com ações de editar, duplicar e excluir. */
export function TransactionDetails({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (tx: Transaction) => void }) {
  const tx = useLiveQuery(() => db.transactions.get(id), [id]);
  const related = useLiveQuery(async () => {
    if (!tx) return null;
    const [account, toAccount, category, recurrence] = await Promise.all([
      db.accounts.get(tx.accountId),
      tx.toAccountId ? db.accounts.get(tx.toAccountId) : undefined,
      tx.categoryId ? db.categories.get(tx.categoryId) : undefined,
      tx.recurrenceId ? db.recurrences.get(tx.recurrenceId) : undefined,
    ]);
    return { account, toAccount, category, recurrence };
  }, [tx]);
  const { settings } = useApp();
  const { confirm, toast, error } = useFeedback();

  if (tx === undefined) return null;
  if (tx === null || !tx) {
    return <Sheet title="Lançamento" onClose={onClose}>Este lançamento não existe mais.</Sheet>;
  }

  const rows: [string, React.ReactNode][] = [
    ['Tipo', TYPE_LABELS[tx.type]],
    ['Data', formatDate(tx.date, settings.dateFormat)],
    ...(tx.type === 'transfer'
      ? ([
          ['De', related?.account?.name ?? '—'],
          ['Para', related?.toAccount?.name ?? '—'],
        ] as [string, React.ReactNode][])
      : ([
          ['Categoria', related?.category?.name ?? '—'],
          ['Conta', related?.account?.name ?? '—'],
        ] as [string, React.ReactNode][])),
    ...(tx.paymentMethod ? ([['Pagamento', PAYMENT_LABELS[tx.paymentMethod]]] as [string, React.ReactNode][]) : []),
    ...(tx.recurrenceId ? ([['Recorrência', related?.recurrence?.description ?? 'Removida']] as [string, React.ReactNode][]) : []),
    ['Criado em', formatDateTime(tx.createdAt)],
    ...(tx.updatedAt !== tx.createdAt ? ([['Atualizado em', formatDateTime(tx.updatedAt)]] as [string, React.ReactNode][]) : []),
  ];

  const remove = async () => {
    if (!(await confirm({ title: 'Excluir lançamento?', message: `“${tx.description}” será removido permanentemente.`, confirmLabel: 'Excluir', danger: true }))) return;
    try {
      await deleteTransaction(tx.id);
      toast('Lançamento excluído');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title="Detalhes"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-danger-ghost" onClick={remove} aria-label="Excluir">
            <Trash2 size={18} />
          </button>
          <button
            className="btn btn-secondary"
            onClick={async () => {
              try {
                await duplicateTransaction(tx.id, todayISO());
                toast('Duplicado com a data de hoje');
                onClose();
              } catch (e) {
                error(e);
              }
            }}
          >
            <Copy size={16} /> Duplicar
          </button>
          <button className="btn btn-primary" onClick={() => onEdit(tx)}>
            <Pencil size={16} /> Editar
          </button>
        </>
      }
    >
      <div className="stack-lg">
        <div>
          <div className="muted small">{tx.description}</div>
          <div className="hero-value" style={{ fontSize: 34 }}>
            <Money value={tx.type === 'expense' ? -tx.amount : tx.amount} signed={tx.type !== 'transfer'} tone={tx.type === 'income' ? 'income' : 'none'} />
          </div>
        </div>
        <div className="card-flat list">
          {rows.map(([k, v]) => (
            <div key={k} className="row-between" style={{ padding: '11px 14px' }}>
              <span className="muted small">{k}</span>
              <span style={{ fontWeight: 550, textAlign: 'right' }}>{v}</span>
            </div>
          ))}
        </div>
        {tx.notes && (
          <div>
            <div className="field-label">Observações</div>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{tx.notes}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
