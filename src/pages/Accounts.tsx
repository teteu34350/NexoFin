import { ArrowLeftRight, Landmark, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Switch } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { ColorPicker } from '../components/ui/Pickers';
import { Sheet } from '../components/ui/Sheet';
import { useEditor } from '../context/EditorContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAccounts, useTransactions } from '../hooks/useData';
import { ACCOUNT_TYPE_LABELS, countAccountUsage, deleteAccount, saveAccount } from '../services/accounts';
import type { Account, AccountType } from '../types';
import { todayISO } from '../utils/dates';
import { balancesByAccount } from '../utils/finance';
import { centsToInput, parseMoney } from '../utils/money';

function AccountForm({ account, accounts, onClose }: { account?: Account; accounts: Account[]; onClose: () => void }) {
  const { toast, error, confirm } = useFeedback();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [initial, setInitial] = useState(account ? centsToInput(account.initialBalance) : '');
  const [color, setColor] = useState(account?.color ?? '#257de0');
  const [archived, setArchived] = useState(account?.archived ?? false);
  const [moveTo, setMoveTo] = useState('');
  const [usage, setUsage] = useState<number | null>(null);
  const [err, setErr] = useState('');

  const save = async () => {
    const cents = initial.trim() ? parseMoney(initial) : 0;
    if (cents === null) return setErr('Saldo inicial inválido.');
    if (!name.trim()) return setErr('Informe o nome da conta.');
    try {
      await saveAccount({ name, type, initialBalance: cents, color, archived }, account?.id);
      toast(account ? 'Conta atualizada' : 'Conta criada');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  const remove = async () => {
    if (!account) return;
    const used = usage ?? (await countAccountUsage(account.id));
    setUsage(used);
    if (used > 0 && !moveTo) {
      setErr(`Esta conta tem ${used} lançamento(s). Escolha para qual conta movê-los antes de excluir.`);
      return;
    }
    const ok = await confirm({
      title: `Excluir “${account.name}”?`,
      message: used > 0 ? `Os ${used} lançamento(s) serão movidos para “${accounts.find((a) => a.id === moveTo)?.name}”.` : 'Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteAccount(account.id, moveTo || undefined);
      toast('Conta excluída');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title={account ? 'Editar conta' : 'Nova conta'}
      onClose={onClose}
      footer={
        <>
          {account && (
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
        <Field label="Nome">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank, Carteira, Poupança" maxLength={60} autoFocus />}</Field>
        <Field label="Tipo">
          {(id) => (
            <select id={id} className="select" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                <option key={t} value={t}>
                  {ACCOUNT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="field">
          <span className="field-label">Saldo inicial</span>
          <MoneyInput value={initial} onChange={setInitial} compact allowNegative label="Saldo inicial" />
          <span className="field-hint">Quanto havia nesta conta antes do primeiro lançamento no NexoFin.</span>
        </div>
        <div className="field">
          <span className="field-label">Cor</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        {account && (
          <div className="row-between">
            <div>
              <div style={{ fontWeight: 550 }}>Arquivar conta</div>
              <div className="field-hint">Some das opções de novos lançamentos, mas mantém o histórico.</div>
            </div>
            <Switch checked={archived} onChange={setArchived} label="Arquivar conta" />
          </div>
        )}
        {account && usage !== null && usage > 0 && (
          <Field label="Mover lançamentos para">
            {(id) => (
              <select id={id} className="select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="">Escolha…</option>
                {accounts
                  .filter((a) => a.id !== account.id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}
        {err && <div className="field-error">{err}</div>}
      </div>
    </Sheet>
  );
}

export default function Accounts() {
  const accounts = useAccounts();
  const txs = useTransactions();
  const { newTransaction } = useEditor();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const balances = useMemo(() => (accounts && txs ? balancesByAccount(accounts, txs, todayISO()) : new Map<string, number>()), [accounts, txs]);
  const total = [...balances.values()].reduce((s, v) => s + v, 0);
  const active = accounts?.filter((a) => !a.archived) ?? [];
  const archived = accounts?.filter((a) => a.archived) ?? [];

  const renderList = (list: Account[]) => (
    <div className="card-flat list">
      {list.map((a) => (
        <button key={a.id} className="list-item" onClick={() => setEditing(a)}>
          <span className="icon-chip" style={{ background: `color-mix(in srgb, ${a.color} 14%, transparent)`, color: a.color }}>
            <Landmark size={18} />
          </span>
          <div className="grow">
            <div className="title">{a.name}</div>
            <div className="meta">{ACCOUNT_TYPE_LABELS[a.type]}</div>
          </div>
          <span className="value">
            <Money value={balances.get(a.id) ?? 0} tone={(balances.get(a.id) ?? 0) < 0 ? 'expense' : 'none'} />
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <PageHeader
        title="Contas e carteiras"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
              <Plus size={16} /> Nova
            </button>
          </>
        }
      />
      <section className="hero">
        <div className="hero-label">Saldo total hoje</div>
        <div className="hero-value">
          <Money value={total} />
        </div>
      </section>
      <button className="btn btn-secondary" onClick={() => newTransaction('transfer')} disabled={(accounts?.length ?? 0) < 2} style={{ alignSelf: 'flex-start' }}>
        <ArrowLeftRight size={16} /> Transferir entre contas
      </button>
      {accounts && renderList(active)}
      {archived.length > 0 && (
        <section className="stack">
          <h2 className="muted">Arquivadas</h2>
          {renderList(archived)}
        </section>
      )}
      <p className="small subtle">Transferências movem dinheiro entre suas contas sem contar como entrada ou despesa nos relatórios.</p>
      {editing && accounts && <AccountForm account={editing === 'new' ? undefined : editing} accounts={accounts} onClose={() => setEditing(null)} />}
    </div>
  );
}
