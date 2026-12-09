import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Segmented } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { IconChip } from '../components/ui/Icons';
import { PageHeader } from '../components/ui/PageHeader';
import { ColorPicker, IconPicker } from '../components/ui/Pickers';
import { Sheet } from '../components/ui/Sheet';
import { useFeedback } from '../context/FeedbackContext';
import { useCategories } from '../hooks/useData';
import { countCategoryUsage, deleteCategory, saveCategory } from '../services/categories';
import type { Category, CategoryKind } from '../types';

function CategoryForm({ category, kind, all, onClose }: { category?: Category; kind: CategoryKind; all: Category[]; onClose: () => void }) {
  const { toast, error, confirm } = useFeedback();
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? 'circle-ellipsis');
  const [color, setColor] = useState(category?.color ?? '#257de0');
  const [moveTo, setMoveTo] = useState('');
  const [usage, setUsage] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const k = category?.kind ?? kind;

  const save = async () => {
    if (!name.trim()) return setErr('Informe um nome.');
    try {
      await saveCategory({ name, kind: k, icon, color }, category?.id);
      toast(category ? 'Categoria atualizada' : 'Categoria criada');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  const remove = async () => {
    if (!category) return;
    const used = usage ?? (await countCategoryUsage(category.id));
    setUsage(used);
    if (used > 0 && !moveTo) return setErr('Esta categoria está em uso. Escolha para onde mover os lançamentos.');
    if (!(await confirm({ title: `Excluir “${category.name}”?`, message: used ? 'Lançamentos e recorrências serão movidos; limites de orçamento desta categoria serão removidos.' : undefined, confirmLabel: 'Excluir', danger: true }))) return;
    try {
      await deleteCategory(category.id, moveTo || undefined);
      toast('Categoria excluída');
      onClose();
    } catch (e) {
      error(e);
    }
  };

  return (
    <Sheet
      title={category ? 'Editar categoria' : 'Nova categoria'}
      onClose={onClose}
      footer={
        <>
          {category && (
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
        <div className="row" style={{ gap: 12 }}>
          <IconChip name={icon} color={color} size={48} />
          <div className="grow">
            <Field label="Nome">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus={!category} />}</Field>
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
        {usage !== null && usage > 0 && (
          <Field label="Mover lançamentos para">
            {(id) => (
              <select id={id} className="select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="">Escolha…</option>
                {all
                  .filter((c) => c.kind === k && c.id !== category?.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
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

export default function Categories() {
  const categories = useCategories();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const list = (categories ?? []).filter((c) => c.kind === kind);
  return (
    <div className="page">
      <PageHeader
        title="Categorias"
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
            <Plus size={16} /> Nova
          </button>
        }
      />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Despesas' },
          { value: 'income', label: 'Entradas' },
        ]}
      />
      <div className="card-flat list">
        {list.map((c) => (
          <button key={c.id} className="list-item" onClick={() => setEditing(c)}>
            <IconChip name={c.icon} color={c.color} />
            <span className="grow title">{c.name}</span>
            {!c.builtIn && <span className="badge">personalizada</span>}
          </button>
        ))}
      </div>
      {editing && categories && <CategoryForm category={editing === 'new' ? undefined : editing} kind={kind} all={categories} onClose={() => setEditing(null)} />}
    </div>
  );
}
