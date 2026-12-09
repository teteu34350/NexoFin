import { ImagePlus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFeedback } from '../../context/FeedbackContext';
import { GOAL_CATEGORIES, saveGoal } from '../../services/goals';
import type { Goal } from '../../types';
import { addMonths, todayISO } from '../../utils/dates';
import { resizeImage } from '../../utils/image';
import { centsToInput, parseMoney, validateAmount } from '../../utils/money';
import { Field } from '../ui/Field';
import { MoneyInput } from '../ui/MoneyInput';
import { ColorPicker, IconPicker } from '../ui/Pickers';
import { Sheet } from '../ui/Sheet';

export function GoalForm({ goal, onClose, onSaved }: { goal?: Goal; onClose: () => void; onSaved?: (g: Goal) => void }) {
  const { toast, error } = useFeedback();
  const [name, setName] = useState(goal?.name ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [target, setTarget] = useState(goal ? centsToInput(goal.targetAmount) : '');
  const [initial, setInitial] = useState('');
  const [deadline, setDeadline] = useState(goal?.deadline ?? addMonths(todayISO(), 12));
  const [category, setCategory] = useState(goal?.category ?? 'Outro');
  const [icon, setIcon] = useState(goal?.icon ?? 'target');
  const [color, setColor] = useState(goal?.color ?? '#257de0');
  const [image, setImage] = useState(goal?.image ?? '');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    const cents = parseMoney(target);
    const initCents = initial.trim() ? parseMoney(initial) : 0;
    const msg = !name.trim() ? 'Dê um nome para a meta.' : validateAmount(cents) ? 'Informe o valor desejado.' : initCents === null || initCents < 0 ? 'Valor acumulado inválido.' : '';
    if (msg) return setErr(msg);
    try {
      const saved = await saveGoal({ name, description, targetAmount: cents!, deadline: deadline || undefined, category, icon, color, image: image || undefined }, goal?.id, initCents ?? 0);
      toast(goal ? 'Meta atualizada' : 'Meta criada');
      onSaved?.(saved);
      onClose();
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title={goal ? 'Editar meta' : 'Nova meta'}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-lg" onClick={save}>
          Salvar meta
        </button>
      }
    >
      <div className="stack-lg">
        <Field label="O que você quer conquistar?">
          {(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Notebook novo, Viagem, Reserva de emergência" maxLength={80} autoFocus={!goal} />}
        </Field>
        <div className="field">
          <span className="field-label">Valor desejado</span>
          <MoneyInput value={target} onChange={setTarget} compact label="Valor desejado" />
        </div>
        {!goal && (
          <div className="field">
            <span className="field-label">Já tenho guardado (opcional)</span>
            <MoneyInput value={initial} onChange={setInitial} compact label="Valor já acumulado" />
          </div>
        )}
        <div className="form-grid two">
          <Field label="Prazo final" hint="Deixe vazio se não houver prazo.">
            {(id) => <input id={id} type="date" className="input" value={deadline} min={todayISO()} onChange={(e) => setDeadline(e.target.value)} />}
          </Field>
          <Field label="Categoria">
            {(id) => (
              <select id={id} className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Descrição (opcional)">{(id) => <textarea id={id} className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />}</Field>
        <div className="field">
          <span className="field-label">Imagem (opcional)</span>
          <div className="row">
            {image ? (
              <>
                <img src={image} alt="" className="goal-cover" style={{ width: 72, height: 72 }} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImage('')}>
                  <X size={14} /> Remover
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={16} /> Escolher imagem
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  setImage(await resizeImage(f, 640));
                } catch (er) {
                  error(er);
                }
              }}
            />
          </div>
        </div>
        <div className="field">
          <span className="field-label">Ícone</span>
          <IconPicker value={icon} onChange={setIcon} color={color} />
        </div>
        <div className="field">
          <span className="field-label">Cor</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        {err && <div className="field-error">{err}</div>}
      </div>
    </Sheet>
  );
}

export function GoalAvatar({ goal, size = 48 }: { goal: Goal; size?: number }) {
  if (goal.image) return <img src={goal.image} alt="" className="goal-cover" style={{ width: size, height: size }} />;
  return null;
}
