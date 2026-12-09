import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { TransactionDetails } from '../components/transactions/TransactionDetails';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { VoiceEntry } from '../components/voice/VoiceEntry';
import type { PaymentMethod, Transaction, TransactionType } from '../types';

/** Valores iniciais opcionais de um lançamento novo (ex.: Guardar na caixinha, lançamento por voz). */
export interface TransactionPreset {
  accountId?: string;
  toAccountId?: string;
  description?: string;
  amount?: number; // centavos
  categoryId?: string;
  date?: string;
  paymentMethod?: PaymentMethod;
}

interface Editor {
  newTransaction: (type?: TransactionType, preset?: TransactionPreset) => void;
  editTransaction: (tx: Transaction) => void;
  showTransaction: (id: string) => void;
  /** Abre o lançamento por voz. */
  voiceEntry: () => void;
}

const Ctx = createContext<Editor | null>(null);

type State = { mode: 'new'; type: TransactionType; preset?: TransactionPreset } | { mode: 'edit'; tx: Transaction } | { mode: 'details'; id: string } | { mode: 'voice' } | null;

/** Permite abrir o formulário de lançamento de qualquer tela (botão +, voz, atalhos, listas). */
export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(null);
  const newTransaction = useCallback((type: TransactionType = 'expense', preset?: TransactionPreset) => setState({ mode: 'new', type, preset }), []);
  const editTransaction = useCallback((tx: Transaction) => setState({ mode: 'edit', tx }), []);
  const showTransaction = useCallback((id: string) => setState({ mode: 'details', id }), []);
  const voiceEntry = useCallback(() => setState({ mode: 'voice' }), []);
  const value = useMemo(() => ({ newTransaction, editTransaction, showTransaction, voiceEntry }), [newTransaction, editTransaction, showTransaction, voiceEntry]);
  const close = () => setState(null);
  return (
    <Ctx.Provider value={value}>
      {children}
      {state?.mode === 'new' && <TransactionForm key="new" initialType={state.type} preset={state.preset} onClose={close} />}
      {state?.mode === 'edit' && <TransactionForm key={state.tx.id} transaction={state.tx} onClose={close} />}
      {state?.mode === 'voice' && <VoiceEntry onClose={close} onEdit={(type, preset) => setState({ mode: 'new', type, preset })} />}
      {state?.mode === 'details' && <TransactionDetails id={state.id} onClose={close} onEdit={(tx) => setState({ mode: 'edit', tx })} />}
    </Ctx.Provider>
  );
}

export function useEditor(): Editor {
  const v = useContext(Ctx);
  if (!v) throw new Error('useEditor fora do EditorProvider');
  return v;
}
