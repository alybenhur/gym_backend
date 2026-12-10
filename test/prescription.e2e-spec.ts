import { Model } from 'mongoose';
import {
  Difficulty,
  ExerciseCategory,
  ExerciseMode,
  Injury,
  MuscleGroup,
} from '../src/common/enums';
import { Exercise } from '../src/modules/exercises/schemas/exercise.schema';
import { Muscle } from '../src/modules/exercises/schemas/muscle.schema';
import { DEFAULT_RULES } from '../src/modules/prescription/prescription.rules';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Preview {
  exercises: {
    exerciseId: string;
    name: string;
    sets: number;
    repsRange?: [number, number];
    durationSec?: number;
    restSec: number;
    estimatedSec: number;
    warnings: string[];
    blocked: boolean;
  }[];
  warmupMin: number;
  estimatedTotalMin: number;
  availableMin: number;
  fitsTime: boolean;
  adjustments: string[];
  profile: { age: number; bmi: number; level: string; goal: string };
}

interface Rules {
  rules: typeof DEFAULT_RULES;
  isDefault: boolean;
}

describe('Motor de prescripción (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let admin: AuthBody;
  let client: AuthBody;
  const ids: Record<string, string> = {};
  const api = () => ctx.api();

  const fullProfile = {
    birthDate: '1995-06-15',
    sex: 'M',
    weightKg: 78,
    heightCm: 175,
    level: 'INTERMEDIATE',
    goal: 'HYPERTROPHY',
    injuries: ['SHOULDER'],
    daysPerWeek: 4,
    minutesPerSession: 60,
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = (
      await api()
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: 'AdminTest1234' })
        .expect(200)
    ).body as AuthBody;
    client = (
      await api()
        .post('/api/auth/register')
        .send({
          email: 'rutina@test.com',
          password: 'Clave1234',
          firstName: 'Ru',
          lastName: 'Tina',
          phone: '3600000001',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthBody;

    const muscle = await (ctx.conn.models.Muscle as Model<Muscle>).create({
      name: 'Cuádriceps',
      group: MuscleGroup.QUADRICEPS,
    });
    const exercises = ctx.conn.models.Exercise as Model<Exercise>;
    const make = async (
      key: string,
      name: string,
      extra: Partial<Exercise> = {},
    ) => {
      const e = await exercises.create({
        name,
        muscleGroup: MuscleGroup.QUADRICEPS,
        primaryMuscles: [muscle._id],
        equipment: [],
        difficulty: Difficulty.BEGINNER,
        mode: ExerciseMode.REPS,
        category: ExerciseCategory.COMPOUND,
        instructions: ['Paso'],
        ...extra,
      });
      ids[key] = e._id.toString();
    };
    await make('squat', 'Sentadilla con barra');
    await make('press', 'Press militar', {
      contraindications: [Injury.SHOULDER],
    });
    await make('curl', 'Curl', { category: ExerciseCategory.ISOLATION });
    await make('plank', 'Plancha', {
      mode: ExerciseMode.TIME,
      category: ExerciseCategory.ISOLATION,
    });
    await make('off', 'Retirado', { active: false });
  });

  afterAll(() => ctx.close());

  const preview = (exerciseIds: string[], token = client.accessToken) =>
    api()
      .post('/api/routines/preview')
      .set(bearer(token))
      .send({ exerciseIds });

  it('sin perfil completo pide completarlo', async () => {
    const res = await preview([ids.squat]).expect(409);
    expect(res.body).toMatchObject({ code: 'PROFILE_INCOMPLETE' });
  });

  it('calcula la rutina en el orden pedido, con avisos por lesión', async () => {
    await api()
      .patch('/api/users/me/profile')
      .set(bearer(client.accessToken))
      .send(fullProfile)
      .expect(200);

    const res = await preview([
      ids.squat,
      ids.press,
      ids.curl,
      ids.plank,
    ]).expect(200);
    const body = res.body as Preview;
    expect(body.exercises.map((e) => e.name)).toEqual([
      'Sentadilla con barra',
      'Press militar',
      'Curl',
      'Plancha',
    ]);
    expect(body.exercises[0]).toMatchObject({
      sets: 4,
      repsRange: [8, 12],
      restSec: 90,
      warnings: [],
    });
    expect(body.exercises[1].warnings).toEqual([
      'No recomendado con lesión de hombro: consulta a tu entrenador',
    ]);
    expect(body.exercises[2]).toMatchObject({ sets: 3, restSec: 60 });
    expect(body.exercises[3]).toMatchObject({ durationSec: 40 });
    expect(body.profile).toMatchObject({
      bmi: 25.5,
      level: 'INTERMEDIATE',
      goal: 'HYPERTROPHY',
    });
    expect(body.profile.age).toBeGreaterThanOrEqual(31);
    expect(body).toMatchObject({ availableMin: 60, warmupMin: 5 });
    const sum = body.exercises.reduce((s, e) => s + e.estimatedSec, 0);
    expect(body.estimatedTotalMin).toBe(Math.ceil((sum + 5 * 60) / 60));
  });

  it('rechaza ejercicios inexistentes, inactivos o repetidos', async () => {
    const off = await preview([ids.squat, ids.off]).expect(400);
    expect(off.body).toMatchObject({
      code: 'EXERCISE_NOT_FOUND',
      details: [ids.off],
    });
    await preview([ids.squat, ids.squat]).expect(400);
    await preview([]).expect(400);
    await preview(['no-es-un-id']).expect(400);
  });

  it('la vista previa acepta ajustes manuales', async () => {
    const res = await api()
      .post('/api/routines/preview')
      .set(bearer(client.accessToken))
      .send({
        items: [
          { exerciseId: ids.squat, override: { sets: 2, repsRange: [5, 5] } },
          { exerciseId: ids.curl },
        ],
      })
      .expect(200);
    const body = res.body as Preview & {
      exercises: { customized: boolean }[];
    };
    expect(body.exercises[0]).toMatchObject({
      sets: 2,
      repsRange: [5, 5],
      customized: true,
    });
    expect(body.exercises[1]).toMatchObject({ customized: false });
    await api()
      .post('/api/routines/preview')
      .set(bearer(client.accessToken))
      .send({})
      .expect(400);
    await api()
      .post('/api/routines/preview')
      .set(bearer(client.accessToken))
      .send({ items: [{ exerciseId: ids.squat }, { exerciseId: ids.squat }] })
      .expect(400);
  });

  describe('reglas', () => {
    it('solo el administrador las ve y las cambia', async () => {
      await api()
        .get('/api/prescription-rules')
        .set(bearer(client.accessToken))
        .expect(403);
      await api()
        .put('/api/prescription-rules')
        .set(bearer(client.accessToken))
        .send(DEFAULT_RULES)
        .expect(403);

      const res = await api()
        .get('/api/prescription-rules')
        .set(bearer(admin.accessToken))
        .expect(200);
      expect(res.body).toMatchObject({ isDefault: true, rules: DEFAULT_RULES });
    });

    it('valida todo antes de guardar', async () => {
      const bad = structuredClone(DEFAULT_RULES);
      bad.goals.HYPERTROPHY.reps = [12, 8];
      const res = await api()
        .put('/api/prescription-rules')
        .set(bearer(admin.accessToken))
        .send(bad)
        .expect(400);
      expect(res.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [
          'goals.HYPERTROPHY.reps: el mínimo no puede ser mayor que el máximo',
        ],
      });
    });

    it('los cambios se aplican en la siguiente vista previa', async () => {
      const changed = structuredClone(DEFAULT_RULES);
      changed.goals.HYPERTROPHY.reps = [6, 10];
      changed.injuryPolicy = 'BLOCK';
      const saved = await api()
        .put('/api/prescription-rules')
        .set(bearer(admin.accessToken))
        .send({ ...changed, extra: 'se ignora' })
        .expect(200);
      expect(saved.body).toMatchObject({ isDefault: false });
      expect((saved.body as Rules).rules).not.toHaveProperty('extra');

      const body = (await preview([ids.squat, ids.press]).expect(200))
        .body as Preview;
      expect(body.exercises[0].repsRange).toEqual([6, 10]);
      expect(body.exercises[1]).toMatchObject({
        blocked: true,
        estimatedSec: 0,
      });

      const reset = await api()
        .post('/api/prescription-rules/reset')
        .set(bearer(admin.accessToken))
        .expect(200);
      expect(reset.body).toMatchObject({ isDefault: true });
      const again = (await preview([ids.squat]).expect(200)).body as Preview;
      expect(again.exercises[0].repsRange).toEqual([8, 12]);
    });
  });
});
