import { ArrowDownToLine, ArrowUpFromLine, PiggyBank, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { Money } from '../components/ui/Money';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { TransactionRow } from '../components/transactions/TransactionRow';
import { useEditor } from '../context/EditorContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAccounts, useById, useCategories, useTransactions } from '../hooks/useData';
import { saveAccount } from '../services/accounts';
import type { Account } from '../types';
import { relativeDayLabel, todayISO } from '../utils/dates';
import { balancesByAccount } from '../utils/finance';
import { parseMoney } from '../utils/money';

/** Caixinhas são contas do tipo "reserva": guardar e resgatar são transferências com a conta do dia a dia. */
const isCaixinha = (a: Account) => a.type === 'reserve';
/** Conta de onde sai (ou para onde volta) o dinheiro: a conta corrente, senão a primeira que não é caixinha nem cartão. */
const mainAccount = (accounts: Account[]) =>
  accounts.find((a) => !a.archived && a.type === 'checking') ?? accounts.find((a) => !a.archived && !isCaixinha(a) && a.type !== 'other');

function NewCaixinha({ onClose }: { onClose: () => void }) {
  const { toast, error } = useFeedback();
  const [name, setName] = useState('');
  const [initial, setInitial] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    const cents = initial.trim() ? parseMoney(initial) : 0;
    if (cents === null) return setErr('Valor inválido.');
    if (!name.trim()) return setErr('Dê um nome para a caixinha.');
    try {
      await saveAccount({ name, type: 'reserve', initialBalance: cents, color: '#00b894' });
      toast('Caixinha criada');
      onClose();
    } catch (e) {
      error(e);
    }
  };
  return (
    <Sheet
      title="Nova caixinha"
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={save}>
          Criar caixinha
        </button>
      }
    >
      <div className="stack-lg">
        <Field label="Nome">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Reserva, Viagem, Caixinha Nubank" maxLength={60} autoFocus />}</Field>
        <div className="field">
          <span className="field-label">Quanto já tem nela</span>
          <MoneyInput value={initial} onChange={setInitial} compact label="Quanto já tem nela" />
          <span className="field-hint">O valor que já estava guardado antes de começar a usar o app. Pode deixar em branco.</span>
        </div>
        {err && <div className="field-error">{err}</div>}
      </div>
    </Sheet>
  );
}

export default function Caixinhas() {
  const accounts = useAccounts();
  const txs = useTransactions();
  const categories = useCategories();
  const { newTransaction, showTransaction } = useEditor();
  const [creating, setCreating] = useState(false);
  const accMap = useById(accounts);
  const catMap = useById(categories);

  const data = useMemo(() => {
    if (!accounts || !txs) return null;
    const boxes = accounts.filter((a) => isCaixinha(a) && !a.archived);
    const ids = new Set(accounts.filter(isCaixinha).map((a) => a.id));
    const balances = balancesByAccount(accounts, txs, todayISO());
    const moves = txs
      .filter((t) => t.type === 'transfer' && (ids.has(t.accountId) || ids.has(t.toAccountId ?? '')))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    const total = boxes.reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
    return { boxes, balances, moves, total, main: mainAccount(accounts) };
  }, [accounts, txs]);

  const guardar = (box: Account) => newTransaction('transfer', { accountId: data?.main?.id, toAccountId: box.id, description: `Guardar na ${box.name}` });
  const resgatar = (box: Account) => newTransaction('transfer', { accountId: box.id, toAccountId: data?.main?.id, description: `Resgate da ${box.name}` });

  return (
    <div className="page">
      <PageHeader
        title="Caixinhas"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
              <Plus size={16} /> Nova
            </button>
          </>
        }
      />
      {data && data.boxes.length === 0 && (
        <div className="card">
          <EmptyState
            icon={<PiggyBank size={24} />}
            title="Nenhuma caixinha ainda"
            text="Crie uma caixinha para separar o dinheiro guardado. Guardar e resgatar não contam como gasto nem como entrada."
            action={
              <button className="btn btn-primary" onClick={() => setCreating(true)}>
                Criar caixinha
              </button>
            }
          />
        </div>
      )}
      {data && data.boxes.length > 0 && (
        <>
          <section className="hero">
            <div className="hero-label">Total guardado</div>
            <div className="hero-value">
              <Money value={data.total} />
            </div>
          </section>
          <div className="stack">
            {data.boxes.map((box) => (
              <section key={box.id} className="card stack" style={{ gap: 12 }}>
                <div className="row-between">
                  <div className="row" style={{ gap: 12 }}>
                    <span className="icon-chip" style={{ background: `color-mix(in srgb, ${box.color} 14%, transparent)`, color: box.color }}>
                      <PiggyBank size={18} />
                    </span>
                    <strong>{box.name}</strong>
                  </div>
                  <strong>
                    <Money value={data.balances.get(box.id) ?? 0} />
                  </strong>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn btn-secondary btn-sm grow" onClick={() => guardar(box)} disabled={!data.main}>
                    <ArrowDownToLine size={16} /> Guardar
                  </button>
                  <button className="btn btn-secondary btn-sm grow" onClick={() => resgatar(box)} disabled={!data.main}>
                    <ArrowUpFromLine size={16} /> Resgatar
                  </button>
                </div>
              </section>
            ))}
          </div>
          <section className="stack" style={{ gap: 8 }}>
            <h2>Movimentações</h2>
            {data.moves.length === 0 ? (
              <p className="small muted">Nada guardado ou resgatado ainda.</p>
            ) : (
              <div className="card-flat list">
                {data.moves.slice(0, 60).map((t) => (
                  <TransactionRow key={t.id} tx={t} categories={catMap} accounts={accMap} onClick={() => showTransaction(t.id)} showDate={relativeDayLabel(t.date)} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
      <p className="small subtle">Guardar e resgatar são transferências entre a sua conta e a caixinha: não entram como gasto nem como entrada nos relatórios.</p>
      {creating && <NewCaixinha onClose={() => setCreating(false)} />}
    </div>
  );
}
