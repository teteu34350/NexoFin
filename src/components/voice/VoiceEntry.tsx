import { AlertTriangle, Check, Mic, Pencil, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TransactionPreset } from '../../context/EditorContext';
import { useFeedback } from '../../context/FeedbackContext';
import { db } from '../../db/database';
import { useAccounts, useCategories } from '../../hooks/useData';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { PAYMENT_LABELS } from '../../reports/buildReport';
import { deleteTransaction, saveTransaction } from '../../services/transactions';
import type { Transaction } from '../../types';
import { relativeDayLabel } from '../../utils/dates';
import { parseVoiceEntry } from '../../utils/voiceParser';
import { Money } from '../ui/Money';
import { Sheet } from '../ui/Sheet';

const LAST_ACCOUNT = 'nexofin:lastAccount';
const EXAMPLES = ['Gastei 45 reais no mercado no pix', 'Recebi 1.500 de salário', 'Uber 23 e 90 ontem no crédito', 'Paguei 120 de luz categoria contas'];

interface Props {
  onClose: () => void;
  /** Abre o formulário completo já preenchido com o que foi entendido. */
  onEdit: (type: 'income' | 'expense', preset: TransactionPreset) => void;
}

const SOURCE_HINT = { spoken: 'você falou', guessed: 'sugerida', default: 'padrão' } as const;

/** Lançamento por voz: ouve a frase, mostra um card com o que será salvo e pede confirmação. */
export function VoiceEntry({ onClose, onEdit }: Props) {
  const { toast, error } = useFeedback();
  const categories = useCategories();
  const accounts = useAccounts(false);
  const [text, setText] = useState('');
  const [history, setHistory] = useState<Transaction[]>([]);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const speech = useSpeechRecognition(setText);

  useEffect(() => {
    db.transactions.orderBy('date').reverse().limit(400).toArray().then(setHistory).catch(() => undefined);
  }, []);

  // Começa a ouvir assim que abre; sem suporte a voz, o campo de texto recebe o foco
  // (o microfone do teclado do celular também funciona para ditar).
  useEffect(() => {
    if (speech.supported) speech.start();
    else requestAnimationFrame(() => inputRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draft = useMemo(() => {
    if (!text.trim() || !categories || !accounts) return null;
    return parseVoiceEntry(text, { categories, accounts, history, defaultAccountId: localStorage.getItem(LAST_ACCOUNT) ?? undefined });
  }, [text, categories, accounts, history]);

  const category = categories?.find((c) => c.id === draft?.categoryId);
  const account = accounts?.find((a) => a.id === draft?.accountId);
  const everydayAccounts = accounts?.filter((a) => a.type !== 'reserve').length ?? 0;
  const listening = speech.state === 'listening';
  const canSave = Boolean(draft?.amount && draft.categoryId && draft.accountId) && !listening && !saving;

  const save = async () => {
    if (!draft || !canSave) return;
    setSaving(true);
    try {
      const tx = await saveTransaction({
        type: draft.type,
        amount: draft.amount!,
        description: draft.description,
        categoryId: draft.categoryId,
        accountId: draft.accountId!,
        date: draft.date,
        paymentMethod: draft.paymentMethod,
      });
      toast(draft.type === 'income' ? 'Entrada registrada' : 'Despesa registrada', 'success', {
        label: 'Desfazer',
        onClick: () => void deleteTransaction(tx.id).then(() => toast('Lançamento desfeito')),
      });
      onClose();
    } catch (e) {
      error(e);
      setSaving(false);
    }
  };

  const edit = () => {
    if (!draft) return;
    speech.stop();
    onEdit(draft.type, {
      amount: draft.amount ?? undefined,
      description: draft.description,
      categoryId: draft.categoryId,
      accountId: draft.accountId,
      date: draft.date,
      paymentMethod: draft.paymentMethod,
    });
  };

  return (
    <Sheet
      title="Lançar por voz"
      onClose={onClose}
      footer={
        draft && (
          <>
            <button className="btn btn-secondary btn-lg" onClick={edit} disabled={listening}>
              <Pencil size={16} /> Editar
            </button>
            <button className="btn btn-primary btn-lg" onClick={save} disabled={!canSave}>
              <Check size={18} /> {saving ? 'Salvando…' : 'Salvar'}
            </button>
          </>
        )
      }
    >
      <div className="stack-lg">
        <div className="voice-listen">
          {speech.supported && (
            <button
              type="button"
              className={`voice-mic ${listening ? 'on' : ''}`}
              onClick={listening ? speech.stop : speech.start}
              aria-label={listening ? 'Parar de ouvir' : 'Falar'}
            >
              {listening ? <Square size={22} fill="currentColor" /> : <Mic size={28} />}
            </button>
          )}
          <p className="voice-status" aria-live="polite">
            {listening
              ? speech.interim || 'Ouvindo… fale o lançamento'
              : !speech.supported
                ? 'Digite ou dite pelo microfone do teclado'
                : draft
                  ? 'Toque no microfone para falar de novo'
                  : 'Toque no microfone e fale'}
          </p>
        </div>

        {speech.error && (
          <div className="banner warning small">
            <AlertTriangle size={18} />
            <span>{speech.error}</span>
          </div>
        )}

        {!listening && (
          <input
            ref={inputRef}
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            placeholder="Ex.: gastei 45 reais no mercado no pix"
            aria-label="O que você disse"
            enterKeyHint="done"
            maxLength={200}
          />
        )}

        {draft && !listening ? (
          <div className="voice-card">
            <div className="row-between">
              <span className={`badge ${draft.type === 'income' ? 'success' : 'danger'}`}>{draft.type === 'income' ? 'Entrada' : 'Despesa'}</span>
              {draft.amount ? (
                <span className="voice-amount">
                  <Money value={draft.type === 'expense' ? -draft.amount : draft.amount} signed tone={draft.type} alwaysVisible />
                </span>
              ) : (
                <span className="badge warning">Sem valor</span>
              )}
            </div>
            <div className="voice-desc">{draft.description}</div>
            <div className="card-flat list">
              <div className="row-between voice-row">
                <span className="muted small">Categoria</span>
                <span className="row" style={{ gap: 6 }}>
                  {category && <span className="voice-dot" style={{ background: category.color }} />}
                  <strong>{category?.name ?? '—'}</strong>
                  {draft.categorySource && <span className="muted small">· {SOURCE_HINT[draft.categorySource]}</span>}
                </span>
              </div>
              {everydayAccounts > 1 && (
                <div className="row-between voice-row">
                  <span className="muted small">{draft.type === 'income' ? 'Recebido em' : 'Conta'}</span>
                  <strong>{account?.name ?? '—'}</strong>
                </div>
              )}
              <div className="row-between voice-row">
                <span className="muted small">Data</span>
                <strong>{relativeDayLabel(draft.date)}</strong>
              </div>
              {draft.type === 'expense' && draft.paymentMethod && (
                <div className="row-between voice-row">
                  <span className="muted small">Pagamento</span>
                  <strong>{PAYMENT_LABELS[draft.paymentMethod]}</strong>
                </div>
              )}
            </div>
            {!draft.amount && <p className="field-error">Não entendi o valor. Fale de novo, corrija o texto ou toque em Editar.</p>}
          </div>
        ) : (
          !listening && (
            <div className="voice-examples">
              <span className="field-label">Experimente falar</span>
              {EXAMPLES.map((ex) => (
                <span key={ex} className="muted small">
                  “{ex}”
                </span>
              ))}
            </div>
          )
        )}
      </div>
    </Sheet>
  );
}
