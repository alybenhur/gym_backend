/**
 * Plantillas de rutinas basadas en la evidencia sobre hipertrofia y fuerza:
 * - Volumen: de 10 a 20 series efectivas por músculo a la semana.
 * - Frecuencia: cada músculo unas 2 veces por semana. Con el mismo volumen,
 *   cuerpo completo o rutina dividida dan resultados parecidos, así que la
 *   estructura se elige por los días disponibles.
 * - Orden: primero los ejercicios compuestos, luego los de aislamiento.
 *
 * Cada día tiene "huecos" con opciones en orden de preferencia: se usa la
 * primera que el nivel del cliente permita y que no choque con sus lesiones.
 */

export type Slot = readonly string[];

const S = {
  chest: ['press-de-banca-con-barra', 'flexiones-de-pecho'],
  chestPush: ['flexiones-de-pecho', 'press-de-banca-con-barra'],
  chestFly: ['aperturas-con-mancuernas', 'flexiones-de-pecho'],
  backVertical: ['jalon-al-pecho', 'dominadas'],
  backRow: ['remo-con-barra', 'remo-con-mancuerna-a-una-mano'],
  backRowOneArm: ['remo-con-mancuerna-a-una-mano', 'remo-con-barra'],
  shoulderPress: ['press-militar-con-mancuernas', 'elevaciones-laterales'],
  lateral: ['elevaciones-laterales'],
  rearDelt: ['pajaros-con-mancuernas'],
  biceps: ['curl-de-biceps-con-barra', 'curl-martillo'],
  hammer: ['curl-martillo', 'curl-de-biceps-con-barra'],
  triceps: [
    'extension-de-triceps-en-polea',
    'press-frances-con-mancuernas',
    'fondos-en-banco',
  ],
  tricepsFrench: [
    'press-frances-con-mancuernas',
    'extension-de-triceps-en-polea',
    'fondos-en-banco',
  ],
  squat: [
    'sentadilla-con-barra',
    'prensa-de-piernas',
    'sentadilla-con-peso-corporal',
    // Sin carga en la rodilla, para quien tiene esa lesión.
    'hip-thrust-con-barra',
    'puente-de-gluteo',
  ],
  legPress: [
    'prensa-de-piernas',
    'zancadas-con-mancuernas',
    'sentadilla-con-peso-corporal',
    'puente-de-gluteo',
    'hip-thrust-con-barra',
  ],
  lunge: ['zancadas-con-mancuernas', 'prensa-de-piernas', 'puente-de-gluteo'],
  legExtension: ['extension-de-piernas-en-maquina'],
  hinge: ['peso-muerto-rumano', 'curl-femoral-acostado'],
  legCurl: ['curl-femoral-acostado', 'peso-muerto-rumano', 'puente-de-gluteo'],
  glutes: ['hip-thrust-con-barra', 'puente-de-gluteo'],
  calves: ['elevacion-de-talones-de-pie', 'elevacion-de-talones-sentado'],
  calvesSeated: ['elevacion-de-talones-sentado', 'elevacion-de-talones-de-pie'],
  core: ['plancha', 'crunch-abdominal'],
  coreCrunch: ['crunch-abdominal', 'plancha'],
  cardio: ['bicicleta-estatica', 'remo-ergometro', 'trote-en-caminadora'],
} satisfies Record<string, Slot>;

export interface TemplateDay {
  name: string;
  /** 1 = lunes … 7 = domingo */
  daysOfWeek: number[];
  focus: string;
  slots: Slot[];
}

