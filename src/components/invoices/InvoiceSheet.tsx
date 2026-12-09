import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useEditor } from '../../context/EditorContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useAccounts, useById, useCategories, useTransactions } from '../../hooks/useData';
import { updateSettings } from '../../services/settings';
import type { MonthKey } from '../../types';
import { addMonthKey, formatDate, relativeDayLabel, todayISO } from '../../utils/dates';
import { buildInvoice, invoiceConfigOf, invoiceMonthName, type Invoice } from '../../utils/invoices';
import { Money } from '../ui/Money';
import { Sheet } from '../ui/Sheet';
import { TransactionRow } from '../transactions/TransactionRow';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export const INVOICE_STATUS: Record<Invoice['status'], { label: string; badge: string }> = {
  open: { label: 'Aberta', badge: 'accent' },
  closed: { label: 'Fechada', badge: 'warning' },
  paid: { label: 'Paga', badge: 'success' },
};

/** Fatura do cartão: total, fechamento, vencimento e as compras que a compõem. */
export function InvoiceSheet({ initialKey, onClose }: { initialKey: MonthKey; onClose: () => void }) {
  const { settings } = useApp();
  const { showTransaction } = useEditor();
  const { error } = useFeedback();
  const txs = useTransactions();
  const accMap = useById(useAccounts());
  const catMap = useById(useCategories());
  const [key, setKey] = useState(initialKey);
  const cfg = invoiceConfigOf(settings);
  const paidKeys = settings.paidInvoices ?? [];
  const today = todayISO();
  const inv = useMemo(() => buildInvoice(key, txs ?? [], cfg, today, paidKeys), [key, txs, cfg.closingDay, cfg.dueDay, today, paidKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch: Parameters<typeof updateSettings>[0]) => updateSettings(patch).catch(error);
  const togglePaid = () => save({ paidInvoices: inv.paid ? paidKeys.filter((k) => k !== key) : [...paidKeys, key].slice(-240) });
  const status = INVOICE_STATUS[inv.status];

  return (
    <Sheet
      title={`Fatura de ${invoiceMonthName(key, cfg)}`}
      onClose={onClose}
      headerAction={
        <>
          <button className="icon-btn" onClick={() => setKey(addMonthKey(key, -1))} aria-label="Fatura anterior" title="Fatura anterior">
            <ChevronLeft size={20} />
          </button>
          <button className="icon-btn" onClick={() => setKey(addMonthKey(key, 1))} aria-label="Próxima fatura" title="Próxima fatura">
            <ChevronRight size={20} />
          </button>
        </>
      }
      footer={
        inv.status !== 'open' && (
          <button className={`btn btn-lg ${inv.paid ? 'btn-secondary' : 'btn-primary'}`} onClick={togglePaid}>
            {inv.paid ? 'Desmarcar como paga' : (<><Check size={18} /> Marcar como paga</>)}
          </button>
        )
      }
    >
      <div className="stack-lg">
        <div>
          <div className="hero-value" style={{ fontSize: 34 }}>
            <Money value={inv.total} />
          </div>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <span className={`badge ${status.badge}`}>{status.label}</span>
            <span className="small muted">
              {inv.status === 'open' ? `Fecha ${relativeDayLabel(inv.end).toLowerCase()}` : `Fechou ${formatDate(inv.end, settings.dateFormat)}`} · vence {formatDate(inv.due, settings.dateFormat)}
            </span>
          </div>
        </div>

        <p className="small muted">
          Compras de {formatDate(inv.start, settings.dateFormat)} a {formatDate(inv.end, settings.dateFormat)} pagas no crédito. A fatura é só para consulta: não vira um lançamento. Cada compra já desconta no previsto do mês em que foi feita, e o mês do vencimento desconta também a parte comprada nos meses anteriores.
        </p>

        {inv.items.length === 0 ? (
          <p className="small muted">Nenhuma compra no crédito nesta fatura.</p>
        ) : (
          <section className="stack" style={{ gap: 8 }}>
            <h3 className="field-label">
              {inv.items.length} {inv.items.length === 1 ? 'lançamento' : 'lançamentos'}
            </h3>
            <div className="card-flat list">
              {inv.items.map((t) => (
                <TransactionRow key={t.id} tx={t} categories={catMap} accounts={accMap} onClick={() => showTransaction(t.id)} showDate={formatDate(t.date, settings.dateFormat)} />
              ))}
            </div>
          </section>
        )}

        <details className="disclosure">
          <summary>Fechamento e vencimento do cartão</summary>
          <div className="form-grid two" style={{ marginTop: 10 }}>
            <label className="field">
              <span className="field-label">Fecha no dia</span>
              <select className="select" value={cfg.closingDay} onChange={(e) => save({ cardClosingDay: Number(e.target.value) })}>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d === 31 ? 'Último dia do mês' : d}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Vence no dia</span>
              <select className="select" value={cfg.dueDay} onChange={(e) => save({ cardDueDay: Number(e.target.value) })}>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="field-hint" style={{ marginTop: 6 }}>Veja as datas no app do seu banco (a última compra de cada fatura mostra o dia do fechamento). Compras feitas depois do fechamento vão para a fatura seguinte.</p>
        </details>
      </div>
    </Sheet>
  );
}
