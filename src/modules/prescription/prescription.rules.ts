import { Goal, Level } from '../../common/enums';

/** [mínimo, máximo] */
export type Range = [number, number];

/** Parámetros base de cada objetivo (guías ACSM y NSCA). */
export interface GoalRule {
  sets: Range;
  reps: Range;
  restSec: Range;
  /** Segundos de bajada, pausa y subida de cada repetición. */
  tempo: [number, number, number];
}

export interface LevelRule {
  /** Series que se suman (o restan) a todos los ejercicios. */
  setsDelta: number;
  /** Series extra solo en ejercicios compuestos. */
  compoundSetsDelta: number;
  /** Desplaza el rango de repeticiones (positivo = más repeticiones, menos carga). */
  repsShift: number;
  /** Duración de cada serie en ejercicios por tiempo (plancha). */
  holdSec: number;
  /** Duración del cardio (bicicleta, caminadora…), en una sola serie. */
  cardioSec: number;
}

/**
 * Reglas del motor de prescripción. Se guardan en `prescription_rules` y el
 * administrador las puede ajustar sin desplegar código.
 */
export interface PrescriptionRules {
  goals: Record<Goal, GoalRule>;
  levels: Record<Level, LevelRule>;
  /** Mayores de esta edad: tope de series y más descanso. */
  senior: { age: number; maxSets: number; extraRestSec: number };
  /** Menores de esta edad: sin rangos de fuerza máxima (mínimo de repeticiones). */
  minor: { age: number; minReps: number };
  /** IMC desde el cual se usan repeticiones moderadas y se advierte el impacto. */
  highBmi: { bmi: number; reps: Range; highImpactSlugs: string[] };
  /** WARN: advierte; BLOCK: deja el ejercicio fuera de la rutina. */
  injuryPolicy: 'WARN' | 'BLOCK';
  transitionSec: number;
  warmupMin: number;
  /** Lo mínimo a lo que se puede recortar para caber en el tiempo disponible. */
  minSets: number;
  minRestSec: number;
  restStepSec: number;
}

export const DEFAULT_RULES: PrescriptionRules = {
  goals: {
    [Goal.STRENGTH]: {
      sets: [4, 5],
      reps: [3, 6],
      restSec: [150, 180],
      tempo: [2, 0, 1],
    },
    [Goal.HYPERTROPHY]: {
      sets: [3, 4],
      reps: [8, 12],
      restSec: [60, 90],
      tempo: [3, 0, 1],
    },
    [Goal.ENDURANCE]: {
      sets: [2, 3],
      reps: [15, 20],
      restSec: [30, 45],
      tempo: [2, 0, 2],
    },
    [Goal.FAT_LOSS]: {
      sets: [3, 3],
      reps: [12, 15],
      restSec: [30, 60],
      tempo: [2, 0, 1],
    },
    [Goal.GENERAL_FITNESS]: {
      sets: [3, 3],
      reps: [10, 12],
      restSec: [60, 60],
      tempo: [2, 0, 2],
    },
  },
  levels: {
    [Level.BEGINNER]: {
      setsDelta: -1,
      compoundSetsDelta: 0,
      repsShift: 2,
      holdSec: 20,
      cardioSec: 600,
    },
    [Level.INTERMEDIATE]: {
      setsDelta: 0,
      compoundSetsDelta: 0,
      repsShift: 0,
      holdSec: 40,
      cardioSec: 900,
    },
    [Level.ADVANCED]: {
      setsDelta: 0,
      compoundSetsDelta: 1,
      repsShift: 0,
      holdSec: 60,
      cardioSec: 1200,
    },
  },
  senior: { age: 60, maxSets: 3, extraRestSec: 30 },
  minor: { age: 18, minReps: 8 },
  highBmi: {
    bmi: 30,
    reps: [10, 15],
    highImpactSlugs: ['saltos-de-tijera', 'trote-en-caminadora'],
  },
  injuryPolicy: 'WARN',
  transitionSec: 60,
  warmupMin: 5,
  minSets: 2,
  minRestSec: 30,
  restStepSec: 15,
};

// ---------------------------------------------------------------- validación

