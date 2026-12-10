import {
  ExerciseCategory,
  ExerciseMode,
  Goal,
  Injury,
  Level,
} from '../../common/enums';
import {
  ageOn,
  bmiOf,
  ExerciseInput,
  prescribe,
  ProfileInput,
} from './prescription.engine';
import {
  DEFAULT_RULES,
  PrescriptionRules,
  validateRules,
} from './prescription.rules';

const profile = (over: Partial<ProfileInput> = {}): ProfileInput => ({
  age: 30,
  bmi: 24,
  level: Level.INTERMEDIATE,
  goal: Goal.HYPERTROPHY,
  injuries: [],
  minutesPerSession: 120,
  ...over,
});

let n = 0;
const ex = (over: Partial<ExerciseInput> = {}): ExerciseInput => ({
  id: `e${++n}`,
  name: `Ejercicio ${n}`,
  slug: `ejercicio-${n}`,
  mode: ExerciseMode.REPS,
  category: ExerciseCategory.COMPOUND,
  contraindications: [],
  ...over,
});
const squat = () => ex({ name: 'Sentadilla', slug: 'sentadilla-con-barra' });
const curl = () =>
  ex({ name: 'Curl', slug: 'curl', category: ExerciseCategory.ISOLATION });

const rules = (over: Partial<PrescriptionRules> = {}): PrescriptionRules => ({
  ...structuredClone(DEFAULT_RULES),
  ...over,
});

const one = (p: Partial<ProfileInput>, e: ExerciseInput, r = rules()) =>
  prescribe(profile(p), [e], r).exercises[0];

