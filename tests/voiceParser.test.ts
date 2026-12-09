import { describe, expect, it } from 'vitest';
import { defaultCategories } from '../src/db/defaults';
import type { Account } from '../src/types';
import { parseVoiceEntry, type VoiceContext } from '../src/utils/voiceParser';

const now = '2026-12-09T12:00:00.000Z';
const acc = (id: string, name: string, type: Account['type'] = 'checking'): Account => ({
  id, name, type, initialBalance: 0, color: '#000', archived: false, createdAt: now, updatedAt: now,
});

const ctx: VoiceContext = {
  categories: defaultCategories(now),
  accounts: [acc('acc-wallet', 'Carteira', 'wallet'), acc('acc-nu', 'Nubank'), acc('acc-box', 'Reserva', 'reserve')],
  defaultAccountId: 'acc-wallet',
  today: '2026-12-09', // quarta-feira
};
const parse = (text: string, extra: Partial<VoiceContext> = {}) => parseVoiceEntry(text, { ...ctx, ...extra });

describe('parseVoiceEntry', () => {
  it('despesa simples com local e pix', () => {
    const r = parse('gastei 45 reais no mercado no pix');
    expect(r).toMatchObject({ type: 'expense', amount: 4500, description: 'Mercado', categoryId: 'cat-exp-food', paymentMethod: 'pix', date: '2026-12-09', accountId: 'acc-wallet' });
  });

  it('entrada com valor no formato do reconhecedor', () => {
    const r = parse('recebi R$ 1.500,00 de salário');
    expect(r).toMatchObject({ type: 'income', amount: 150000, categoryId: 'cat-inc-salary' });
    expect(r.paymentMethod).toBeUndefined();
  });

  it('valores por extenso e centavos', () => {
    expect(parse('almoço trinta e cinco reais').amount).toBe(3500);
    expect(parse('paguei mil e duzentos de aluguel').amount).toBe(120000);
    expect(parse('uber 23,90').amount).toBe(2390);
    expect(parse('café 8 reais e 50 centavos').amount).toBe(850);
    expect(parse('lanche 12 e 50 centavos').amount).toBe(1250);
    expect(parse('gastei 2 mil na viagem').amount).toBe(200000);
    expect(parse('R$50 de gasolina').amount).toBe(5000);
  });

  it('"uma" como artigo não vira valor', () => {
    const r = parse('comprei uma pizza de 60 reais');
    expect(r.amount).toBe(6000);
    expect(r.description).toBe('Pizza');
  });

  it('datas faladas', () => {
    expect(parse('uber 20 ontem').date).toBe('2026-12-08');
    expect(parse('uber 20 anteontem').date).toBe('2026-12-07');
    expect(parse('uber 20 antes de ontem').date).toBe('2026-12-07');
    expect(parse('farmácia 30 reais dia 3').date).toBe('2026-12-03');
    expect(parse('farmácia 30 reais dia 28').date).toBe('2026-11-28');
    expect(parse('farmácia 30 reais dia 5 de outubro').date).toBe('2026-10-05');
    expect(parse('cinema 40 reais na sexta').date).toBe('2026-12-04');
    const r = parse('farmácia dia 3 30 reais');
    expect(r.amount).toBe(3000);
  });

  it('categoria falada tem prioridade', () => {
    const r = parse('gastei 80 reais no mercado categoria lazer');
    expect(r).toMatchObject({ categoryId: 'cat-exp-leisure', categorySource: 'spoken', description: 'Mercado', amount: 8000 });
  });

  it('categoria falada define o tipo', () => {
    const r = parse('300 reais categoria freelances');
    expect(r).toMatchObject({ type: 'income', categoryId: 'cat-inc-freelance', description: 'Freelances' });
  });

  it('conta citada e forma de pagamento', () => {
    const r = parse('paguei 150 reais de luz no cartão de crédito do nubank');
    expect(r).toMatchObject({ accountId: 'acc-nu', accountSpoken: true, paymentMethod: 'credit', categoryId: 'cat-exp-bills', description: 'Luz' });
  });

  it('caixinhas não recebem lançamentos por voz', () => {
    expect(parse('gastei 10 reais na reserva').accountId).toBe('acc-wallet');
  });

  it('sem categoria reconhecida usa "Outros"', () => {
    const r = parse('gastei 25 reais com presente pro Zé'.replace('presente', 'lembrança'));
    expect(r).toMatchObject({ categoryId: 'cat-exp-other', categorySource: 'default', description: 'Lembrança pro Zé' });
  });

  it('aprende a categoria pelo histórico', () => {
    const r = parse('padoca do seu João 15 reais', { history: [{ description: 'Padoca do seu João', categoryId: 'cat-exp-food', type: 'expense' }] });
    expect(r).toMatchObject({ categoryId: 'cat-exp-food', description: 'Padoca do seu João' });
  });

  it('frases no formato do reconhecedor do Chrome', () => {
    expect(parse('Gastei R$ 45 no mercado no Pix')).toMatchObject({ amount: 4500, description: 'Mercado', paymentMethod: 'pix' });
    expect(parse('R$ 23,90 de Uber ontem no crédito')).toMatchObject({ amount: 2390, description: 'Uber', categoryId: 'cat-exp-transport', paymentMethod: 'credit', date: '2026-12-08' });
    expect(parse('recebi 1,5 mil de freela')).toMatchObject({ type: 'income', amount: 150000, categoryId: 'cat-inc-freelance' });
    expect(parse('dois mil e quinhentos de salário')).toMatchObject({ type: 'income', amount: 250000 });
  });

  it('"mais" é entrada e "menos" é despesa', () => {
    expect(parse('mais 50 do bico')).toMatchObject({ type: 'income', amount: 5000, description: 'Bico', categoryId: 'cat-inc-extra' });
    expect(parse('mais cinquenta e dois reais')).toMatchObject({ type: 'income', amount: 5200 });
    expect(parse('menos R$ 32 de farmácia')).toMatchObject({ type: 'expense', amount: 3200, description: 'Farmácia', categoryId: 'cat-exp-health' });
    expect(parse('menos 32 reais')).toMatchObject({ type: 'expense', amount: 3200 });
    expect(parse('+ R$ 50 venda do tênis')).toMatchObject({ type: 'income', amount: 5000 });
    expect(parse('+50 pix da Ana')).toMatchObject({ type: 'income', amount: 5000 });
    expect(parse('-32 uber')).toMatchObject({ type: 'expense', amount: 3200, description: 'Uber' });
    expect(parse('R$ -32,50 lanche')).toMatchObject({ type: 'expense', amount: 3250, description: 'Lanche' });
    // o sinal vale mais que a categoria deduzida: "mais 100 mercado" é entrada (ex.: reembolso)
    expect(parse('mais 100 reembolso do mercado').type).toBe('income');
    // com verbo, "mais" significa "outra vez"
    expect(parse('gastei mais 50 no mercado')).toMatchObject({ type: 'expense', amount: 5000, description: 'Mercado' });
  });

  it('sem valor devolve null', () => {
    expect(parse('gastei no mercado').amount).toBeNull();
  });
});
