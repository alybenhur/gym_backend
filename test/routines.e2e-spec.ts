import { Model } from 'mongoose';
import {
  Difficulty,
  ExerciseCategory,
  ExerciseMode,
  MuscleGroup,
} from '../src/common/enums';
import { Exercise } from '../src/modules/exercises/schemas/exercise.schema';
import { Muscle } from '../src/modules/exercises/schemas/muscle.schema';
import { User } from '../src/modules/users/schemas/user.schema';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Detail {
  id: string;
  name: string;
  daysOfWeek: number[];
  notes?: string;
  items: {
    exerciseId: string;
    exercise: { name: string } | null;
    override?: { sets?: number; repsRange?: number[]; restSec?: number };
    prescription: {
      sets: number;
      repsRange?: number[];
      durationSec?: number;
      restSec: number;
      customized: boolean;
      estimatedSec: number;
    };
  }[];
  estimatedTotalMin: number;
  availableMin: number;
  fitsTime: boolean;
  profileSnapshot: { level: string; goal: string };
  outdated: boolean;
}

interface Summary {
  id: string;
  name: string;
  exerciseCount: number;
  daysOfWeek: number[];
}

describe('Rutinas (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let ana: AuthBody;
  let beto: AuthBody;
  const ids: Record<string, string> = {};
  const api = () => ctx.api();

  const profile = {
    birthDate: '1990-03-10',
    sex: 'F',
    weightKg: 60,
    heightCm: 165,
    level: 'INTERMEDIATE',
    goal: 'HYPERTROPHY',
    injuries: [],
    daysPerWeek: 3,
    minutesPerSession: 60,
  };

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

  beforeAll(async () => {
    ctx = await createTestApp();
    ana = await register('ana.rutinas@test.com', '3600000010');
    beto = await register('beto.rutinas@test.com', '3600000011');
    for (const u of [ana, beto]) {
      await api()
        .patch('/api/users/me/profile')
        .set(bearer(u.accessToken))
        .send(profile)
        .expect(200);
    }

    const muscle = await (ctx.conn.models.Muscle as Model<Muscle>).create({
      name: 'Pectoral',
      group: MuscleGroup.CHEST,
    });
    const exercises = ctx.conn.models.Exercise as Model<Exercise>;
    const make = async (
      key: string,
      name: string,
      extra: Partial<Exercise> = {},
    ) => {
      const e = await exercises.create({
        name,
        muscleGroup: MuscleGroup.CHEST,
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
    await make('bench', 'Press de banca');
    await make('fly', 'Aperturas', { category: ExerciseCategory.ISOLATION });
    await make('plank', 'Plancha', {
      mode: ExerciseMode.TIME,
      category: ExerciseCategory.ISOLATION,
    });
  });

  afterAll(() => ctx.close());

  let routine: Detail;

  it('crea una rutina con la prescripción calculada', async () => {
    const res = await api()
      .post('/api/routines')
      .set(bearer(ana.accessToken))
      .send({
        name: '  Pecho  ',
        daysOfWeek: [5, 1, 3, 1],
        notes: 'Calentar hombros',
        items: [
          { exerciseId: ids.bench },
          { exerciseId: ids.fly, override: { sets: 4, restSec: 45 } },
          { exerciseId: ids.plank },
        ],
      })
      .expect(201);
    routine = res.body as Detail;
    expect(routine).toMatchObject({
      name: 'Pecho',
      daysOfWeek: [1, 3, 5],
      notes: 'Calentar hombros',
      availableMin: 60,
      fitsTime: true,
      outdated: false,
      profileSnapshot: { level: 'INTERMEDIATE', goal: 'HYPERTROPHY' },
    });
    expect(routine.items.map((i) => i.exercise?.name)).toEqual([
      'Press de banca',
      'Aperturas',
      'Plancha',
    ]);
    expect(routine.items[0].prescription).toMatchObject({
      sets: 4,
      repsRange: [8, 12],
      restSec: 90,
      customized: false,
    });
    expect(routine.items[1]).toMatchObject({
      override: { sets: 4, restSec: 45 },
      prescription: { sets: 4, restSec: 45, customized: true },
    });
    expect(routine.items[2].prescription).toMatchObject({ durationSec: 40 });
    expect(routine.items[2]).not.toHaveProperty('override');
  });

  it('lista solo las rutinas propias', async () => {
    const mine = await api()
      .get('/api/routines')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect(mine.body).toEqual([
      expect.objectContaining({
        id: routine.id,
        name: 'Pecho',
        exerciseCount: 3,
        daysOfWeek: [1, 3, 5],
        muscleGroups: ['CHEST'],
      }),
    ]);
    const others = await api()
      .get('/api/routines')
      .set(bearer(beto.accessToken))
      .expect(200);
    expect(others.body as Summary[]).toEqual([]);
  });

  it('una rutina ajena no se puede ver, editar ni borrar', async () => {
    for (const req of [
      api().get(`/api/routines/${routine.id}`),
      api().patch(`/api/routines/${routine.id}`).send({ name: 'Mía' }),
      api().post(`/api/routines/${routine.id}/recalculate`),
      api().delete(`/api/routines/${routine.id}`),
    ]) {
      const res = await req.set(bearer(beto.accessToken)).expect(404);
      expect(res.body).toMatchObject({ code: 'ROUTINE_NOT_FOUND' });
    }
  });

  it('editar el nombre no recalcula; editar ejercicios sí', async () => {
    const renamed = (
      await api()
        .patch(`/api/routines/${routine.id}`)
        .set(bearer(ana.accessToken))
        .send({ name: 'Pecho A', notes: '' })
        .expect(200)
    ).body as Detail;
    expect(renamed).toMatchObject({ name: 'Pecho A', items: routine.items });
    expect(renamed.notes).toBeUndefined();

    const reordered = (
      await api()
        .patch(`/api/routines/${routine.id}`)
        .set(bearer(ana.accessToken))
        .send({
          items: [
            { exerciseId: ids.plank },
            { exerciseId: ids.bench, override: { repsRange: [5, 6] } },
          ],
        })
        .expect(200)
    ).body as Detail;
    expect(reordered.items.map((i) => i.exercise?.name)).toEqual([
      'Plancha',
      'Press de banca',
    ]);
    expect(reordered.items[1].prescription).toMatchObject({
      repsRange: [5, 6],
      customized: true,
    });
    expect(reordered.estimatedTotalMin).toBeLessThan(routine.estimatedTotalMin);
  });

  it('valida ejercicios repetidos, inexistentes y ajustes imposibles', async () => {
    const send = (items: unknown) =>
      api()
        .post('/api/routines')
        .set(bearer(ana.accessToken))
        .send({ name: 'X', items });
    expect(
      (
        await send([
          { exerciseId: ids.bench },
          { exerciseId: ids.bench },
        ]).expect(400)
      ).body,
    ).toMatchObject({ code: 'DUPLICATE_EXERCISE' });
    expect(
      (await send([{ exerciseId: '64b7f0f0f0f0f0f0f0f0f0f0' }]).expect(400))
        .body,
    ).toMatchObject({ code: 'EXERCISE_NOT_FOUND' });
    await send([
      { exerciseId: ids.bench, override: { repsRange: [12, 8] } },
    ]).expect(400);
    await send([{ exerciseId: ids.bench, override: { sets: 0 } }]).expect(400);
    await send([]).expect(400);
    await api()
      .post('/api/routines')
      .set(bearer(ana.accessToken))
      .send({
        name: 'X',
        daysOfWeek: [0, 8],
        items: [{ exerciseId: ids.bench }],
      })
      .expect(400);
  });

  it('si cambia el perfil queda desactualizada y se puede recalcular', async () => {
    await api()
      .patch('/api/users/me/profile')
      .set(bearer(ana.accessToken))
      .send({ goal: 'STRENGTH' })
      .expect(200);
    const stale = (
      await api()
        .get(`/api/routines/${routine.id}`)
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Detail;
    expect(stale.outdated).toBe(true);

    const fresh = (
      await api()
        .post(`/api/routines/${routine.id}/recalculate`)
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Detail;
    expect(fresh).toMatchObject({
      outdated: false,
      profileSnapshot: { goal: 'STRENGTH' },
    });
    // El ajuste manual se conserva al recalcular.
    expect(fresh.items[1]).toMatchObject({
      override: { repsRange: [5, 6] },
      prescription: { repsRange: [5, 6] },
    });
  });

  it('máximo 10 rutinas por cliente', async () => {
    for (let i = 0; i < 9; i++) {
      await api()
        .post('/api/routines')
        .set(bearer(ana.accessToken))
        .send({ name: `R${i}`, items: [{ exerciseId: ids.plank }] })
        .expect(201);
    }
    const res = await api()
      .post('/api/routines')
      .set(bearer(ana.accessToken))
      .send({ name: 'Once', items: [{ exerciseId: ids.plank }] })
      .expect(409);
    expect(res.body).toMatchObject({ code: 'ROUTINE_LIMIT' });
  });

  it('borra una rutina', async () => {
    await api()
      .delete(`/api/routines/${routine.id}`)
      .set(bearer(ana.accessToken))
      .expect(204);
    await api()
      .get(`/api/routines/${routine.id}`)
      .set(bearer(ana.accessToken))
      .expect(404);
  });

  it('sin membresía vigente no se usan las rutinas ni la vista previa', async () => {
    await (ctx.conn.models.User as Model<User>).updateOne(
      { email: 'beto.rutinas@test.com' },
      {
        $set: {
          'membership.accessUntil': new Date(Date.now() - 60_000),
          'membership.entriesAvailable': 0,
        },
      },
    );
    for (const req of [
      api().get('/api/routines'),
      api()
        .post('/api/routines')
        .send({ name: 'X', items: [{ exerciseId: ids.bench }] }),
      api()
        .post('/api/routines/preview')
        .send({ exerciseIds: [ids.bench] }),
    ]) {
      const res = await req.set(bearer(beto.accessToken)).expect(403);
      expect(res.body).toMatchObject({ code: 'MEMBERSHIP_EXPIRED' });
    }
    // Con entradas disponibles vuelve a tener acceso.
    await (ctx.conn.models.User as Model<User>).updateOne(
      { email: 'beto.rutinas@test.com' },
      { $set: { 'membership.entriesAvailable': 3 } },
    );
    await api().get('/api/routines').set(bearer(beto.accessToken)).expect(200);
  });
});