describe('motor de prescripción', () => {
  describe('parámetros base por objetivo', () => {
    it('hipertrofia: compuesto 4 series, 8–12 reps y 90 s; aislamiento 3 series y 60 s', () => {
      expect(one({}, squat())).toMatchObject({
        sets: 4,
        repsRange: [8, 12],
        restSec: 90,
        tempo: [3, 0, 1],
        blocked: false,
        warnings: [],
      });
      expect(one({}, curl())).toMatchObject({
        sets: 3,
        repsRange: [8, 12],
        restSec: 60,
      });
    });

    it('fuerza: 3–6 reps y descanso largo', () => {
      expect(one({ goal: Goal.STRENGTH }, squat())).toMatchObject({
        sets: 5,
        repsRange: [3, 6],
        restSec: 180,
      });
    });

    it('resistencia y pérdida de grasa: más repeticiones y menos descanso', () => {
      expect(one({ goal: Goal.ENDURANCE }, curl())).toMatchObject({
        sets: 2,
        repsRange: [15, 20],
        restSec: 30,
      });
      expect(one({ goal: Goal.FAT_LOSS }, squat())).toMatchObject({
        sets: 3,
        repsRange: [12, 15],
        restSec: 60,
      });
    });
  });

  describe('ajustes por perfil', () => {
    it('principiante: una serie menos y repeticiones más altas', () => {
      expect(one({ level: Level.BEGINNER }, squat())).toMatchObject({
        sets: 3,
        repsRange: [10, 14],
      });
    });

    it('nunca baja del mínimo de series', () => {
      expect(
        one({ level: Level.BEGINNER, goal: Goal.ENDURANCE }, curl()).sets,
      ).toBe(DEFAULT_RULES.minSets);
    });

    it('avanzado: una serie más solo en compuestos', () => {
      expect(one({ level: Level.ADVANCED }, squat()).sets).toBe(5);
      expect(one({ level: Level.ADVANCED }, curl()).sets).toBe(3);
    });

    it('mayor de 60: máximo 3 series y 30 s más de descanso', () => {
      expect(one({ age: 65, goal: Goal.STRENGTH }, squat())).toMatchObject({
        sets: 3,
        restSec: 210,
      });
    });

    it('menor de 18: sin rangos de fuerza máxima', () => {
      expect(one({ age: 16, goal: Goal.STRENGTH }, squat()).repsRange).toEqual([
        8, 11,
      ]);
      // Si el rango ya es moderado, no cambia.
      expect(one({ age: 16 }, squat()).repsRange).toEqual([8, 12]);
    });

    it('IMC alto: repeticiones moderadas y aviso en ejercicios de impacto', () => {
      expect(one({ bmi: 32 }, squat()).repsRange).toEqual([10, 12]);
      expect(one({ bmi: 32, goal: Goal.STRENGTH }, squat()).repsRange).toEqual([
        10, 10,
      ]);
      const jacks = ex({
        slug: 'saltos-de-tijera',
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.ISOLATION,
      });
      expect(one({ bmi: 32 }, jacks).warnings).toEqual([
        expect.stringContaining('alto impacto'),
      ]);
      expect(one({ bmi: 24 }, jacks).warnings).toEqual([]);
    });
  });

  describe('ejercicios por tiempo y cardio', () => {
    it('plancha: duración por nivel en lugar de repeticiones', () => {
      const plank = ex({
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.ISOLATION,
      });
      const p = one({ level: Level.BEGINNER }, plank);
      expect(p.durationSec).toBe(20);
      expect(p.repsRange).toBeUndefined();
      expect(one({ level: Level.ADVANCED }, plank).durationSec).toBe(60);
    });

    it('cardio: una sola serie larga sin descanso', () => {
      const bike = ex({
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.CARDIO,
      });
      expect(one({}, bike)).toMatchObject({
        sets: 1,
        durationSec: 900,
        restSec: 0,
        estimatedSec: 900 + DEFAULT_RULES.transitionSec,
      });
    });
  });

  describe('lesiones', () => {
    const press = () =>
      ex({ contraindications: [Injury.SHOULDER, Injury.WRIST] });

    it('WARN: avisa pero lo deja en la rutina', () => {
      const p = one({ injuries: [Injury.SHOULDER] }, press());
      expect(p.blocked).toBe(false);
      expect(p.warnings).toEqual([
        'No recomendado con lesión de hombro: consulta a tu entrenador',
      ]);
      expect(p.estimatedSec).toBeGreaterThan(0);
    });

    it('BLOCK: lo deja fuera y no cuenta en el tiempo', () => {
      const r = prescribe(
        profile({ injuries: [Injury.WRIST, Injury.SHOULDER] }),
        [press()],
        rules({ injuryPolicy: 'BLOCK' }),
      );
      expect(r.exercises[0]).toMatchObject({ blocked: true, estimatedSec: 0 });
      expect(r.exercises[0].warnings[0]).toBe(
        'No se incluye por tu lesión de hombro, muñeca',
      );
      expect(r.estimatedTotalMin).toBe(DEFAULT_RULES.warmupMin);
    });

    it('sin coincidencia no hay aviso', () => {
      expect(one({ injuries: [Injury.KNEE] }, press()).warnings).toEqual([]);
    });
  });

  describe('tiempo', () => {
    it('series × tiempo de serie + descansos + transición, más calentamiento', () => {
      // Curl en hipertrofia: 3 series de 12 reps × 4 s = 48 s, 2 descansos de 60 s.
      const r = prescribe(profile(), [curl()], rules());
      const expected = 3 * 48 + 2 * 60 + 60;
      expect(r.exercises[0].estimatedSec).toBe(expected);
      expect(r.estimatedTotalMin).toBe(Math.ceil((expected + 5 * 60) / 60));
      expect(r.fitsTime).toBe(true);
      expect(r.adjustments).toEqual([]);
    });
  });

  describe('ajuste al tiempo disponible', () => {
    const routine = () => [squat(), ex(), curl(), curl(), curl()];

    it('quita primero series de aislamiento', () => {
      const full = prescribe(profile(), routine(), rules());
      const target = full.estimatedTotalMin - 3;
      const r = prescribe(
        profile({ minutesPerSession: target }),
        routine(),
        rules(),
      );
      expect(r.fitsTime).toBe(true);
      expect(r.estimatedTotalMin).toBeLessThanOrEqual(target);
      const [a, b, ...iso] = r.exercises;
      expect([a.sets, b.sets]).toEqual([4, 4]); // compuestos intactos
      expect(iso.some((p) => p.sets < 3)).toBe(true);
      expect(r.adjustments[0]).toMatch(/^Se quitaron \d+ series? para que/);
    });

    it('después recorta compuestos y descansos sin bajar de los mínimos', () => {
      const r = prescribe(
        profile({ minutesPerSession: 25 }),
        routine(),
        rules(),
      );
      for (const p of r.exercises) {
        expect(p.sets).toBeGreaterThanOrEqual(DEFAULT_RULES.minSets);
        expect(p.restSec).toBeGreaterThanOrEqual(DEFAULT_RULES.minRestSec);
      }
      expect(r.exercises[0].sets).toBeLessThan(4);
    });

    it('si ya no se pueden quitar series, acorta los descansos', () => {
      // Con un mínimo de 4 series no hay series que quitar.
      const r4 = rules({ minSets: 4 });
      const full = prescribe(profile(), routine(), r4);
      const r = prescribe(
        profile({ minutesPerSession: full.estimatedTotalMin - 2 }),
        routine(),
        r4,
      );
      expect(r.fitsTime).toBe(true);
      expect(r.adjustments).toEqual(['Se acortaron los descansos']);
      expect(r.exercises.every((p) => p.sets === 4)).toBe(true);
      expect(r.exercises.some((p) => p.restSec < 60)).toBe(true);
    });

    it('si aun así no alcanza, sugiere quitar ejercicios', () => {
      const r = prescribe(
        profile({ minutesPerSession: 15 }),
        routine(),
        rules(),
      );
      expect(r.fitsTime).toBe(false);
      expect(r.adjustments.at(-1)).toBe(
        `La rutina dura unos ${r.estimatedTotalMin} min y tienes 15: quita algún ejercicio`,
      );
      expect(r.exercises.every((p) => p.sets === DEFAULT_RULES.minSets)).toBe(
        true,
      );
    });

    it('el cardio no se recorta', () => {
      const bike = ex({
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.CARDIO,
      });
      const r = prescribe(
        profile({ minutesPerSession: 15 }),
        [bike, curl()],
        rules(),
      );
      expect(r.exercises[0].durationSec).toBe(900);
    });
  });

  describe('ajustes manuales del cliente', () => {
    it('reemplazan lo calculado y se marcan como personalizados', () => {
      const p = one(
        {},
        ex({ override: { sets: 5, repsRange: [6, 8], restSec: 120 } }),
      );
      expect(p).toMatchObject({
        sets: 5,
        repsRange: [6, 8],
        restSec: 120,
        customized: true,
      });
      expect(one({}, squat()).customized).toBe(false);
    });

    it('un ajuste igual a lo calculado no cuenta como personalizado', () => {
      expect(one({}, ex({ override: { sets: 4 } })).customized).toBe(false);
    });

    it('ignora valores que no aplican al ejercicio', () => {
      const plank = ex({
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.ISOLATION,
        override: { repsRange: [10, 12], durationSec: 30 },
      });
      const p = one({}, plank);
      expect(p.repsRange).toBeUndefined();
      expect(p.durationSec).toBe(30);
      const bike = ex({
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.CARDIO,
        override: { sets: 3, restSec: 90, durationSec: 1800 },
      });
      expect(one({}, bike)).toMatchObject({
        sets: 1,
        restSec: 0,
        durationSec: 1800,
      });
    });

    it('el ajuste al tiempo no recorta lo personalizado', () => {
      const custom = curl();
      custom.override = { sets: 4 };
      const r = prescribe(
        profile({ minutesPerSession: 15 }),
        [squat(), custom],
        rules(),
      );
      expect(r.exercises[1].sets).toBe(4);
      expect(r.exercises[0].sets).toBe(DEFAULT_RULES.minSets);
    });
  });

  it('no cambia las reglas recibidas', () => {
    const r = rules();
    const before = JSON.stringify(r);
    prescribe(profile({ minutesPerSession: 15 }), [squat(), curl()], r);
    expect(JSON.stringify(r)).toBe(before);
  });
});

