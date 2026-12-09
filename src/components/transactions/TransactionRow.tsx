import { ArrowLeftRight, Repeat } from 'lucide-react';
import type { Account, Category, Transaction } from '../../types';
import { PAYMENT_LABELS } from '../../reports/buildReport';
import { IconChip } from '../ui/Icons';
import { Money } from '../ui/Money';

interface Props {
  tx: Transaction;
  categories: Map<string, Category>;
  accounts: Map<string, Account>;
  onClick: () => void;
  showDate?: string;
}

export function TransactionRow({ tx, categories, accounts, onClick, showDate }: Props) {
  const cat = tx.categoryId ? categories.get(tx.categoryId) : undefined;
  const account = accounts.get(tx.accountId);
  const meta =
    tx.type === 'transfer'
      ? `${account?.name ?? '—'} → ${tx.toAccountId ? (accounts.get(tx.toAccountId)?.name ?? '—') : '—'}`
      : [cat?.name, account?.name, tx.paymentMethod ? PAYMENT_LABELS[tx.paymentMethod] : null].filter(Boolean).join(' · ');
  return (
    <button className="list-item" onClick={onClick}>
      {tx.type === 'transfer' ? (
        <span className="icon-chip">
          <ArrowLeftRight size={18} />
        </span>
      ) : (
        <IconChip name={cat?.icon ?? 'circle-ellipsis'} color={cat?.color} />
      )}
      <div className="grow">
        <div className="title row" style={{ gap: 6 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{tx.description}</span>
          {tx.recurrenceId && <Repeat size={12} className="subtle" aria-label="Recorrente" />}
        </div>
        <div className="meta">{showDate ? `${showDate} · ${meta}` : meta}</div>
      </div>
      <span className="value">
        <Money value={tx.type === 'expense' ? -tx.amount : tx.amount} signed={tx.type !== 'transfer'} tone={tx.type === 'income' ? 'income' : tx.type === 'transfer' ? 'transfer' : 'none'} />
      </span>
    </button>
  );
}
