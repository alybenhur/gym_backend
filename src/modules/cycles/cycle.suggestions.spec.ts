import {
  Difficulty,
  ExerciseCategory,
  ExerciseMode,
  Goal,
  Injury,
  Level,
  MuscleGroup,
} from '../../common/enums';
import { CycleReport } from './cycle.report';
import {
  buildSuggestions,
  CatalogItem,
  SuggestionInput,
} from './cycle.suggestions';

const ex = (
  id: string,
  group: MuscleGroup,
  extra: Partial<CatalogItem> = {},
): CatalogItem => ({
  id,
  name: id,
  muscleGroup: group,
  mode: ExerciseMode.REPS,
  category: ExerciseCategory.COMPOUND,
  difficulty: Difficulty.BEGINNER,
  contraindications: [],
  primaryGroups: [group],
  secondaryGroups: [],
  hasAnimation: true,
  ...extra,
});

const catalog = new Map(
  [
    ex('Press banca', MuscleGroup.CHEST),
    ex('Flexiones', MuscleGroup.CHEST),
    ex('Press inclinado', MuscleGroup.CHEST, {
      contraindications: [Injury.SHOULDER],
    }),
    ex('Aperturas', MuscleGroup.CHEST, {
      category: ExerciseCategory.ISOLATION,
    }),
    ex('Sentadilla', MuscleGroup.QUADRICEPS),
    ex('Plancha', MuscleGroup.CORE, { mode: ExerciseMode.TIME }),
  ].map((e) => [e.id, e]),
);

const strength = (exerciseId: string, weeklyPct: number, weeksSpan = 4) => ({
  exerciseId,
  name: exerciseId,
  firstKg: 50,
  lastKg: 50 * (1 + (weeklyPct * weeksSpan) / 100),
  changePct: weeklyPct * weeksSpan,
  weeklyPct,
  weeksSpan,
});

function report(p: Partial<CycleReport> = {}): CycleReport {
  return {
    endDay: '2026-12-27',
    lastDay: '2026-12-13',
    daysElapsed: 35,
    weekNumber: 5,
    finished: false,
    adherence: { sessions: 10, planned: 10, pct: 100 },
    strength: {
      exercises: [strength('Press banca', 0.1), strength('Sentadilla', 1.2)],
      avgWeeklyPct: 0.65,
      expectedWeeklyPct: 0.75,
    },
    measurements: { changes: [] },
    verdict: 'ON_TRACK',
    message: '',
    ...p,
  };
}

function input(p: Partial<SuggestionInput> = {}): SuggestionInput {
  return {
    report: report(),
    level: Level.INTERMEDIATE,
    goal: Goal.HYPERTROPHY,
    injuries: [],
    daysPerWeek: 3,
    minutesPerSession: 60,
    routines: [
      {
        id: 'r1',
        name: 'Torso',
        daysOfWeek: [1, 4],
        estimatedTotalMin: 55,
        items: [
          { exerciseId: 'Press banca', sets: 3, blocked: false },
          { exerciseId: 'Sentadilla', sets: 4, blocked: false },
        ],
      },
    ],
    catalog,
    applied: [],
    ...p,
  };
}

