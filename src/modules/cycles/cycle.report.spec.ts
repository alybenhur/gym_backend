import { Level } from '../../common/enums';
import { buildReport, ReportInput } from './cycle.report';

const base: ReportInput = {
  startDay: '2026-11-02',
  weeks: 8,
  lastDay: '2026-11-29', // 4 semanas
  level: Level.INTERMEDIATE,
  plannedPerWeek: 3,
  sessions: 11,
  strength: [],
  measurements: [],
};

const bench = (first: number, last: number) => ({
  exerciseId: 'b',
  name: 'Press de banca',
  points: [
    { week: '2026-11-02', e1rmKg: first },
    { week: '2026-11-23', e1rmKg: last },
  ],
});

describe('informe del ciclo', () => {
  it('calcula periodo y cumplimiento', () => {
    const r = buildReport(base);
    expect(r.endDay).toBe('2026-12-27');
    expect(r.daysElapsed).toBe(28);
    expect(r.weekNumber).toBe(4);
    expect(r.finished).toBe(false);
    expect(r.adherence).toEqual({ sessions: 11, planned: 12, pct: 92 });
  });

  it('no pasa de la fecha final', () => {
    const r = buildReport({ ...base, lastDay: '2027-02-01' });
    expect(r.lastDay).toBe('2026-12-27');
    expect(r.finished).toBe(true);
    expect(r.weekNumber).toBe(8);
  });

  it('es pronto antes de la semana 3', () => {
    const r = buildReport({ ...base, lastDay: '2026-11-15', sessions: 6 });
    expect(r.verdict).toBe('TOO_EARLY');
  });

  it('con poco cumplimiento no juzga la rutina', () => {
    const r = buildReport({ ...base, sessions: 6, strength: [bench(60, 66)] });
    expect(r.adherence.pct).toBe(50);
    expect(r.verdict).toBe('LOW_ADHERENCE');
  });

  it('sin pesos registrados pide datos', () => {
    expect(buildReport(base).verdict).toBe('NO_DATA');
  });

  it('compara el ritmo semanal con el esperado para el nivel', () => {
    // 3 semanas entre puntos: +6 % → 2 %/semana (esperado 0,75)
    const up = buildReport({ ...base, strength: [bench(60, 63.6)] });
    expect(up.strength.exercises[0]).toMatchObject({
      changePct: 6,
      weeklyPct: 2,
    });
    expect(up.verdict).toBe('ABOVE_EXPECTED');
    // +1,5 % en 3 semanas → 0,5 %/semana: progresa, algo lento
    expect(buildReport({ ...base, strength: [bench(60, 60.9)] }).verdict).toBe(
      'ON_TRACK',
    );
    // Sin cambio → estancado
    expect(buildReport({ ...base, strength: [bench(60, 60)] }).verdict).toBe(
      'STALLED',
    );
    // Para un principiante, el mismo 0,5 %/semana es lento (esperado 1,5)
    expect(
      buildReport({
        ...base,
        level: Level.BEGINNER,
        strength: [bench(60, 60.9)],
      }).verdict,
    ).toBe('STALLED');
  });

  it('cambios de medidas con margen de error y lectura', () => {
    const r = buildReport({
      ...base,
      measurements: [
        { day: '2026-10-30', weightKg: 70, waistCm: 80, armCm: 33 },
        { day: '2026-11-15', weightKg: 70.6 },
        { day: '2026-11-28', weightKg: 71.5, waistCm: 80.4, armCm: 33.6 },
      ],
    });
    expect(r.measurements.fromDay).toBe('2026-10-30');
    expect(r.measurements.changes).toEqual([
      { field: 'weightKg', from: 70, to: 71.5, change: 1.5, significant: true },
      { field: 'waistCm', from: 80, to: 80.4, change: 0.4, significant: false },
      { field: 'armCm', from: 33, to: 33.6, change: 0.6, significant: true },
    ]);
    expect(r.bodyReading).toContain('ganando músculo');
  });
});
