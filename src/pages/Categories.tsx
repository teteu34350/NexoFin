import { Plus } from 'lucide-react';
import { useState } from 'react';
import { CategoryForm } from '../components/categories/CategoryForm';
import { Segmented } from '../components/ui/Controls';
import { IconChip } from '../components/ui/Icons';
import { PageHeader } from '../components/ui/PageHeader';
import { useCategories } from '../hooks/useData';
import type { Category, CategoryKind } from '../types';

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
