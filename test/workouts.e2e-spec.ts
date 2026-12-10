import { Model } from 'mongoose';
import {
  Difficulty,
  ExerciseCategory,
  ExerciseMode,
  MuscleGroup,
} from '../src/common/enums';
import { Exercise } from '../src/modules/exercises/schemas/exercise.schema';
import { Muscle } from '../src/modules/exercises/schemas/muscle.schema';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Workout {
  id: string;
  routineId?: string;
  routineName?: string;
  durationMin: number;
  perceivedEffort?: number;
  completedSets: number;
  totalSets: number;
  entries: {
    exerciseId: string;
    exerciseName: string;
    sets: { reps?: number; weightKg?: number; done: boolean }[];
  }[];
}

describe('Entrenamientos (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let ana: AuthBody;
  let beto: AuthBody;
  let bench: string;
  let plank: string;
  let routineId: string;
  const api = () => ctx.api();

  const register = async (email: string, phone: string) =>
    (
      await api()
        .post('/api/auth/register')
        .send({
          email,
          password: 'Clave1234',
          firstName: 'Cli',
          lastName: 'Ente',
          phone,
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthBody;

  const minutesAgo = (m: number) =>
    new Date(Date.now() - m * 60_000).toISOString();

  beforeAll(async () => {
    ctx = await createTestApp();
    ana = await register('ana.entrena@test.com', '3600000020');
    beto = await register('beto.entrena@test.com', '3600000021');
    await api()
      .patch('/api/users/me/profile')
      .set(bearer(ana.accessToken))
      .send({
        birthDate: '1990-03-10',
        sex: 'F',
        weightKg: 60,
        heightCm: 165,
        level: 'INTERMEDIATE',
        goal: 'HYPERTROPHY',
        daysPerWeek: 3,
        minutesPerSession: 60,
      })
      .expect(200);

    const muscle = await (ctx.conn.models.Muscle as Model<Muscle>).create({
      name: 'Pectoral',
      group: MuscleGroup.CHEST,
    });
    const exercises = ctx.conn.models.Exercise as Model<Exercise>;
    const base = {
      muscleGroup: MuscleGroup.CHEST,
      primaryMuscles: [muscle._id],
      equipment: [],
      difficulty: Difficulty.BEGINNER,
      instructions: ['Paso'],
    };
    bench = (
      await exercises.create({
        ...base,
        name: 'Press de banca',
        mode: ExerciseMode.REPS,
        category: ExerciseCategory.COMPOUND,
      })
    )._id.toString();
    plank = (
      await exercises.create({
        ...base,
        name: 'Plancha',
        mode: ExerciseMode.TIME,
        category: ExerciseCategory.ISOLATION,
      })
    )._id.toString();
    routineId = (
      (
        await api()
          .post('/api/routines')
          .set(bearer(ana.accessToken))
          .send({
            name: 'Pecho',
            items: [{ exerciseId: bench }, { exerciseId: plank }],
          })
          .expect(201)
      ).body as { id: string }
    ).id;
  });

  afterAll(() => ctx.close());

  const session = (over: Record<string, unknown> = {}) => ({
    routineId,
    startedAt: minutesAgo(50),
    finishedAt: minutesAgo(2),
    perceivedEffort: 7,
    entries: [
      {
        exerciseId: bench,
        sets: [
          { reps: 10, weightKg: 40, done: true },
          { reps: 9, weightKg: 40, done: true },
          { reps: 8, weightKg: 42.5, done: false },
        ],
      },
      { exerciseId: plank, sets: [{ durationSec: 40, done: true }] },
    ],
    ...over,
  });

  it('sin entrenamientos, el último de la rutina es null', async () => {
    const res = await api()
      .get(`/api/workouts/last?routineId=${routineId}`)
      .set(bearer(ana.accessToken))
      .expect(200);
    expect(res.body).toEqual({ workout: null });
  });

  it('guarda una sesión con totales y nombres', async () => {
    const res = await api()
      .post('/api/workouts')
      .set(bearer(ana.accessToken))
      .send(session())
      .expect(201);
    const w = res.body as Workout;
    expect(w).toMatchObject({
      routineId,
      routineName: 'Pecho',
      durationMin: 48,
      perceivedEffort: 7,
      completedSets: 3,
      totalSets: 4,
    });
    expect(w.entries.map((e) => e.exerciseName)).toEqual([
      'Press de banca',
      'Plancha',
    ]);
    expect(w.entries[0].sets[2]).toEqual({
      reps: 8,
      weightKg: 42.5,
      done: false,
    });
  });

  it('devuelve el último de la rutina y el historial propio', async () => {
    await api()
      .post('/api/workouts')
      .set(bearer(ana.accessToken))
      .send(
        session({
          startedAt: minutesAgo(30),
          finishedAt: minutesAgo(1),
          perceivedEffort: 9,
        }),
      )
      .expect(201);
    const last = await api()
      .get(`/api/workouts/last?routineId=${routineId}`)
      .set(bearer(ana.accessToken))
      .expect(200);
    expect((last.body as { workout: Workout }).workout).toMatchObject({
      perceivedEffort: 9,
    });

    const mine = await api()
      .get('/api/workouts')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect((mine.body as Workout[]).map((w) => w.perceivedEffort)).toEqual([
      9, 7,
    ]);
    const others = await api()
      .get('/api/workouts')
      .set(bearer(beto.accessToken))
      .expect(200);
    expect(others.body).toEqual([]);
  });

  it('no se registra en la rutina de otro', async () => {
    const res = await api()
      .post('/api/workouts')
      .set(bearer(beto.accessToken))
      .send(session())
      .expect(404);
    expect(res.body).toMatchObject({ code: 'ROUTINE_NOT_FOUND' });
  });

  it('valida fechas, series y ejercicios', async () => {
    const post = (body: object) =>
      api().post('/api/workouts').set(bearer(ana.accessToken)).send(body);
    expect(
      (
        await post(
          session({ startedAt: minutesAgo(1), finishedAt: minutesAgo(10) }),
        ).expect(400)
      ).body,
    ).toMatchObject({ code: 'INVALID_DATES' });
    await post(
      session({ startedAt: minutesAgo(60 * 8), finishedAt: minutesAgo(1) }),
    ).expect(400);
    await post(session({ perceivedEffort: 11 })).expect(400);
    await post(
      session({
        entries: [
          { exerciseId: bench, sets: [{ reps: 10, weightKg: -5, done: true }] },
        ],
      }),
    ).expect(400);
    expect(
      (
        await post(
          session({
            entries: [
              {
                exerciseId: '64b7f0f0f0f0f0f0f0f0f0f0',
                sets: [{ reps: 1, done: true }],
              },
            ],
          }),
        ).expect(400)
      ).body,
    ).toMatchObject({ code: 'EXERCISE_NOT_FOUND' });
    // Sin rutina también se puede registrar (entrenamiento libre).
    await post(session({ routineId: undefined })).expect(201);
  });
});
