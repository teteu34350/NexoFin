import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { addMonthKey, monthLabel, monthName } from '../../utils/dates';

/** "11/11" */
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
import { Sheet } from './Sheet';

/** Seletor de mês e ano. */
export function MonthSwitcher() {
  const { month, setMonth, currentMonth, period, settings } = useApp();
  // Mês financeiro que não começa no dia 1: mostra as datas para não confundir ("novembro" = 11/11 a 10/12)
  const custom = settings.monthStartDay > 1;
  const [picking, setPicking] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  return (
    <>
      <div className="month-switcher">
        <button className="icon-btn sm" onClick={() => setMonth(addMonthKey(month, -1))} aria-label="Mês anterior">
          <ChevronLeft size={18} />
        </button>
        <button
          className="label"
          onClick={() => {
            setYear(Number(month.slice(0, 4)));
            setPicking(true);
          }}
          aria-label="Escolher mês e ano"
        >
          {monthLabel(month)}
          {custom && <span className="range">{dm(period.start)} a {dm(period.end)}</span>}
        </button>
        <button className="icon-btn sm" onClick={() => setMonth(addMonthKey(month, 1))} aria-label="Próximo mês">
          <ChevronRight size={18} />
        </button>
      </div>
      {picking && (
        <Sheet title="Escolher mês" onClose={() => setPicking(false)}>
          <div className="stack">
            <div className="row-between">
              <button className="icon-btn" onClick={() => setYear((y) => y - 1)} aria-label="Ano anterior">
                <ChevronLeft size={20} />
              </button>
              <strong style={{ fontSize: 18 }}>{year}</strong>
              <button className="icon-btn" onClick={() => setYear((y) => y + 1)} aria-label="Próximo ano">
                <ChevronRight size={20} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {Array.from({ length: 12 }, (_, i) => {
                const key = `${year}-${String(i + 1).padStart(2, '0')}`;
                const active = key === month;
                return (
                  <button
                    key={key}
                    className={`btn ${active ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ textTransform: 'capitalize' }}
                    onClick={() => {
                      setMonth(key);
                      setPicking(false);
                    }}
                  >
                    {monthName(i + 1, true)}
                    {key === currentMonth && !active ? ' •' : ''}
                  </button>
                );
              })}
            </div>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setMonth(currentMonth);
                setPicking(false);
              }}
            >
              Voltar para o mês atual
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
