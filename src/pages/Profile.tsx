import { Camera, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Field } from '../components/ui/Field';
import { Avatar, PageHeader } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { ValidationError } from '../services/schemas';
import { updateProfile } from '../services/settings';
import { resizeImage } from '../utils/image';
import { CURRENCIES } from '../utils/money';

export default function Profile() {
  const { profile, ready } = useApp();
  const { toast, error } = useFeedback();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [bio, setBio] = useState('');
  const [currency, setCurrency] = useState('BRL');
  const [startDate, setStartDate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ready || loaded) return;
    setName(profile.name);
    setEmail(profile.email ?? '');
    setBio(profile.bio ?? '');
    setCurrency(profile.currency);
    setStartDate(profile.startDate ?? '');
    setLoaded(true);
  }, [ready, loaded, profile]);

  const save = async () => {
    setErrors({});
    try {
      await updateProfile({ name: name.trim(), email: email.trim() || undefined, bio: bio.trim() || undefined, currency, startDate: startDate || undefined });
      toast('Perfil salvo');
    } catch (e) {
      if (e instanceof ValidationError && e.field) setErrors({ [e.field]: e.message });
      else error(e);
    }
  };

  const onPhoto = async (file?: File) => {
    if (!file) return;
    try {
      // 512 px com alta qualidade: nítido no app e leve no backup
      const photo = await resizeImage(file, 512, 0.9);
      await updateProfile({ photo });
      toast('Foto atualizada');
    } catch (e) {
      error(e);
    }
  };

  return (
    <div className="page">
      <PageHeader title="Perfil" subtitle="Informações guardadas só neste aparelho" />
      <section className="row" style={{ gap: 16 }}>
        <Avatar name={name || profile.name} photo={profile.photo} size={84} />
        <div className="stack" style={{ gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
            <Camera size={16} /> {profile.photo ? 'Alterar foto' : 'Adicionar foto'}
          </button>
          {profile.photo && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                await updateProfile({ photo: undefined });
                toast('Foto removida');
              }}
            >
              <Trash2 size={16} /> Remover foto
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              onPhoto(f);
            }}
          />
        </div>
      </section>

      <section className="card stack-lg">
        <Field label="Nome ou apelido">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Como quer ser chamado?" />}</Field>
        <Field label="E-mail (opcional)" hint="Apenas informativo — não há login nem envio de e-mails." error={errors.email}>
          {(id) => <input id={id} className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="email" />}
        </Field>
        <Field label="Sobre você (opcional)">{(id) => <textarea id={id} className="textarea" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} />}</Field>
        <div className="form-grid two">
          <Field label="Moeda">
            {(id) => (
              <select id={id} className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Início do controle financeiro">{(id) => <input id={id} type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}</Field>
        </div>
        <button className="btn btn-primary" onClick={save}>
          Salvar perfil
        </button>
      </section>
    </div>
  );
}
