import { AuthBody, bearer, createTestApp } from './helpers';

interface Measurement {
  id: string;
  day: string;
  weightKg?: number;
  waistCm?: number;
  armCm?: number;
  chestCm?: number;
  byStaff: boolean;
}

describe('Medidas corporales (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let ana: AuthBody;
  let beto: AuthBody;
  let admin: AuthBody;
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

  const daysAgo = (n: number) => {
    const d = new Date(Date.now() - n * 86_400_000);
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
    }).format(d);
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    ana = await register('ana.medidas@test.com', '3600000030');
    beto = await register('beto.medidas@test.com', '3600000031');
    admin = (
      await api()
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: 'AdminTest1234' })
        .expect(200)
    ).body as AuthBody;
    await api()
      .patch('/api/users/me/profile')
      .set(bearer(ana.accessToken))
      .send({ weightKg: 70, heightCm: 170 })
      .expect(200);
  });

  afterAll(() => ctx.close());

  it('registra medidas de hoy y actualiza el peso del perfil', async () => {
    const res = await api()
      .post('/api/measurements')
      .set(bearer(ana.accessToken))
      .send({ weightKg: 71.5, waistCm: 82, armCm: 31.5 })
      .expect(201);
    const m = res.body as Measurement;
    expect(m).toMatchObject({
      day: daysAgo(0),
      weightKg: 71.5,
      waistCm: 82,
      armCm: 31.5,
      byStaff: false,
    });
    const me = await api()
      .get('/api/users/me')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect(
      (me.body as { profile: { weightKg: number } }).profile.weightKg,
    ).toBe(71.5);
  });

  it('el mismo día reemplaza las medidas en vez de duplicarlas', async () => {
    await api()
      .post('/api/measurements')
      .set(bearer(ana.accessToken))
      .send({ weightKg: 71, chestCm: 98 })
      .expect(201);
    const list = (
      await api()
        .get('/api/measurements')
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Measurement[];
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ weightKg: 71, chestCm: 98 });
    expect(list[0].waistCm).toBeUndefined();
  });

  it('una medición antigua no cambia el peso del perfil', async () => {
    await api()
      .post('/api/measurements')
      .set(bearer(ana.accessToken))
      .send({ day: daysAgo(30), weightKg: 74, waistCm: 85 })
      .expect(201);
    const list = (
      await api()
        .get('/api/measurements')
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Measurement[];
    expect(list.map((m) => m.day)).toEqual([daysAgo(0), daysAgo(30)]);
    const me = await api()
      .get('/api/users/me')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect(
      (me.body as { profile: { weightKg: number } }).profile.weightKg,
    ).toBe(71);
  });

  it('valida fecha, rangos y que haya al menos una medida', async () => {
    const send = (body: Record<string, unknown>) =>
      api().post('/api/measurements').set(bearer(ana.accessToken)).send(body);
    await send({}).expect(400);
    await send({ notes: 'solo una nota' }).expect(400);
    await send({ day: '2099-01-01', weightKg: 70 }).expect(400);
    await send({ day: '2026-02-30', weightKg: 70 }).expect(400);
    await send({ day: '01/02/2026', weightKg: 70 }).expect(400);
    await send({ armCm: 120 }).expect(400);
    await send({ waistCm: 'mucho' }).expect(400);
  });

  it('recepción registra y consulta las medidas de un cliente', async () => {
    const me = await api()
      .get('/api/users/me')
      .set(bearer(beto.accessToken))
      .expect(200);
    const betoId = (me.body as { id: string }).id;
    const res = await api()
      .post(`/api/measurements/clients/${betoId}`)
      .set(bearer(admin.accessToken))
      .send({ weightKg: 80, waistCm: 90 })
      .expect(201);
    expect((res.body as Measurement).byStaff).toBe(true);

    const own = (
      await api()
        .get('/api/measurements')
        .set(bearer(beto.accessToken))
        .expect(200)
    ).body as Measurement[];
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ weightKg: 80, byStaff: true });

    const staffView = await api()
      .get(`/api/measurements/clients/${betoId}`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(staffView.body).toHaveLength(1);

    // Un cliente no puede usar las rutas de recepción.
    await api()
      .get(`/api/measurements/clients/${betoId}`)
      .set(bearer(ana.accessToken))
      .expect(403);
  });

  it('solo el dueño borra su medición', async () => {
    const [latest] = (
      await api()
        .get('/api/measurements')
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Measurement[];
    await api()
      .delete(`/api/measurements/${latest.id}`)
      .set(bearer(beto.accessToken))
      .expect(404);
    await api()
      .delete(`/api/measurements/${latest.id}`)
      .set(bearer(ana.accessToken))
      .expect(204);
    const list = (
      await api()
        .get('/api/measurements')
        .set(bearer(ana.accessToken))
        .expect(200)
    ).body as Measurement[];
    expect(list).toHaveLength(1);
  });
});
