import { Connection, Types } from 'mongoose';
import { AuthBody, bearer, createTestApp } from './helpers';

interface ListBody {
  total: number;
  items: { firstName: string; role: string; status: string }[];
}

describe('Clientes (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let conn: Connection;
  let admin: AuthBody;
  let phoneSeq = 3300000000;
  const api = () => ctx.api();

  async function registerClient(firstName: string): Promise<AuthBody> {
    const res = await api()
      .post('/api/auth/register')
      .send({
        email: `${firstName.toLowerCase()}@clientes.com`,
        password: 'Clave1234',
        firstName,
        lastName: 'Cliente',
        phone: String(phoneSeq++),
        acceptTerms: true,
      })
      .expect(201);
    return res.body as AuthBody;
  }

  const list = async (query: string) =>
    (
      await api()
        .get(`/api/users?${query}`)
        .set(bearer(admin.accessToken))
        .expect(200)
    ).body as ListBody;

  const names = (body: ListBody) => body.items.map((i) => i.firstName).sort();

  let ana: AuthBody;
  let beto: AuthBody;
  let caro: AuthBody;

  beforeAll(async () => {
    ctx = await createTestApp();
    conn = ctx.conn;
    const a = await api()
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'AdminTest1234' })
      .expect(200);
    admin = a.body as AuthBody;

    // Ana: prueba vigente. Beto: sin acceso. Caro: sin acceso por tiempo pero con entradas.
    ana = await registerClient('Ana');
    beto = await registerClient('Beto');
    caro = await registerClient('Caro');
    const users = conn.collection('users');
    const past = new Date(Date.now() - 60_000);
    await users.updateOne(
      { _id: new Types.ObjectId(beto.user.id) },
      { $set: { 'membership.accessUntil': past } },
    );
    await users.updateOne(
      { _id: new Types.ObjectId(caro.user.id) },
      {
        $set: {
          'membership.accessUntil': past,
          'membership.entriesAvailable': 3,
        },
      },
    );
  });

  afterAll(() => ctx.close());

  it('filtra clientes con acceso y sin plan', async () => {
    expect(names(await list('role=CLIENT&access=ACTIVE'))).toEqual([
      'Ana',
      'Caro',
    ]);
    expect(names(await list('role=CLIENT&access=NONE'))).toEqual(['Beto']);
    expect(names(await list('role=CLIENT&access=ACTIVE&q=car'))).toEqual([
      'Caro',
    ]);
  });

  it('filtra el personal', async () => {
    await api()
      .patch(`/api/users/${caro.user.id}`)
      .set(bearer(admin.accessToken))
      .send({ role: 'RECEPTION' })
      .expect(200);
    const staff = await list('staff=true');
    expect(staff.items.map((i) => i.role).sort()).toEqual([
      'ADMIN',
      'RECEPTION',
    ]);
  });

  it('filtra bloqueados', async () => {
    await api()
      .patch(`/api/users/${beto.user.id}`)
      .set(bearer(admin.accessToken))
      .send({ status: 'BLOCKED' })
      .expect(200);
    expect(names(await list('status=BLOCKED'))).toEqual(['Beto']);
  });

  it('rechaza filtros inválidos', async () => {
    await api()
      .get('/api/users?access=MAYBE')
      .set(bearer(admin.accessToken))
      .expect(400);
  });

  it('el personal ve los pagos e ingresos de un cliente; el cliente no', async () => {
    const plans = (
      await api().get('/api/plans').set(bearer(admin.accessToken)).expect(200)
    ).body as { id: string; type: string }[];
    const monthly = plans.find((p) => p.type === 'MONTHLY')!;
    await api()
      .post('/api/payments')
      .set(bearer(admin.accessToken))
      .send({ userId: ana.user.id, planId: monthly.id, method: 'CASH' })
      .expect(201);
    await api()
      .post('/api/check-ins/manual')
      .set(bearer(admin.accessToken))
      .send({ userId: ana.user.id })
      .expect(200);

    const pays = await api()
      .get(`/api/payments/user/${ana.user.id}`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(pays.body).toHaveLength(1);
    const visits = await api()
      .get(`/api/check-ins/user/${ana.user.id}`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(visits.body).toHaveLength(1);

    await api()
      .get(`/api/payments/user/${ana.user.id}`)
      .set(bearer(ana.accessToken))
      .expect(403);
    await api()
      .get(`/api/check-ins/user/${ana.user.id}`)
      .set(bearer(ana.accessToken))
      .expect(403);
  });
});
