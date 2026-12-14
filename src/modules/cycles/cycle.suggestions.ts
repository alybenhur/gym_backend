import {
  Difficulty,
  ExerciseCategory,
  ExerciseMode,
  Goal,
  Injury,
  Level,
  MuscleGroup,
} from '../../common/enums';
import {
  CycleReport,
  MIN_ADHERENCE_PCT,
  MIN_WEEKS_TO_JUDGE,
} from './cycle.report';

/**
 * Sugerencias de ajuste a partir del informe de un ciclo. Función pura.
 *
 * Se basan en lo que muestra la evidencia:
 * - Más series semanales producen más crecimiento, con rendimientos
 *   decrecientes: si un músculo no avanza y su volumen está por debajo del
 *   techo de referencia, se propone una serie más.
 * - Si el volumen ya es alto, otro ejercicio para el mismo músculo cambia el
 *   estímulo (variación) sin sumar más carga.
 * - Si todo se estanca con buena constancia, una semana de descarga ayuda a
 *   recuperar.
 * - Sin constancia no se juzga la rutina: primero hay que ajustarla al tiempo
 *   real del cliente.
 */

/** Series efectivas por músculo a la semana: rango de referencia por nivel. */
export const VOLUME_CEILING: Record<Level, number> = {
  [Level.BEGINNER]: 12,
  [Level.INTERMEDIATE]: 20,
  [Level.ADVANCED]: 20,
};
/** Espalda y hombros reúnen varios músculos y toleran más series. */
const WIDE_GROUPS = [MuscleGroup.BACK, MuscleGroup.SHOULDERS];
/** Más de estas series en un ejercicio se vuelve poco práctico. */
export const MAX_SETS_PER_EXERCISE = 5;
/** Sugerencias por ejercicio como máximo, para no abrumar. */
const MAX_EXERCISE_SUGGESTIONS = 3;
/** Semanas mínimas entre la primera y la última medida de un ejercicio. */
const MIN_SPAN_WEEKS = 2;
/** Constancia a partir de la cual se sugiere una descarga. */
const DELOAD_ADHERENCE_PCT = 85;

const ALLOWED: Record<Level, Difficulty[]> = {
  [Level.BEGINNER]: [Difficulty.BEGINNER],
  [Level.INTERMEDIATE]: [Difficulty.BEGINNER, Difficulty.INTERMEDIATE],
  [Level.ADVANCED]: [
    Difficulty.BEGINNER,
    Difficulty.INTERMEDIATE,
    Difficulty.ADVANCED,
  ],
};

export const GROUP_LABEL: Record<MuscleGroup, string> = {
  [MuscleGroup.CHEST]: 'pecho',
  [MuscleGroup.BACK]: 'espalda',
  [MuscleGroup.SHOULDERS]: 'hombros',
  [MuscleGroup.BICEPS]: 'bíceps',
  [MuscleGroup.TRICEPS]: 'tríceps',
  [MuscleGroup.FOREARMS]: 'antebrazos',
  [MuscleGroup.QUADRICEPS]: 'cuádriceps',
  [MuscleGroup.HAMSTRINGS]: 'femorales',
  [MuscleGroup.GLUTES]: 'glúteos',
  [MuscleGroup.CALVES]: 'pantorrillas',
  [MuscleGroup.CORE]: 'abdomen',
  [MuscleGroup.CARDIO]: 'cardio',
};

export interface CatalogItem {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  mode: ExerciseMode;
  category: ExerciseCategory;
  difficulty: Difficulty;
  contraindications: Injury[];
  primaryGroups: MuscleGroup[];
  secondaryGroups: MuscleGroup[];
  hasAnimation: boolean;
}

export interface SuggestionRoutine {
  id: string;
  name: string;
  daysOfWeek: number[];
  estimatedTotalMin: number;
  items: { exerciseId: string; sets: number; blocked: boolean }[];
}

export interface SuggestionInput {
  report: CycleReport;
  level: Level;
  goal?: Goal;
  injuries: Injury[];
  daysPerWeek?: number;
  minutesPerSession?: number;
  routines: SuggestionRoutine[];
  catalog: Map<string, CatalogItem>;
  /** Sugerencias ya aplicadas en este ciclo */
  applied: string[];
}