describe('sugerencias del ciclo', () => {
  it('antes de la semana 3 no sugiere nada', () => {
    expect(
      buildSuggestions(input({ report: report({ daysElapsed: 14 }) })),
    ).toEqual([]);
  });

  it('con poco volumen propone una serie más al ejercicio estancado', () => {
    const s = buildSuggestions(input());
    expect(s.map((x) => x.id)).toEqual(['add-set.r1.Press banca']);
    expect(s[0].action).toMatchObject({
      type: 'ADD_SET',
      routineId: 'r1',
      fromSets: 3,
      toSets: 4,
    });
    // 3 series × 2 días = 6 de 20 recomendadas para intermedio.
    expect(s[0].message).toContain('unas 6 series');
    expect(s[0].message).toContain('hasta 20');
  });

  it('con mucho volumen cambia el ejercicio por otro del mismo músculo', () => {
    const r = input().routines[0];
    const s = buildSuggestions(
      input({
        routines: [{ ...r, items: [{ ...r.items[0], sets: 5 }, r.items[1]] }],
        injuries: [Injury.SHOULDER],
      }),
    );
    // Prefiere la misma categoría y evita lo que choca con las lesiones.
    expect(s[0].id).toBe('swap.r1.Press banca.Flexiones');
    expect(s[0].action).toMatchObject({
      type: 'SWAP',
      replacementId: 'Flexiones',
    });
  });

  it('sin reemplazo posible sugiere otro rango de repeticiones', () => {
    const only = new Map([...catalog].filter(([k]) => k !== 'Flexiones'));
    only.delete('Press inclinado');
    only.delete('Aperturas');
    const r = input().routines[0];
    const s = buildSuggestions(
      input({
        catalog: only,
        routines: [{ ...r, items: [{ ...r.items[0], sets: 5 }, r.items[1]] }],
      }),
    );
    expect(s[0]).toMatchObject({ id: 'rep-range.r1.Press banca' });
    expect(s[0].action).toBeUndefined();
  });

  it('no repite un ejercicio al que ya se le aplicó un cambio', () => {
    expect(
      buildSuggestions(input({ applied: ['add-set.r1.Press banca'] })),
    ).toEqual([]);
  });

  it('con poca constancia propone ajustar la rutina al tiempo real', () => {
    const s = buildSuggestions(
      input({
        daysPerWeek: 1,
        report: report({
          adherence: { sessions: 4, planned: 10, pct: 40 },
          verdict: 'LOW_ADHERENCE',
        }),
      }),
    );
    expect(s.map((x) => x.kind)).toEqual(['ADHERENCE']);
    expect(s[0].message).toContain('suman 2 días por semana');
    expect(s[0].action).toEqual({ type: 'OPEN_TEMPLATES' });
  });

  it('estancado con buena constancia: descarga; si avanza: mantener', () => {
    const stalled = buildSuggestions(
      input({ report: report({ verdict: 'STALLED' }) }),
    );
    expect(stalled.map((x) => x.kind)).toContain('DELOAD');
    const good = buildSuggestions(
      input({
        report: report({
          verdict: 'ABOVE_EXPECTED',
          strength: {
            exercises: [strength('Press banca', 1), strength('Sentadilla', 1)],
            avgWeeklyPct: 1,
            expectedWeeklyPct: 0.75,
          },
        }),
      }),
    );
    expect(good.map((x) => x.kind)).toEqual(['KEEP']);
  });

  it('alimentación según el objetivo y las medidas', () => {
    const waistUp = buildSuggestions(
      input({
        report: report({
          measurements: {
            changes: [
              {
                field: 'waistCm',
                from: 80,
                to: 82,
                change: 2,
                significant: true,
              },
            ],
          },
        }),
      }),
    );
    expect(waistUp.map((x) => x.id)).toContain('nutrition.waist');
    const noLoss = buildSuggestions(
      input({
        goal: Goal.FAT_LOSS,
        report: report({
          measurements: {
            changes: [
              {
                field: 'weightKg',
                from: 80,
                to: 80.4,
                change: 0.4,
                significant: false,
              },
            ],
          },
        }),
      }),
    );
    expect(noLoss.map((x) => x.id)).toContain('nutrition.fat-loss');
  });

  it('pide anotar pesos de los ejercicios sin datos (no los de tiempo)', () => {
    const r = input().routines[0];
    const s = buildSuggestions(
      input({
        routines: [
          {
            ...r,
            items: [
              ...r.items,
              { exerciseId: 'Flexiones', sets: 3, blocked: false },
              { exerciseId: 'Plancha', sets: 3, blocked: false },
            ],
          },
        ],
      }),
    );
    const log = s.find((x) => x.kind === 'LOG_WEIGHTS');
    expect(log?.message).toContain('en Flexiones.');
    expect(log?.message).not.toContain('Plancha');
  });
});