describe('validateRules', () => {
  it('las reglas por defecto son válidas', () => {
    expect(validateRules(DEFAULT_RULES)).toEqual([]);
  });

  it('detecta rangos invertidos, faltantes y valores fuera de límites', () => {
    const bad = structuredClone(DEFAULT_RULES);
    bad.goals.STRENGTH.reps = [6, 3];
    delete (bad.goals as Partial<PrescriptionRules['goals']>).ENDURANCE;
    bad.levels.BEGINNER.setsDelta = 7;
    (bad as { injuryPolicy: string }).injuryPolicy = 'IGNORAR';
    bad.goals.HYPERTROPHY.tempo = [0, 0, 0];
    expect(validateRules(bad)).toEqual(
      expect.arrayContaining([
        'goals.STRENGTH.reps: el mínimo no puede ser mayor que el máximo',
        'goals.ENDURANCE: falta',
        'levels.BEGINNER.setsDelta: debe ser un entero entre -3 y 3',
        'injuryPolicy: debe ser WARN o BLOCK',
        'goals.HYPERTROPHY.tempo: la repetición no puede durar 0 s',
      ]),
    );
    expect(validateRules(null)).toEqual(['Las reglas deben ser un objeto']);
  });
});

describe('edad e IMC', () => {
  it('cuenta la edad según el cumpleaños', () => {
    const birth = new Date('1995-06-15T12:00:00Z');
    expect(ageOn(birth, new Date('2026-06-14T12:00:00Z'))).toBe(30);
    expect(ageOn(birth, new Date('2026-06-15T12:00:00Z'))).toBe(31);
  });

  it('IMC con un decimal', () => {
    expect(bmiOf(78, 175)).toBe(25.5);
  });
});