const isInt = (v: unknown, min = 0, max = 10_000): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function checkRange(
  errors: string[],
  path: string,
  v: unknown,
  min: number,
  max: number,
): void {
  if (
    !Array.isArray(v) ||
    v.length !== 2 ||
    !isInt(v[0], min, max) ||
    !isInt(v[1], min, max)
  ) {
    errors.push(`${path}: debe ser [mínimo, máximo] entre ${min} y ${max}`);
  } else if (v[0] > v[1]) {
    errors.push(`${path}: el mínimo no puede ser mayor que el máximo`);
  }
}

function checkInt(
  errors: string[],
  path: string,
  v: unknown,
  min: number,
  max: number,
): void {
  if (!isInt(v, min, max))
    errors.push(`${path}: debe ser un entero entre ${min} y ${max}`);
}

/** Revisa reglas enviadas por el administrador. Devuelve la lista de errores. */
export function validateRules(input: unknown): string[] {
  const errors: string[] = [];
  const r = input as Partial<PrescriptionRules> | null;
  if (!r || typeof r !== 'object') return ['Las reglas deben ser un objeto'];

  for (const goal of Object.values(Goal)) {
    const g = r.goals?.[goal];
    const base = `goals.${goal}`;
    if (!g) {
      errors.push(`${base}: falta`);
      continue;
    }
    checkRange(errors, `${base}.sets`, g.sets, 1, 10);
    checkRange(errors, `${base}.reps`, g.reps, 1, 50);
    checkRange(errors, `${base}.restSec`, g.restSec, 0, 600);
    if (
      !Array.isArray(g.tempo) ||
      g.tempo.length !== 3 ||
      !g.tempo.every((t) => isInt(t, 0, 10))
    ) {
      errors.push(`${base}.tempo: deben ser 3 enteros de 0 a 10 s`);
    } else if (g.tempo.reduce((a, b) => a + b, 0) === 0) {
      errors.push(`${base}.tempo: la repetición no puede durar 0 s`);
    }
  }
  for (const level of Object.values(Level)) {
    const l = r.levels?.[level];
    const base = `levels.${level}`;
    if (!l) {
      errors.push(`${base}: falta`);
      continue;
    }
    checkInt(errors, `${base}.setsDelta`, l.setsDelta, -3, 3);
    checkInt(errors, `${base}.compoundSetsDelta`, l.compoundSetsDelta, -3, 3);
    checkInt(errors, `${base}.repsShift`, l.repsShift, -10, 10);
    checkInt(errors, `${base}.holdSec`, l.holdSec, 5, 600);
    checkInt(errors, `${base}.cardioSec`, l.cardioSec, 60, 7200);
  }
  checkInt(errors, 'senior.age', r.senior?.age, 30, 100);
  checkInt(errors, 'senior.maxSets', r.senior?.maxSets, 1, 10);
  checkInt(errors, 'senior.extraRestSec', r.senior?.extraRestSec, 0, 300);
  checkInt(errors, 'minor.age', r.minor?.age, 10, 25);
  checkInt(errors, 'minor.minReps', r.minor?.minReps, 1, 30);
  if (
    typeof r.highBmi?.bmi !== 'number' ||
    r.highBmi.bmi < 20 ||
    r.highBmi.bmi > 60
  ) {
    errors.push('highBmi.bmi: debe ser un número entre 20 y 60');
  }
  checkRange(errors, 'highBmi.reps', r.highBmi?.reps, 1, 50);
  if (
    !Array.isArray(r.highBmi?.highImpactSlugs) ||
    !r.highBmi.highImpactSlugs.every((s) => typeof s === 'string')
  ) {
    errors.push('highBmi.highImpactSlugs: debe ser una lista de slugs');
  }
  if (r.injuryPolicy !== 'WARN' && r.injuryPolicy !== 'BLOCK') {
    errors.push('injuryPolicy: debe ser WARN o BLOCK');
  }
  checkInt(errors, 'transitionSec', r.transitionSec, 0, 600);
  checkInt(errors, 'warmupMin', r.warmupMin, 0, 30);
  checkInt(errors, 'minSets', r.minSets, 1, 10);
  checkInt(errors, 'minRestSec', r.minRestSec, 0, 300);
  checkInt(errors, 'restStepSec', r.restStepSec, 5, 120);
  return errors;
}