export type SuggestionKind =
  | 'ADD_SET'
  | 'SWAP'
  | 'REP_RANGE'
  | 'DELOAD'
  | 'KEEP'
  | 'ADHERENCE'
  | 'NUTRITION'
  | 'LOG_WEIGHTS';

export type SuggestionAction =
  | {
      type: 'ADD_SET';
      routineId: string;
      routineName: string;
      exerciseId: string;
      fromSets: number;
      toSets: number;
    }
  | {
      type: 'SWAP';
      routineId: string;
      routineName: string;
      exerciseId: string;
      replacementId: string;
      replacementName: string;
    }
  | { type: 'OPEN_TEMPLATES' };

export interface Suggestion {
  id: string;
  kind: SuggestionKind;
  title: string;
  message: string;
  action?: SuggestionAction;
}

export function buildSuggestions(x: SuggestionInput): Suggestion[] {
  const r = x.report;
  const out: Suggestion[] = [];
  const weeks = r.daysElapsed / 7;
  if (weeks < MIN_WEEKS_TO_JUDGE) return [];
  const adherence = r.adherence.pct;

  if (adherence !== null && adherence < MIN_ADHERENCE_PCT) {
    out.push(adherenceSuggestion(x));
  } else {
    const exercises = exerciseSuggestions(x);
    out.push(...exercises);
    if (r.verdict === 'STALLED' && (adherence ?? 0) >= DELOAD_ADHERENCE_PCT) {
      out.push({
        id: 'deload',
        kind: 'DELOAD',
        title: 'Haz una semana de descarga',
        message:
          'Entrenaste con constancia y la fuerza no sube: puede ser cansancio ' +
          'acumulado. Durante una semana haz la mitad de las series con el ' +
          'mismo peso y luego retoma la rutina.',
      });
    }
    if (r.verdict === 'ABOVE_EXPECTED') {
      // Primero el panorama general y luego los ajustes puntuales.
      out.unshift({
        id: 'keep',
        kind: 'KEEP',
        title: exercises.length
          ? 'La rutina funciona en general'
          : 'No cambies lo que funciona',
        message: exercises.length
          ? 'Tu fuerza sube al ritmo esperado o más rápido. Mantén la rutina ' +
            'y ajusta solo los ejercicios que no avanzan.'
          : 'Tu fuerza sube al ritmo esperado o más rápido. Mantén la rutina ' +
            'y sigue subiendo un poco el peso o las repeticiones cada semana.',
      });
    }
  }

  const nutrition = nutritionSuggestion(x, weeks);
  if (nutrition) out.push(nutrition);
  const log = logWeightsSuggestion(x);
  if (log) out.push(log);
  return out;
}

function adherenceSuggestion(x: SuggestionInput): Suggestion {
  const planned = x.routines.reduce((s, r) => s + r.daysOfWeek.length, 0);
  const long = x.minutesPerSession
    ? x.routines.filter((r) => r.estimatedTotalMin > x.minutesPerSession! + 10)
    : [];
  const parts = [`Cumpliste el ${x.report.adherence.pct} % de las sesiones.`];
  if (x.daysPerWeek && planned > x.daysPerWeek) {
    parts.push(
      `Tus rutinas suman ${planned} días por semana y en tu perfil dijiste ` +
        `${x.daysPerWeek}: elige una rutina con menos días.`,
    );
  } else if (long.length) {
    parts.push(
      `${long.map((r) => r.name).join(', ')} dura más que tus ` +
        `${x.minutesPerSession} minutos: quita un ejercicio o usa una ` +
        'rutina más corta.',
    );
  } else {
    parts.push(
      'Una rutina que puedas cumplir funciona mejor que una ideal que no ' +
        'alcanzas a hacer. Ajusta los días a tu semana real.',
    );
  }
  return {
    id: 'adherence',
    kind: 'ADHERENCE',
    title: 'Ajusta la rutina a tu tiempo',
    message: parts.join(' '),
    action: { type: 'OPEN_TEMPLATES' },
  };
}

