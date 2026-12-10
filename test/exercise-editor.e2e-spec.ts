import { Model } from 'mongoose';
import { MuscleGroup } from '../src/common/enums';
import { Muscle } from '../src/modules/exercises/schemas/muscle.schema';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Detail {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  instructions: string[];
  primaryMuscles: { slug: string }[];
  secondaryMuscles: { slug: string }[];
  contraindications: string[];
}

describe('Editor de ejercicios (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let admin: AuthBody;
  let client: AuthBody;
  let quads: string;
  let glutes: string;
  const api = () => ctx.api();

  const base = () => ({
    name: 'Sentadilla búlgara',
    muscleGroup: 'QUADRICEPS',
    primaryMuscles: [quads],
    secondaryMuscles: [glutes],
    equipment: ['DUMBBELL', 'BENCH'],
    difficulty: 'INTERMEDIATE',
    mode: 'REPS',
    category: 'COMPOUND',
    instructions: [
      '  Pie trasero sobre el banco  ',
      '',
      'Baja la rodilla trasera',
    ],
    commonMistakes: ['Rodilla delantera hacia adentro'],
    contraindications: ['KNEE'],
  });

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
          email: 'editor@test.com',
          password: 'Clave1234',
          firstName: 'Ed',
          lastName: 'Itor',
          phone: '3600000000',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthBody;
    const muscles = ctx.conn.models.Muscle as Model<Muscle>;
    quads = (
      await muscles.create({
        name: 'Cuádriceps',
        group: MuscleGroup.QUADRICEPS,
      })
    )._id.toString();
    glutes = (
      await muscles.create({ name: 'Glúteo mayor', group: MuscleGroup.GLUTES })
    )._id.toString();
  });

  afterAll(() => ctx.close());

  let created: Detail;

  it('el administrador crea un ejercicio (limpia renglones vacíos)', async () => {
    const res = await api()
      .post('/api/exercises')
      .set(bearer(admin.accessToken))
      .send(base())
      .expect(201);
    created = res.body as Detail;
    expect(created).toMatchObject({
      name: 'Sentadilla búlgara',
      slug: 'sentadilla-bulgara',
      active: true,
      instructions: ['Pie trasero sobre el banco', 'Baja la rodilla trasera'],
      contraindications: ['KNEE'],
    });
    expect(created.primaryMuscles.map((m) => m.slug)).toEqual(['cuadriceps']);
    expect(created.secondaryMuscles.map((m) => m.slug)).toEqual([
      'gluteo-mayor',
    ]);
  });

  it('no permite nombres repetidos, músculos inexistentes ni datos incompletos', async () => {
    const dup = await api()
      .post('/api/exercises')
      .set(bearer(admin.accessToken))
      .send({ ...base(), name: 'SENTADILLA BULGARA' })
      .expect(409);
    expect(dup.body).toMatchObject({ code: 'EXERCISE_EXISTS' });

    const ghost = await api()
      .post('/api/exercises')
      .set(bearer(admin.accessToken))
      .send({
        ...base(),
        name: 'Otro',
        primaryMuscles: ['6b1aa6ba3f1c82f974178400'],
      })
      .expect(400);
    expect(ghost.body).toMatchObject({ code: 'MUSCLE_NOT_FOUND' });

    const res = await api()
      .post('/api/exercises')
      .set(bearer(admin.accessToken))
      .send({
        ...base(),
        name: 'Sin datos',
        primaryMuscles: [],
        instructions: [],
      })
      .expect(400);
    const fields = (res.body as { details: { field: string }[] }).details.map(
      (d) => d.field,
    );
    expect(fields).toEqual(
      expect.arrayContaining(['primaryMuscles', 'instructions']),
    );
  });

  it('un cliente no puede crear ni editar', async () => {
    await api()
      .post('/api/exercises')
      .set(bearer(client.accessToken))
      .send({ ...base(), name: 'Intruso' })
      .expect(403);
    await api()
      .patch(`/api/exercises/${created.id}`)
      .set(bearer(client.accessToken))
      .send({ name: 'Hack' })
      .expect(403);
  });

  it('edita solo lo enviado y conserva el slug; la búsqueda usa el nombre nuevo', async () => {
    const res = await api()
      .patch(`/api/exercises/${created.id}`)
      .set(bearer(admin.accessToken))
      .send({ name: 'Zancada búlgara' })
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Zancada búlgara',
      slug: 'sentadilla-bulgara',
      instructions: ['Pie trasero sobre el banco', 'Baja la rodilla trasera'],
    });
    const found = await api()
      .get('/api/exercises?q=zancada')
      .set(bearer(client.accessToken))
      .expect(200);
    expect((found.body as Detail[]).map((e) => e.id)).toEqual([created.id]);
  });

  it('desactivarlo lo saca del catálogo de los clientes', async () => {
    await api()
      .patch(`/api/exercises/${created.id}`)
      .set(bearer(admin.accessToken))
      .send({ active: false })
      .expect(200);
    await api()
      .get(`/api/exercises/${created.id}`)
      .set(bearer(client.accessToken))
      .expect(404);
    const list = await api()
      .get('/api/exercises?group=QUADRICEPS')
      .set(bearer(client.accessToken))
      .expect(200);
    expect(list.body).toEqual([]);
  });
});
