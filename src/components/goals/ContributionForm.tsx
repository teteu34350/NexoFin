import { useState } from 'react';
import { useFeedback } from '../../context/FeedbackContext';
import { addContribution } from '../../services/goals';
import { todayISO } from '../../utils/dates';
import { parseMoney, validateAmount } from '../../utils/money';
import { Segmented } from '../ui/Controls';
import { Field } from '../ui/Field';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

export function ContributionForm({ goalId, initialKind = 'deposit', onClose }: { goalId: string; initialKind?: 'deposit' | 'withdraw'; onClose: () => void }) {
  const { toast, error } = useFeedback();
  const [kind, setKind] = useState(initialKind);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const save = async () => {
    const cents = parseMoney(amount);
    const msg = validateAmount(cents);
    if (msg) return setErr(msg);
    try {
      await addContribution(goalId, kind, cents!, date, note);
      toast(kind === 'deposit' ? 'Aporte registrado' : 'Retirada registrada');
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      error(e);
    }
  };

  return (
    <Sheet
      title={kind === 'deposit' ? 'Guardar dinheiro' : 'Retirar da meta'}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-lg" onClick={save}>
          {kind === 'deposit' ? 'Registrar aporte' : 'Registrar retirada'}
        </button>
      }
    >
      <div className="stack-lg">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'deposit', label: 'Aporte' },
            { value: 'withdraw', label: 'Retirada' },
          ]}
        />
        <MoneyInput value={amount} onChange={setAmount} autoFocus invalid={Boolean(err)} />
        <Field label="Data">{(id) => <input id={id} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Observação (opcional)">{(id) => <input id={id} className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}</Field>
        <p className="field-hint">O registro de aportes acompanha o progresso da meta. Ele não altera o saldo das suas contas — se quiser, registre também uma transferência para sua conta de reserva.</p>
        {err && <div className="field-error">{err}</div>}
      </div>
    </Sheet>
  );
}