/** Ejercicios que no avanzan: más series, otro ejercicio u otro rango. */
function exerciseSuggestions(x: SuggestionInput): Suggestion[] {
  const expected = x.report.strength.expectedWeeklyPct;
  const stalled = x.report.strength.exercises
    .filter((e) => e.weeksSpan >= MIN_SPAN_WEEKS && e.weeklyPct < expected / 2)
    .sort((a, b) => a.weeklyPct - b.weeklyPct);
  const volume = weeklyVolume(x.routines, x.catalog);
  const out: Suggestion[] = [];

  for (const e of stalled) {
    if (out.length >= MAX_EXERCISE_SUGGESTIONS) break;
    const routine = x.routines.find((r) =>
      r.items.some((i) => i.exerciseId === e.exerciseId && !i.blocked),
    );
    const info = x.catalog.get(e.exerciseId);
    if (!routine || !info) continue;
    // Si ya se aplicó algo a este ejercicio en el ciclo, no se insiste.
    const key = `${routine.id}.${e.exerciseId}`;
    if (x.applied.some((a) => a.endsWith(key) || a.includes(`.${key}.`))) {
      continue;
    }
    const item = routine.items.find((i) => i.exerciseId === e.exerciseId)!;
    const group = info.muscleGroup;
    const label = GROUP_LABEL[group];
    const ceiling =
      VOLUME_CEILING[x.level] * (WIDE_GROUPS.includes(group) ? 1.5 : 1);
    const sets = volume.get(group) ?? 0;
    const change = `${signed(e.changePct)} % en el ciclo`;

    if (sets < ceiling && item.sets < MAX_SETS_PER_EXERCISE) {
      out.push({
        id: `add-set.${key}`,
        kind: 'ADD_SET',
        title: `Una serie más en ${e.name}`,
        message:
          `${e.name} casi no avanza (${change}). Tu ${label} recibe unas ` +
          `${fmt(sets)} series a la semana y se recomiendan hasta ` +
          `${fmt(ceiling)}: más volumen suele traer más progreso.`,
        action: {
          type: 'ADD_SET',
          routineId: routine.id,
          routineName: routine.name,
          exerciseId: e.exerciseId,
          fromSets: item.sets,
          toSets: item.sets + 1,
        },
      });
      continue;
    }
    const taken = new Set(routine.items.map((i) => i.exerciseId));
    const replacement = pickReplacement(info, x, taken);
    if (replacement) {
      out.push({
        id: `swap.${key}.${replacement.id}`,
        kind: 'SWAP',
        title: `Cambia ${e.name} por ${replacement.name}`,
        message:
          `${e.name} no avanza (${change}) y tu ${label} ya tiene un buen ` +
          'volumen. Otro ejercicio para el mismo músculo cambia el estímulo ' +
          'sin sumar más series.',
        action: {
          type: 'SWAP',
          routineId: routine.id,
          routineName: routine.name,
          exerciseId: e.exerciseId,
          replacementId: replacement.id,
          replacementName: replacement.name,
        },
      });
      continue;
    }
    out.push({
      id: `rep-range.${key}`,
      kind: 'REP_RANGE',
      title: `Otro rango de repeticiones en ${e.name}`,
      message:
        `${e.name} no avanza (${change}). Prueba unas semanas con más peso ` +
        'y menos repeticiones (6 a 8), o al revés: el músculo crece en un ' +
        'rango amplio si las series se acercan al fallo.',
    });
  }
  return out;
}

function pickReplacement(
  original: CatalogItem,
  x: SuggestionInput,
  taken: Set<string>,
): CatalogItem | undefined {
  const options = [...x.catalog.values()].filter(
    (c) =>
      c.id !== original.id &&
      !taken.has(c.id) &&
      c.muscleGroup === original.muscleGroup &&
      c.mode === original.mode &&
      !c.contraindications.some((i) => x.injuries.includes(i)),
  );
  const score = (c: CatalogItem) =>
    (c.category === original.category ? 4 : 0) +
    (ALLOWED[x.level].includes(c.difficulty) ? 2 : 0) +
    (c.hasAnimation ? 1 : 0);
  return options.sort(
    (a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'es'),
  )[0];
}

