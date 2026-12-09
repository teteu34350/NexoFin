import { useLiveQuery } from 'dexie-react-hooks';
import { HandCoins, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PaymentForm, ReceivableDetails, ReceivableForm, STATUS_BADGE } from '../components/receivables/ReceivableSheets';
import { EmptyState } from '../components/ui/Controls';
import { Money } from '../components/ui/Money';
import { Avatar, PageHeader, PrivacyToggle } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { db } from '../db/database';
import { dueLabel, dueStatus, groupByPerson, isSettled, receivedOf, remainingOf } from '../services/receivables';
import type { Receivable } from '../types';
import { addDays, formatDate, todayISO } from '../utils/dates';

type Open = { mode: 'new'; person?: string } | { mode: 'edit'; r: Receivable } | { mode: 'details'; id: string } | { mode: 'pay'; r: Receivable } | null;

/** Quem me deve: quem, quanto e quando combinou de pagar. */
export default function Receivables() {
  const list = useLiveQuery(() => db.receivables.toArray(), []);
  const { settings } = useApp();
  const [open, setOpen] = useState<Open>(null);
  const today = todayISO();

  const data = useMemo(() => {
    if (!list) return null;
    const groups = groupByPerson(list, today);
    const total = groups.reduce((s, g) => s + g.remaining, 0);
    const overdue = groups.reduce((s, g) => s + g.overdue, 0);
    const limit = addDays(today, 30);
    const next30 = list.filter((r) => !isSettled(r) && r.dueDate && r.dueDate >= today && r.dueDate <= limit).reduce((s, r) => s + remainingOf(r), 0);
    const settled = list.filter(isSettled).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { groups, total, overdue, next30, settled };
  }, [list, today]);

  const close = () => setOpen(null);

  return (
    <div className="page">
      <PageHeader
        title="Quem me deve"
        subtitle="Quem, quanto e quando vai te pagar"
        actions={
          <>
            <PrivacyToggle />
            <button className="btn btn-primary btn-sm" onClick={() => setOpen({ mode: 'new' })}>
              <Plus size={16} /> Nova
            </button>
          </>
        }
      />

      {data && data.groups.length === 0 && (
        <div className="card">
          <EmptyState
            icon={<HandCoins size={24} />}
            title={data.settled.length ? 'Ninguém te deve agora' : 'Ninguém te deve ainda'}
            text="Registre quem te deve, quanto e a data combinada. Quando a pessoa pagar, toque em Recebi e o valor entra no seu saldo."
            action={
              <button className="btn btn-primary" onClick={() => setOpen({ mode: 'new' })}>
                Registrar quem me deve
              </button>
            }
          />
        </div>
      )}

      {data && data.groups.length > 0 && (
        <>
          <section className="hero" aria-label="Total a receber">
            <div className="hero-label">Total a receber</div>
            <div className="hero-value">
              <Money value={data.total} />
            </div>
            <div className="row wrap small" style={{ marginTop: 6, gap: 12 }}>
              {data.overdue > 0 && (
                <span className="money expense">
                  Atrasado <Money value={data.overdue} />
                </span>
              )}
              {data.next30 > 0 && (
                <span className="muted">
                  Próximos 30 dias <Money value={data.next30} />
                </span>
              )}
            </div>
          </section>

          <div className="stack">
            {data.groups.map((g) => (
              <section key={g.key} className="card-flat list" aria-label={g.person}>
                <div className="row-between" style={{ padding: '12px 14px' }}>
                  <div className="row" style={{ gap: 12, minWidth: 0 }}>
                    <Avatar name={g.person} size={38} />
                    <div style={{ minWidth: 0 }}>
                      <strong>{g.person}</strong>
                      <div className="small muted">
                        {g.open.length === 1 ? '1 cobrança' : `${g.open.length} cobranças`}
                        {g.nextDue && ` · próxima ${formatDate(g.nextDue, settings.dateFormat)}`}
                      </div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <strong>
                      <Money value={g.remaining} />
                    </strong>
                    <button className="icon-btn sm" onClick={() => setOpen({ mode: 'new', person: g.person })} aria-label={`Nova cobrança para ${g.person}`} title="Nova cobrança">
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
                {g.open.map((r) => (
                  <button key={r.id} className="list-item" onClick={() => setOpen({ mode: 'details', id: r.id })}>
                    <div className="grow">
                      <div className="title">{r.description || 'Sem descrição'}</div>
                      <div className="meta">
                        {r.dueDate ? formatDate(r.dueDate, settings.dateFormat) : 'Sem data'}
                        {receivedOf(r) > 0 && (
                          <>
                            {' · pagou '}
                            <Money value={receivedOf(r)} />
                          </>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="value">
                        <Money value={remainingOf(r)} />
                      </div>
                      <span className={`badge ${STATUS_BADGE[dueStatus(r, today)]}`}>{dueLabel(r, today)}</span>
                    </div>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </>
      )}

      {data && data.settled.length > 0 && (
        <details className="disclosure">
          <summary>Quitados ({data.settled.length})</summary>
          <div className="card-flat list" style={{ marginTop: 8 }}>
            {data.settled.slice(0, 100).map((r) => (
              <button key={r.id} className="list-item" onClick={() => setOpen({ mode: 'details', id: r.id })}>
                <div className="grow">
                  <div className="title">{r.person}</div>
                  <div className="meta">{r.description || 'Sem descrição'}</div>
                </div>
                <span className="value money income">
                  <Money value={r.amount} />
                </span>
              </button>
            ))}
          </div>
        </details>
      )}

      {open?.mode === 'new' && <ReceivableForm person={open.person} onClose={close} />}
      {open?.mode === 'edit' && <ReceivableForm receivable={open.r} onClose={close} />}
      {open?.mode === 'pay' && <PaymentForm receivable={open.r} onClose={close} />}
      {open?.mode === 'details' && (
        <ReceivableDetails id={open.id} onClose={close} onEdit={(r) => setOpen({ mode: 'edit', r })} onPay={(r) => setOpen({ mode: 'pay', r })} />
      )}
    </div>
  );
}
