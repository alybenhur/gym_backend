import { Level } from '../../common/enums';

/**
 * Informe de un ciclo. Función pura: recibe los datos ya leídos y calcula
 * cumplimiento, cambio de fuerza, cambio de medidas y un veredicto.
 *
 * Ritmo de mejora de fuerza esperado por semana (aproximado): quien empieza
 * progresa rápido y la mejora se va frenando con los años de entrenamiento.
 */
export const EXPECTED_WEEKLY_PCT: Record<Level, number> = {
  [Level.BEGINNER]: 1.5,
  [Level.INTERMEDIATE]: 0.75,
  [Level.ADVANCED]: 0.35,
};

/** Por debajo de este cumplimiento los resultados no son concluyentes. */
export const MIN_ADHERENCE_PCT = 70;
/** Antes de estas semanas es pronto para juzgar una rutina. */
export const MIN_WEEKS_TO_JUDGE = 3;

/** Cambio mínimo que se considera real (margen de error de la medición). */
export const MEASURE_NOISE: Record<string, number> = {
  weightKg: 1,
  chestCm: 1,
  waistCm: 1,
  hipCm: 1,
  armCm: 0.5,
  thighCm: 1,
  calfCm: 0.5,
};

export type Verdict =
  | 'TOO_EARLY'
  | 'NO_DATA'
  | 'LOW_ADHERENCE'
  | 'ABOVE_EXPECTED'
  | 'ON_TRACK'
  | 'STALLED';

export interface ReportInput {
  startDay: string;
  weeks: number;
  /** Último día que cuenta: hoy, el día de cierre o el final planeado */
  lastDay: string;
  level: Level;
  /** Sesiones planeadas por semana */
  plannedPerWeek: number;
  /** Sesiones hechas de las rutinas del ciclo dentro del periodo */
  sessions: number;
  strength: {
    exerciseId: string;
    name: string;
    thumbnailUrl?: string;
    points: { week: string; e1rmKg: number }[];
  }[];
  /** Medidas ordenadas por día, ya filtradas al periodo (con la inicial) */
  measurements: ({ day: string } & Partial<Record<string, number | string>>)[];
}

export interface MeasureChangeOut {
  field: string;
  from: number;
  to: number;
  change: number;
  /** El cambio supera el margen de error */
  significant: boolean;
}

export interface CycleReport {
  endDay: string;
  lastDay: string;
  daysElapsed: number;
  weekNumber: number;
  finished: boolean;
  adherence: { sessions: number; planned: number; pct: number | null };
  strength: {
    exercises: {
      exerciseId: string;
      name: string;
      thumbnailUrl?: string;
      firstKg: number;
      lastKg: number;
      changePct: number;
      weeklyPct: number;
      /** Semanas entre la primera y la última medida */
      weeksSpan: number;
    }[];
    avgWeeklyPct: number | null;
    expectedWeeklyPct: number;
  };
  measurements: {
    fromDay?: string;
    toDay?: string;
    changes: MeasureChangeOut[];
  };
  verdict: Verdict;
  message: string;
  /** Lectura de peso y cintura, si hay datos */
  bodyReading?: string;
}

const DAY_MS = 86_400_000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDaysKey = (day: string, n: number) =>
  new Date(toTime(day) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) =>
  Math.round((toTime(b) - toTime(a)) / DAY_MS);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildReport(input: ReportInput): CycleReport {
  const endDay = addDaysKey(input.startDay, input.weeks * 7 - 1);
  const lastDay = input.lastDay < endDay ? input.lastDay : endDay;
  const daysElapsed = Math.max(0, daysBetween(input.startDay, lastDay) + 1);
  const weeksElapsed = daysElapsed / 7;
  const weekNumber = Math.min(
    input.weeks,
    Math.max(1, Math.ceil(daysElapsed / 7)),
  );

  const planned = Math.round(input.plannedPerWeek * weeksElapsed);
  const adherencePct =
    planned > 0 ? Math.round((input.sessions / planned) * 100) : null;

  const exercises = input.strength
    .filter((e) => e.points.length >= 2)
    .map((e) => {
      const first = e.points[0];
      const last = e.points[e.points.length - 1];
      const span = Math.max(1, daysBetween(first.week, last.week) / 7);
      const changePct = ((last.e1rmKg - first.e1rmKg) / first.e1rmKg) * 100;
      return {
        exerciseId: e.exerciseId,
        name: e.name,
        thumbnailUrl: e.thumbnailUrl,
        firstKg: first.e1rmKg,
        lastKg: last.e1rmKg,
        changePct: round1(changePct),
        weeklyPct: Math.round((changePct / span) * 100) / 100,
        weeksSpan: round1(daysBetween(first.week, last.week) / 7),
      };
    });
  const avgWeeklyPct = exercises.length
    ? Math.round(
        (exercises.reduce((s, e) => s + e.weeklyPct, 0) / exercises.length) *
          100,
      ) / 100
    : null;
  const expected = EXPECTED_WEEKLY_PCT[input.level];

  // Medidas: la primera y la última del periodo.
  const ms = input.measurements;
  const changes: MeasureChangeOut[] = [];
  let fromDay: string | undefined;
  let toDay: string | undefined;
  if (ms.length >= 2) {
    fromDay = ms[0].day;
    toDay = ms[ms.length - 1].day;
    for (const field of Object.keys(MEASURE_NOISE)) {
      const a = ms.find((m) => typeof m[field] === 'number')?.[field];
      const b = [...ms].reverse().find((m) => typeof m[field] === 'number')?.[
        field
      ];
      if (typeof a !== 'number' || typeof b !== 'number') continue;
      const change = round1(b - a);
      changes.push({
        field,
        from: a,
        to: b,
        change,
        significant: Math.abs(change) >= MEASURE_NOISE[field],
      });
    }
  }

  const { verdict, message } = judge({
    weeksElapsed,
    adherencePct,
    avgWeeklyPct,
    expected,
    hasMeasures: changes.some((c) => c.significant),
  });

  return {
    endDay,
    lastDay,
    daysElapsed,
    weekNumber,
    finished: lastDay >= endDay,
    adherence: { sessions: input.sessions, planned, pct: adherencePct },
    strength: { exercises, avgWeeklyPct, expectedWeeklyPct: expected },
    measurements: { fromDay, toDay, changes },
    verdict,
    message,
    bodyReading: bodyReading(changes),
  };
}