/** Series efectivas por grupo a la semana (1 principal, 0,5 secundario). */
export function weeklyVolume(
  routines: SuggestionRoutine[],
  catalog: Map<string, CatalogItem>,
): Map<MuscleGroup, number> {
  const totals = new Map<MuscleGroup, number>();
  const add = (g: MuscleGroup, n: number) =>
    totals.set(g, (totals.get(g) ?? 0) + n);
  for (const r of routines) {
    const freq = Math.max(1, r.daysOfWeek.length);
    for (const i of r.items) {
      const e = catalog.get(i.exerciseId);
      if (!e || i.blocked) continue;
      for (const g of e.primaryGroups) add(g, i.sets * freq);
      if (e.category === ExerciseCategory.ISOLATION) continue;
      for (const g of e.secondaryGroups) add(g, 0.5 * i.sets * freq);
    }
  }
  return totals;
}

function nutritionSuggestion(
  x: SuggestionInput,
  weeks: number,
): Suggestion | undefined {
  const changes = x.report.measurements.changes;
  const weight = changes.find((c) => c.field === 'weightKg');
  const waist = changes.find((c) => c.field === 'waistCm');
  const gaining = x.goal === Goal.HYPERTROPHY || x.goal === Goal.STRENGTH;
  if (gaining && waist?.significant && waist.change > 0) {
    return {
      id: 'nutrition.waist',
      kind: 'NUTRITION',
      title: 'Cuida que la cintura no suba',
      message:
        `Tu cintura subió ${fmt(waist.change)} cm. Para ganar músculo basta ` +
        'un pequeño excedente de calorías y suficiente proteína; si la ' +
        'cintura sigue subiendo, come un poco menos. Un nutricionista puede ' +
        'ajustarlo a ti.',
    };
  }
  if (
    x.goal === Goal.FAT_LOSS &&
    weeks >= 4 &&
    weight &&
    !(weight.significant && weight.change < 0) &&
    !(waist?.significant && waist.change < 0)
  ) {
    return {
      id: 'nutrition.fat-loss',
      kind: 'NUTRITION',
      title: 'El peso no baja',
      message:
        'El entrenamiento ayuda, pero bajar grasa depende sobre todo de comer ' +
        'un poco menos de lo que gastas. Mantén la rutina de fuerza para no ' +
        'perder músculo y revisa tu alimentación, idealmente con un ' +
        'nutricionista.',
    };
  }
  return undefined;
}

/** Ejercicios de la rutina sin pesos suficientes para medir la fuerza. */
function logWeightsSuggestion(x: SuggestionInput): Suggestion | undefined {
  if (x.report.adherence.sessions === 0) return undefined;
  const measured = new Set(
    x.report.strength.exercises.map((e) => e.exerciseId),
  );
  const names = [
    ...new Set(
      x.routines.flatMap((r) =>
        r.items
          .filter((i) => !i.blocked && !measured.has(i.exerciseId))
          .map((i) => x.catalog.get(i.exerciseId))
          .filter(
            (e): e is CatalogItem =>
              !!e &&
              e.mode === ExerciseMode.REPS &&
              e.muscleGroup !== MuscleGroup.CARDIO,
          )
          .map((e) => e.name),
      ),
    ),
  ];
  if (!names.length) return undefined;
  const shown = names.slice(0, 3).join(', ');
  const more = names.length > 3 ? ` y ${names.length - 3} más` : '';
  return {
    id: 'log-weights',
    kind: 'LOG_WEIGHTS',
    title: 'Anota los pesos',
    message:
      `No hay pesos de al menos dos semanas en ${shown}${more}. Escribe el ` +
      'peso de cada serie en el modo entrenamiento para saber si avanzas.',
  };
}

const fmt = (n: number) =>
  (Math.round(n * 10) / 10).toString().replace('.', ',');
const signed = (n: number) => `${n > 0 ? '+' : ''}${fmt(n)}`;
