import {
  ExerciseCategory,
  ExerciseMode,
  Goal,
  Injury,
  Level,
} from '../../common/enums';
import { PrescriptionRules, Range } from './prescription.rules';

/** Datos del cliente que usa el motor (ya calculados: edad e IMC). */
export interface ProfileInput {
  age: number;
  bmi: number;
  level: Level;
  goal: Goal;
  injuries: Injury[];
  minutesPerSession: number;
}

export interface ExerciseInput {
  id: string;
  name: string;
  slug: string;
  mode: ExerciseMode;
  category: ExerciseCategory;
  contraindications: Injury[];
  /** Ajuste manual del cliente; reemplaza lo calculado y no se recorta. */
  override?: ExerciseOverride;
}

export interface ExerciseOverride {
  sets?: number;
  repsRange?: Range;
  durationSec?: number;
  restSec?: number;
}

export interface ExercisePrescription {
  exerciseId: string;
  name: string;
  mode: ExerciseMode;
  sets: number;
  /** Rango de repeticiones (ejercicios por repeticiones). */
  repsRange?: Range;
  /** Segundos por serie (ejercicios por tiempo y cardio). */
  durationSec?: number;
  restSec: number;
  tempo: [number, number, number];
  estimatedSec: number;
  warnings: string[];
  /** Fuera de la rutina por una lesión (política BLOCK). */
  blocked: boolean;
  /** El cliente ajustó algún valor a mano. */
  customized: boolean;
}

export interface RoutinePrescription {
  exercises: ExercisePrescription[];
  warmupMin: number;
  estimatedTotalMin: number;
  availableMin: number;
  fitsTime: boolean;
  /** Qué se recortó para caber en el tiempo, o qué hacer si no alcanza. */
  adjustments: string[];
}

const INJURY_LABELS: Record<Injury, string> = {
  [Injury.LOWER_BACK]: 'zona lumbar',
  [Injury.KNEE]: 'rodilla',
  [Injury.SHOULDER]: 'hombro',
  [Injury.WRIST]: 'muñeca',
  [Injury.ELBOW]: 'codo',
  [Injury.ANKLE]: 'tobillo',
  [Injury.HIP]: 'cadera',
  [Injury.NECK]: 'cuello',
};

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/**
 * Calcula series, repeticiones o tiempo, descanso y duración de una rutina.
 * Función pura: mismas entradas, mismo resultado (fácil de probar).
 */