function judge(x: {
  weeksElapsed: number;
  adherencePct: number | null;
  avgWeeklyPct: number | null;
  expected: number;
  hasMeasures: boolean;
}): { verdict: Verdict; message: string } {
  if (x.weeksElapsed < MIN_WEEKS_TO_JUDGE) {
    return {
      verdict: 'TOO_EARLY',
      message:
        'Aún es pronto para juzgar la rutina: los cambios se notan a partir ' +
        'de la semana 3 o 4. Sigue registrando tus pesos.',
    };
  }
  if (x.adherencePct !== null && x.adherencePct < MIN_ADHERENCE_PCT) {
    return {
      verdict: 'LOW_ADHERENCE',
      message:
        `Cumpliste el ${x.adherencePct} % de las sesiones. Con menos del ` +
        `${MIN_ADHERENCE_PCT} % no se puede saber si la rutina funciona: ` +
        'primero hay que entrenar con constancia.',
    };
  }
  if (x.avgWeeklyPct === null) {
    return {
      verdict: 'NO_DATA',
      message: x.hasMeasures
        ? 'Faltan pesos registrados en al menos dos semanas para medir tu ' +
          'fuerza. Anota el peso de cada serie en el modo entrenamiento.'
        : 'Faltan datos: anota el peso de cada serie en el modo ' +
          'entrenamiento y registra tus medidas al inicio y al final.',
    };
  }
  if (x.avgWeeklyPct >= x.expected) {
    return {
      verdict: 'ABOVE_EXPECTED',
      message:
        'Tu fuerza sube al ritmo esperado o más rápido. Esta rutina te ' +
        'está funcionando: sigue subiendo peso o repeticiones.',
    };
  }
  if (x.avgWeeklyPct >= x.expected / 2) {
    return {
      verdict: 'ON_TRACK',
      message:
        'Progresas, aunque algo más lento de lo esperado. Revisa que cada ' +
        'semana subas un poco el peso o las repeticiones.',
    };
  }
  return {
    verdict: 'STALLED',
    message:
      'Tu fuerza casi no cambia. Si ya entrenas con constancia, conviene ' +
      'replantear la rutina: más series para los músculos que no avanzan, ' +
      'otros ejercicios o un rango de repeticiones distinto.',
  };
}

function bodyReading(changes: MeasureChangeOut[]): string | undefined {
  const w = changes.find((c) => c.field === 'weightKg');
  const waist = changes.find((c) => c.field === 'waistCm');
  if (!w || !waist) return undefined;
  const wUp = w.significant && w.change > 0;
  const wDown = w.significant && w.change < 0;
  const waistUp = waist.significant && waist.change > 0;
  const waistDown = waist.significant && waist.change < 0;
  if (wUp && !waistUp) {
    return 'Subiste de peso sin aumentar la cintura: es probable que estés ganando músculo.';
  }
  if (wUp && waistUp) {
    return 'Subieron el peso y la cintura: parte de lo que subiste puede ser grasa.';
  }
  if (wDown && waistDown) {
    return 'Bajaron el peso y la cintura: estás perdiendo grasa.';
  }
  if (!w.significant && waistDown) {
    return 'Tu peso se mantuvo y bajó la cintura: cambias grasa por músculo.';
  }
  return undefined;
}
