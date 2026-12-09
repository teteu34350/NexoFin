import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { TransactionDetails } from '../components/transactions/TransactionDetails';
import { TransactionForm } from '../components/transactions/TransactionForm';
import type { Transaction, TransactionType } from '../types';

/** Valores iniciais opcionais de um lançamento novo (ex.: Guardar na caixinha). */
export interface TransactionPreset {
  accountId?: string;
  toAccountId?: string;
  description?: string;
}

interface Editor {
  newTransaction: (type?: TransactionType, preset?: TransactionPreset) => void;
  editTransaction: (tx: Transaction) => void;
  showTransaction: (id: string) => void;
}

const Ctx = createContext<Editor | null>(null);

type State = { mode: 'new'; type: TransactionType; preset?: TransactionPreset } | { mode: 'edit'; tx: Transaction } | { mode: 'details'; id: string } | null;

/** Permite abrir o formulário de lançamento de qualquer tela (botão +, atalhos, listas). */
export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(null);
  const newTransaction = useCallback((type: TransactionType = 'expense', preset?: TransactionPreset) => setState({ mode: 'new', type, preset }), []);
  const editTransaction = useCallback((tx: Transaction) => setState({ mode: 'edit', tx }), []);
  const showTransaction = useCallback((id: string) => setState({ mode: 'details', id }), []);
  const value = useMemo(() => ({ newTransaction, editTransaction, showTransaction }), [newTransaction, editTransaction, showTransaction]);
  const close = () => setState(null);
  return (
    <Ctx.Provider value={value}>
      {children}
      {state?.mode === 'new' && <TransactionForm key="new" initialType={state.type} preset={state.preset} onClose={close} />}
      {state?.mode === 'edit' && <TransactionForm key={state.tx.id} transaction={state.tx} onClose={close} />}
      {state?.mode === 'details' && <TransactionDetails id={state.id} onClose={close} onEdit={(tx) => setState({ mode: 'edit', tx })} />}
    </Ctx.Provider>
  );
}

export function useEditor(): Editor {
  const v = useContext(Ctx);
  if (!v) throw new Error('useEditor fora do EditorProvider');
  return v;
}