export interface RoutineTemplate {
  slug: string;
  name: string;
  daysPerWeek: number;
  description: string;
  days: TemplateDay[];
}

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    slug: 'cuerpo-completo-2-dias',
    name: 'Cuerpo completo, 2 días',
    daysPerWeek: 2,
    description:
      'Dos sesiones distintas de cuerpo completo. Cada músculo se trabaja dos ' +
      'veces por semana, lo mínimo recomendado para progresar.',
    days: [
      {
        name: 'Cuerpo completo A',
        daysOfWeek: [1],
        focus: 'Sentadilla, pecho, remo y hombros',
        slots: [
          S.squat,
          S.chest,
          S.backRow,
          S.shoulderPress,
          S.legCurl,
          S.biceps,
          S.core,
        ],
      },
      {
        name: 'Cuerpo completo B',
        daysOfWeek: [4],
        focus: 'Bisagra de cadera, prensa, jalón y brazos',
        slots: [
          S.hinge,
          S.legPress,
          S.chestPush,
          S.backVertical,
          S.lateral,
          S.triceps,
          S.calves,
        ],
      },
    ],
  },
  {
    slug: 'cuerpo-completo-3-dias',
    name: 'Cuerpo completo, 3 días',
    daysPerWeek: 3,
    description:
      'Tres sesiones de cuerpo completo que se alternan. Reparte el volumen ' +
      'semanal en sesiones más cortas y deja un día de descanso entre ellas.',
    days: [
      {
        name: 'Cuerpo completo A',
        daysOfWeek: [1],
        focus: 'Sentadilla, pecho y remo',
        slots: [S.squat, S.chest, S.backRow, S.lateral, S.biceps, S.core],
      },
      {
        name: 'Cuerpo completo B',
        daysOfWeek: [3],
        focus: 'Bisagra de cadera, hombros, jalón y pecho',
        slots: [
          S.hinge,
          S.shoulderPress,
          S.backVertical,
          S.lunge,
          S.chestFly,
          S.triceps,
        ],
      },
      {
        name: 'Cuerpo completo C',
        daysOfWeek: [5],
        focus: 'Prensa, glúteos, pecho, espalda y brazos',
        slots: [
          S.legPress,
          S.chestPush,
          S.backRowOneArm,
          S.glutes,
          S.hammer,
          S.tricepsFrench,
          S.calves,
        ],
      },
    ],
  },
  {
    slug: 'torso-pierna-4-dias',
    name: 'Torso y pierna, 4 días',
    daysPerWeek: 4,
    description:
      'Dos días de torso y dos de pierna. Cada músculo se entrena dos veces ' +
      'por semana con más series por sesión.',
    days: [
      {
        name: 'Torso A',
        daysOfWeek: [1],
        focus: 'Pecho, espalda, hombros y brazos',
        slots: [
          S.chest,
          S.backRow,
          S.shoulderPress,
          S.backVertical,
          S.biceps,
          S.triceps,
        ],
      },
      {
        name: 'Pierna A',
        daysOfWeek: [2],
        focus: 'Cuádriceps, isquiotibiales y pantorrillas',
        slots: [S.squat, S.hinge, S.legExtension, S.calves, S.core],
      },
      {
        name: 'Torso B',
        daysOfWeek: [4],
        focus: 'Espalda, pecho, hombros y brazos',
        slots: [
          S.backVertical,
          S.chestPush,
          S.backRowOneArm,
          S.chestFly,
          S.lateral,
          S.hammer,
          S.tricepsFrench,
        ],
      },
      {
        name: 'Pierna B',
        daysOfWeek: [5],
        focus: 'Glúteos, isquiotibiales y cuádriceps',
        slots: [
          S.hinge,
          S.legPress,
          S.glutes,
          S.legCurl,
          S.calvesSeated,
          S.coreCrunch,
        ],
      },
    ],
  },
  {
    slug: 'torso-pierna-empuje-tiron-5-dias',
    name: 'Torso, pierna, empuje y tirón, 5 días',
    daysPerWeek: 5,
    description:
      'Combina un día de torso y uno de pierna con empuje, tirón y una ' +
      'segunda pierna. Más volumen semanal repartido en 5 sesiones.',
    days: [
      {
        name: 'Torso',
        daysOfWeek: [1],
        focus: 'Pecho, espalda y hombros',
        slots: [S.chest, S.backRow, S.shoulderPress, S.backVertical, S.lateral],
      },
      {
        name: 'Pierna A',
        daysOfWeek: [2],
        focus: 'Cuádriceps e isquiotibiales',
        slots: [S.squat, S.hinge, S.legExtension, S.calves, S.core],
      },
      {
        name: 'Empuje',
        daysOfWeek: [3],
        focus: 'Pecho, hombros y tríceps',
        slots: [
          S.chestPush,
          S.shoulderPress,
          S.chestFly,
          S.lateral,
          S.triceps,
          S.tricepsFrench,
        ],
      },
      {
        name: 'Tirón',
        daysOfWeek: [4],
        focus: 'Espalda, deltoides posterior y bíceps',
        slots: [
          S.backVertical,
          S.backRowOneArm,
          S.rearDelt,
          S.biceps,
          S.hammer,
        ],
      },
      {
        name: 'Pierna B',
        daysOfWeek: [5],
        focus: 'Glúteos, cuádriceps e isquiotibiales',
        slots: [
          S.legPress,
          S.glutes,
          S.legCurl,
          S.lunge,
          S.calvesSeated,
          S.coreCrunch,
        ],
      },
    ],
  },
  {
    slug: 'empuje-tiron-pierna-6-dias',
    name: 'Empuje, tirón y pierna, 6 días',
    daysPerWeek: 6,
    description:
      'Tres sesiones que se repiten dos veces por semana. Para quien puede ' +
      'entrenar casi a diario y recuperarse bien.',
    days: [
      {
        name: 'Empuje',
        daysOfWeek: [1, 4],
        focus: 'Pecho, hombros y tríceps',
        slots: [
          S.chest,
          S.shoulderPress,
          S.chestFly,
          S.lateral,
          S.triceps,
          S.tricepsFrench,
        ],
      },
      {
        name: 'Tirón',
        daysOfWeek: [2, 5],
        focus: 'Espalda, deltoides posterior y bíceps',
        slots: [S.backVertical, S.backRow, S.rearDelt, S.biceps, S.hammer],
      },
      {
        name: 'Pierna',
        daysOfWeek: [3, 6],
        focus: 'Cuádriceps, glúteos, isquiotibiales y pantorrillas',
        slots: [S.squat, S.hinge, S.legPress, S.calves, S.core],
      },
    ],
  },
];

/** Hueco de cardio que se agrega al final para bajar grasa o resistencia. */
export const CARDIO_SLOT: Slot = S.cardio;

/** Plantilla recomendada para los días disponibles del cliente. */
export function templateForDays(daysPerWeek: number): RoutineTemplate {
  const days = Math.min(6, Math.max(2, daysPerWeek));
  return ROUTINE_TEMPLATES.find((t) => t.daysPerWeek === days)!;
}

/** Todos los slugs que usan las plantillas. */
export function templateSlugs(): string[] {
  return [
    ...new Set([
      ...ROUTINE_TEMPLATES.flatMap((t) =>
        t.days.flatMap((d) => d.slots.flat()),
      ),
      ...CARDIO_SLOT,
    ]),
  ];
}
