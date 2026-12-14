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

interface Cycle {
  id: string;
  name: string;
  status: string;
  weekNumber: number;
  adherencePct: number | null;
  avgWeeklyPct: number | null;
  verdict: string;
  routineNames: string[];
  report: {
    adherence: { sessions: number; planned: number };
    strength: { exercises: { name: string; changePct: number }[] };
    measurements: { changes: { field: string; change: number }[] };
    bodyReading?: string;
  };
  suggestions: {
    id: string;
    kind: string;
    action?: { type: string; toSets?: number };
  }[];
  appliedSuggestions: string[];
}

const DAY = 86_400_000;
const bogotaDay = (msAgo: number) =>
  new Date(Date.now() - msAgo - 5 * 3_600_000).toISOString().slice(0, 10);

describe('Ciclos de entrenamiento (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let ana: AuthBody;
  let beto: AuthBody;
  let routineId: string;
  let betoRoutine: string;
  let bench: string;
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

  const routineFor = async (u: AuthBody) =>
    (
      await api()
        .post('/api/routines')
        .set(bearer(u.accessToken))
        .send({
          name: 'Pecho',
          daysOfWeek: [1, 4],
          items: [{ exerciseId: bench }],
        })
        .expect(201)
    ).body as { id: string };

  beforeAll(async () => {
    ctx = await createTestApp();
    ana = await register('ana.ciclos@test.com', '3600000030');
    beto = await register('beto.ciclos@test.com', '3600000031');
    for (const u of [ana, beto]) {
      await api()
        .patch('/api/users/me/profile')
        .set(bearer(u.accessToken))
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
    }
    const muscle = await (ctx.conn.models.Muscle as Model<Muscle>).create({
      name: 'Pectoral',
      group: MuscleGroup.CHEST,
    });
    const e = await (ctx.conn.models.Exercise as Model<Exercise>).create({
      name: 'Press de banca',
      muscleGroup: MuscleGroup.CHEST,
      primaryMuscles: [muscle._id],
      equipment: [],
      difficulty: Difficulty.BEGINNER,
      mode: ExerciseMode.REPS,
      category: ExerciseCategory.COMPOUND,
      instructions: ['Paso'],
    });
    bench = e._id.toString();
    routineId = (await routineFor(ana)).id;
    betoRoutine = (await routineFor(beto)).id;

    // 7 sesiones en 4 semanas (se planearon 8), subiendo de 40 a 46 kg.
    const days = [26, 23, 19, 16, 12, 9, 2];
    for (const [i, d] of days.entries()) {
      const finished = Date.now() - d * DAY;
      await api()
        .post('/api/workouts')
        .set(bearer(ana.accessToken))
        .send({
          routineId,
          startedAt: new Date(finished - 45 * 60_000).toISOString(),
          finishedAt: new Date(finished).toISOString(),
          entries: [
            {
              exerciseId: bench,
              sets: [{ reps: 10, weightKg: 40 + i, done: true }],
            },
          ],
        })
        .expect(201);
    }
    for (const [d, weightKg, waistCm] of [
      [30, 60, 75],
      [1, 61.5, 75.3],
    ]) {
      await api()
        .post('/api/measurements')
        .set(bearer(ana.accessToken))
        .send({ day: bogotaDay(d * DAY), weightKg, waistCm })
        .expect(201);
    }
  });

  afterAll(() => ctx.close());

  let cycle: Cycle;

  it('valida la fecha de inicio y las rutinas', async () => {
    const post = (body: object) =>
      api().post('/api/cycles').set(bearer(ana.accessToken)).send(body);
    expect(
      (
        await post({
          name: 'X',
          routineIds: [routineId],
          startDay: bogotaDay(-2 * DAY),
        }).expect(400)
      ).body,
    ).toMatchObject({ code: 'INVALID_DAY' });
    await post({
      name: 'X',
      routineIds: [routineId],
      startDay: bogotaDay(40 * DAY),
    }).expect(400);
    expect(
      (await post({ name: 'X', routineIds: [betoRoutine] }).expect(400)).body,
    ).toMatchObject({ code: 'ROUTINE_NOT_FOUND' });
    await post({ name: 'X', routineIds: [routineId], weeks: 2 }).expect(400);
  });

  it('inicia un ciclo y calcula su resultado', async () => {
    const res = await api()
      .post('/api/cycles')
      .set(bearer(ana.accessToken))
      .send({
        name: 'Bloque pecho',
        routineIds: [routineId],
        weeks: 8,
        startDay: bogotaDay(27 * DAY),
      })
      .expect(201);
    cycle = res.body as Cycle;
    expect(cycle).toMatchObject({
      name: 'Bloque pecho',
      status: 'ACTIVE',
      weekNumber: 4,
      routineNames: ['Pecho'],
      verdict: 'ABOVE_EXPECTED',
    });
    expect(cycle.report.adherence).toEqual(
      expect.objectContaining({ sessions: 7, planned: 8 }),
    );
    expect(cycle.adherencePct).toBe(88);
    expect(cycle.report.strength.exercises[0].name).toBe('Press de banca');
    expect(cycle.report.strength.exercises[0].changePct).toBeGreaterThan(10);
    expect(cycle.report.measurements.changes).toEqual([
      expect.objectContaining({ field: 'weightKg', change: 1.5 }),
      expect.objectContaining({ field: 'waistCm', change: 0.3 }),
    ]);
    expect(cycle.report.bodyReading).toContain('ganando músculo');
    // Avanza bien: la sugerencia es no cambiar la rutina.
    expect(cycle.suggestions.map((s) => s.kind)).toEqual(['KEEP']);
  });

  it('propone y aplica una serie más si un ejercicio se estanca', async () => {
    // Beto entrena con constancia pero siempre con el mismo peso.
    for (const d of [26, 23, 19, 16, 12, 9, 5, 2]) {
      const finished = Date.now() - d * DAY;
      await api()
        .post('/api/workouts')
        .set(bearer(beto.accessToken))
        .send({
          routineId: betoRoutine,
          startedAt: new Date(finished - 45 * 60_000).toISOString(),
          finishedAt: new Date(finished).toISOString(),
          entries: [
            {
              exerciseId: bench,
              sets: [{ reps: 10, weightKg: 50, done: true }],
            },
          ],
        })
        .expect(201);
    }
    const created = (
      await api()
        .post('/api/cycles')
        .set(bearer(beto.accessToken))
        .send({
          name: 'Estancado',
          routineIds: [betoRoutine],
          startDay: bogotaDay(27 * DAY),
        })
        .expect(201)
    ).body as Cycle;
    expect(created.verdict).toBe('STALLED');
    const add = created.suggestions.find((s) => s.kind === 'ADD_SET')!;
    expect(add.id).toBe(`add-set.${betoRoutine}.${bench}`);
    expect(created.suggestions.map((s) => s.kind)).toContain('DELOAD');

    await api()
      .post(`/api/cycles/${created.id}/suggestions/nada/apply`)
      .set(bearer(beto.accessToken))
      .expect(404);
    await api()
      .post(`/api/cycles/${created.id}/suggestions/${add.id}/apply`)
      .set(bearer(ana.accessToken))
      .expect(404);

    const after = (
      await api()
        .post(`/api/cycles/${created.id}/suggestions/${add.id}/apply`)
        .set(bearer(beto.accessToken))
        .expect(200)
    ).body as Cycle;
    expect(after.appliedSuggestions).toEqual([add.id]);
    expect(after.suggestions.map((s) => s.kind)).not.toContain('ADD_SET');

    const routine = (
      await api()
        .get(`/api/routines/${betoRoutine}`)
        .set(bearer(beto.accessToken))
        .expect(200)
    ).body as {
      items: { prescription: { sets: number; customized: boolean } }[];
    };
    expect(routine.items[0].prescription).toMatchObject({
      sets: add.action!.toSets,
      customized: true,
    });
  });

  it('solo un ciclo en curso; cerrar y empezar otro', async () => {
    const again = await api()
      .post('/api/cycles')
      .set(bearer(ana.accessToken))
      .send({ name: 'Otro', routineIds: [routineId] })
      .expect(409);
    expect(again.body).toMatchObject({ code: 'CYCLE_ACTIVE' });

    const closed = await api()
      .post(`/api/cycles/${cycle.id}/close`)
      .set(bearer(ana.accessToken))
      .send({ notes: 'Buen bloque' })
      .expect(200);
    expect(closed.body).toMatchObject({
      status: 'CLOSED',
      notes: 'Buen bloque',
    });
    await api()
      .post(`/api/cycles/${cycle.id}/close`)
      .set(bearer(ana.accessToken))
      .send({})
      .expect(409);

    const next = await api()
      .post('/api/cycles')
      .set(bearer(ana.accessToken))
      .send({ name: 'Bloque 2', routineIds: [routineId], weeks: 6 })
      .expect(201);
    expect(next.body).toMatchObject({ status: 'ACTIVE', verdict: 'TOO_EARLY' });

    const list = (
      await api().get('/api/cycles').set(bearer(ana.accessToken)).expect(200)
    ).body as Cycle[];
    expect(list.map((c) => [c.name, c.status])).toEqual([
      ['Bloque 2', 'ACTIVE'],
      ['Bloque pecho', 'CLOSED'],
    ]);
  });

  it('los ciclos son privados y se pueden borrar', async () => {
    await api()
      .get(`/api/cycles/${cycle.id}`)
      .set(bearer(beto.accessToken))
      .expect(404);
    await api()
      .delete(`/api/cycles/${cycle.id}`)
      .set(bearer(beto.accessToken))
      .expect(404);
    await api()
      .delete(`/api/cycles/${cycle.id}`)
      .set(bearer(ana.accessToken))
      .expect(204);
    const list = (
      await api().get('/api/cycles').set(bearer(ana.accessToken)).expect(200)
    ).body as Cycle[];
    expect(list).toHaveLength(1);
  });
});