export function prescribe(
  profile: ProfileInput,
  exercises: ExerciseInput[],
  rules: PrescriptionRules,
): RoutinePrescription {
  const goal = rules.goals[profile.goal];
  const level = rules.levels[profile.level];
  const senior = profile.age >= rules.senior.age;
  const minor = profile.age < rules.minor.age;
  const highBmi = profile.bmi >= rules.highBmi.bmi;
  const tempoSec = goal.tempo.reduce((a, b) => a + b, 0);

  const computed = exercises.map((ex): ExercisePrescription => {
    const warnings: string[] = [];
    const compound = ex.category === ExerciseCategory.COMPOUND;
    const cardio = ex.category === ExerciseCategory.CARDIO;

    const injuries = ex.contraindications.filter((i) =>
      profile.injuries.includes(i),
    );
    const blocked = injuries.length > 0 && rules.injuryPolicy === 'BLOCK';
    if (injuries.length) {
      const names = injuries.map((i) => INJURY_LABELS[i]).join(', ');
      warnings.push(
        blocked
          ? `No se incluye por tu lesión de ${names}`
          : `No recomendado con lesión de ${names}: consulta a tu entrenador`,
      );
    }
    if (highBmi && rules.highBmi.highImpactSlugs.includes(ex.slug)) {
      warnings.push(
        'Ejercicio de alto impacto: prefiere una opción de bajo impacto',
      );
    }

    // Cardio: una sola serie larga según el nivel.
    if (cardio) {
      return {
        exerciseId: ex.id,
        name: ex.name,
        mode: ex.mode,
        sets: 1,
        durationSec: level.cardioSec,
        restSec: 0,
        tempo: goal.tempo,
        estimatedSec: 0,
        warnings,
        blocked,
        customized: false,
      };
    }

    // Series: compuestos al tope del rango del objetivo, aislamiento al mínimo.
    let sets = compound ? goal.sets[1] : goal.sets[0];
    sets += level.setsDelta + (compound ? level.compoundSetsDelta : 0);
    if (senior) sets = Math.min(sets, rules.senior.maxSets);
    sets = Math.max(sets, rules.minSets);

    // Descanso: los compuestos descansan más que los de aislamiento.
    let restSec = compound ? goal.restSec[1] : goal.restSec[0];
    if (senior) restSec += rules.senior.extraRestSec;

    const base = {
      exerciseId: ex.id,
      name: ex.name,
      mode: ex.mode,
      sets,
      restSec,
      tempo: goal.tempo,
      estimatedSec: 0,
      warnings,
      blocked,
      customized: false,
    };
    if (ex.mode === ExerciseMode.TIME) {
      return { ...base, durationSec: level.holdSec };
    }

    let [lo, hi] = goal.reps;
    lo += level.repsShift;
    hi += level.repsShift;
    if (minor && lo < rules.minor.minReps) {
      // Sin rangos de fuerza máxima: se sube todo el rango conservando su ancho.
      const shift = rules.minor.minReps - lo;
      lo += shift;
      hi += shift;
    }
    if (highBmi) {
      const [mLo, mHi] = rules.highBmi.reps;
      lo = clamp(lo, mLo, mHi);
      hi = clamp(hi, mLo, mHi);
    }
    return { ...base, repsRange: [lo, Math.max(lo, hi)] };
  });

  // Ajustes manuales del cliente: solo valores que tengan sentido para el ejercicio.
  const items = computed.map((p, i): ExercisePrescription => {
    const o = exercises[i].override;
    if (!o) return p;
    const out = { ...p };
    if (o.sets !== undefined && !isCardio(p, exercises)) out.sets = o.sets;
    if (o.restSec !== undefined && !isCardio(p, exercises)) {
      out.restSec = o.restSec;
    }
    if (o.repsRange && p.repsRange) out.repsRange = o.repsRange;
    if (o.durationSec !== undefined && p.durationSec !== undefined) {
      out.durationSec = o.durationSec;
    }
    out.customized =
      out.sets !== p.sets ||
      out.restSec !== p.restSec ||
      out.durationSec !== p.durationSec ||
      out.repsRange?.[0] !== p.repsRange?.[0] ||
      out.repsRange?.[1] !== p.repsRange?.[1];
    return out;
  });

  const timeOf = (p: ExercisePrescription): number => {
    if (p.blocked) return 0;
    const setSec = p.durationSec ?? p.repsRange![1] * tempoSec;
    return p.sets * setSec + (p.sets - 1) * p.restSec + rules.transitionSec;
  };
  const totalSec = () =>
    rules.warmupMin * 60 + items.reduce((sum, p) => sum + timeOf(p), 0);

  // Ajuste al tiempo disponible: primero series de aislamiento, luego de
  // compuestos (del último ejercicio al primero) y al final el descanso.
  const budget = profile.minutesPerSession * 60;
  const adjustments: string[] = [];
  const active = items.filter(
    (p) => !p.blocked && !p.customized && !isCardio(p, exercises),
  );
  const byPriority = [
    ...active.filter((p) => !isCompound(p, exercises)).reverse(),
    ...active.filter((p) => isCompound(p, exercises)).reverse(),
  ];
  let cutSets = 0;
  let progress = true;
  while (totalSec() > budget && progress) {
    progress = false;
    for (const p of byPriority) {
      if (totalSec() <= budget) break;
      if (p.sets > rules.minSets) {
        p.sets--;
        cutSets++;
        progress = true;
      }
    }
  }
  if (cutSets) {
    adjustments.push(
      `Se quitaron ${cutSets} ${cutSets === 1 ? 'serie' : 'series'} para que la rutina quepa en ${profile.minutesPerSession} min`,
    );
  }
  let cutRest = false;
  progress = true;
  while (totalSec() > budget && progress) {
    progress = false;
    for (const p of byPriority) {
      if (totalSec() <= budget) break;
      if (p.restSec - rules.restStepSec >= rules.minRestSec) {
        p.restSec -= rules.restStepSec;
        cutRest = true;
        progress = true;
      }
    }
  }
  if (cutRest) adjustments.push('Se acortaron los descansos');

  for (const p of items) p.estimatedSec = timeOf(p);
  const total = totalSec();
  const fitsTime = total <= budget;
  const estimatedTotalMin = Math.ceil(total / 60);
  if (!fitsTime) {
    adjustments.push(
      `La rutina dura unos ${estimatedTotalMin} min y tienes ${profile.minutesPerSession}: quita algún ejercicio`,
    );
  }

  return {
    exercises: items,
    warmupMin: rules.warmupMin,
    estimatedTotalMin,
    availableMin: profile.minutesPerSession,
    fitsTime,
    adjustments,
  };
}

function find(p: ExercisePrescription, exercises: ExerciseInput[]) {
  return exercises.find((e) => e.id === p.exerciseId);
}
function isCompound(p: ExercisePrescription, exercises: ExerciseInput[]) {
  return find(p, exercises)?.category === ExerciseCategory.COMPOUND;
}
function isCardio(p: ExercisePrescription, exercises: ExerciseInput[]) {
  return find(p, exercises)?.category === ExerciseCategory.CARDIO;
}

/** Edad cumplida en `today`. */
export function ageOn(birthDate: Date, today: Date): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = today.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < birthDate.getUTCDate())) age--;
  return age;
}

export function bmiOf(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}
