import { Connection, Types } from 'mongoose';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Plan {
  id: string;
  name: string;
  type: 'MONTHLY' | 'DAY_PASS' | 'ENTRY_PACK';
  price: number;
  active: boolean;
}

interface PaymentResult {
  payment: {
    amount: number;
    planName: string;
    method: string;
    coverageFrom?: string;
    coverageTo?: string;
  };
  user: {
    membership: {
      accessUntil?: string;
      currentPlanType?: string;
      entriesAvailable: number;
    };
  };
}

/** Día local de Bogotá (UTC-5, sin horario de verano). */
const bogotaDay = (iso: string) =>
  new Date(new Date(iso).getTime() - 5 * 3_600_000).toISOString().slice(0, 10);

describe('Planes y pagos en caja (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let conn: Connection;
  let admin: AuthBody;
  let plans: Record<Plan['type'], Plan>;
  let phoneSeq = 3200000000;
  const api = () => ctx.api();

  async function registerClient(firstName: string): Promise<AuthBody> {
    const res = await api()
      .post('/api/auth/register')
      .send({
        email: `${firstName.toLowerCase()}@pagos.com`,
        password: 'Clave1234',
        firstName,
        lastName: 'Pago',
        phone: String(phoneSeq++),
        acceptTerms: true,
      })
      .expect(201);
    return res.body as AuthBody;
  }

  async function pay(
    client: AuthBody,
    type: Plan['type'],
    expected = 201,
    method = 'CASH',
  ): Promise<PaymentResult & { code?: string }> {
    const res = await api()
      .post('/api/payments')
      .set(bearer(admin.accessToken))
      .send({ userId: client.user.id, planId: plans[type].id, method })
      .expect(expected);
    return res.body as PaymentResult & { code?: string };
  }

  const expireAccess = (id: string) =>
    conn
      .collection('users')
      .updateOne(
        { _id: new Types.ObjectId(id) },
        { $set: { 'membership.accessUntil': new Date(Date.now() - 60_000) } },
      );

  beforeAll(async () => {
    ctx = await createTestApp();
    conn = ctx.conn;
    const a = await api()
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'AdminTest1234' })
      .expect(200);
    admin = a.body as AuthBody;
    const res = await api()
      .get('/api/plans')
      .set(bearer(admin.accessToken))
      .expect(200);
    const list = res.body as Plan[];
    plans = Object.fromEntries(list.map((p) => [p.type, p])) as typeof plans;
  });

  afterAll(() => ctx.close());

  it('crea los planes iniciales y los clientes ven los precios', async () => {
    const ana = await registerClient('Ana');
    const res = await api()
      .get('/api/plans')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect((res.body as Plan[]).map((p) => p.type)).toEqual([
      'MONTHLY',
      'DAY_PASS',
      'ENTRY_PACK',
    ]);
  });

  it('solo el administrador cambia precios', async () => {
    const ana = await registerClient('Andres');
    await api()
      .patch(`/api/plans/${plans.DAY_PASS.id}`)
      .set(bearer(ana.accessToken))
      .send({ price: 1 })
      .expect(403);

    const res = await api()
      .patch(`/api/plans/${plans.DAY_PASS.id}`)
      .set(bearer(admin.accessToken))
      .send({ price: 15000 })
      .expect(200);
    expect(res.body).toMatchObject({ price: 15000 });

    await api()
      .patch(`/api/plans/${plans.DAY_PASS.id}`)
      .set(bearer(admin.accessToken))
      .send({ entries: 5 })
      .expect(400);
    await api()
      .patch(`/api/plans/${plans.DAY_PASS.id}`)
      .set(bearer(admin.accessToken))
      .send({ price: -10 })
      .expect(400);
  });

  it('el administrador crea un paquete nuevo', async () => {
    const res = await api()
      .post('/api/plans')
      .set(bearer(admin.accessToken))
      .send({
        name: 'Paquete 5 entradas',
        type: 'ENTRY_PACK',
        price: 50000,
        entries: 5,
        validityDays: 20,
      })
      .expect(201);
    expect(res.body).toMatchObject({
      entries: 5,
      validityDays: 20,
      active: true,
    });

    await api()
      .post('/api/plans')
      .set(bearer(admin.accessToken))
      .send({ name: 'Sin datos', type: 'ENTRY_PACK', price: 1000 })
      .expect(400);
  });

  it('un cliente no puede registrar pagos', async () => {
    const ana = await registerClient('Camila');
    await api()
      .post('/api/payments')
      .set(bearer(ana.accessToken))
      .send({ userId: ana.user.id, planId: plans.MONTHLY.id, method: 'CASH' })
      .expect(403);
  });

  it('mensualidad con la prueba vigente empieza al día siguiente de vencer', async () => {
    const pedro = await registerClient('Pedro');
    const trialEnd = pedro.user.membership.accessUntil as string;
    const res = await pay(pedro, 'MONTHLY');

    expect(res.payment).toMatchObject({
      amount: 100000,
      planName: 'Mensualidad',
      method: 'CASH',
    });
    expect(new Date(res.payment.coverageFrom!).getTime()).toBe(
      new Date(trialEnd).getTime() + 1,
    );
    expect(res.user.membership.accessUntil).toBe(res.payment.coverageTo);
    expect(res.user.membership.currentPlanType).toBe('MONTHLY');
    // Un mes calendario: termina el día anterior al mismo día del mes siguiente (o fin de mes).
    const days =
      (new Date(res.payment.coverageTo!).getTime() -
        new Date(res.payment.coverageFrom!).getTime()) /
      86_400_000;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(31);
  });

  it('mensualidad sin acceso vigente empieza hoy', async () => {
    const sofia = await registerClient('Sofia');
    await expireAccess(sofia.user.id);
    const res = await pay(sofia, 'MONTHLY', 201, 'TRANSFER');
    expect(bogotaDay(res.payment.coverageFrom!)).toBe(
      bogotaDay(new Date().toISOString()),
    );
  });

  it('pase diario: cubre hoy y no se vende si ya tiene acceso', async () => {
    const luis = await registerClient('Luis');
    const rejected = await pay(luis, 'DAY_PASS', 409);
    expect(rejected.code).toBe('ALREADY_HAS_ACCESS');

    await expireAccess(luis.user.id);
    const res = await pay(luis, 'DAY_PASS');
    expect(res.payment.amount).toBe(15000); // precio actualizado por el administrador
    expect(bogotaDay(res.payment.coverageTo!)).toBe(
      bogotaDay(new Date().toISOString()),
    );
    expect(res.user.membership.currentPlanType).toBe('DAY_PASS');
  });

  it('un paquete suma entradas y el escáner las usa', async () => {
    const maria = await registerClient('Maria');
    await expireAccess(maria.user.id);
    const res = await pay(maria, 'ENTRY_PACK', 201, 'CARD');
    expect(res.user.membership.entriesAvailable).toBe(10);

    const qr = await api()
      .get('/api/check-ins/qr-token')
      .set(bearer(maria.accessToken))
      .expect(200);
    const scan = await api()
      .post('/api/check-ins/scan')
      .set(bearer(admin.accessToken))
      .send({ token: (qr.body as { token: string }).token })
      .expect(200);
    expect(scan.body).toMatchObject({
      code: 'ALLOWED',
      source: 'ENTRY_PACK',
      entriesRemaining: 9,
    });

    const pack = await conn
      .collection('entry_packs')
      .findOne({ userId: new Types.ObjectId(maria.user.id) });
    expect(pack?.paymentId).toBeDefined();
  });

  it('un cliente rechazado en la entrada puede pasar después de pagar', async () => {
    const juan = await registerClient('Juan');
    await expireAccess(juan.user.id);
    const token = async () =>
      (
        (
          await api()
            .get('/api/check-ins/qr-token')
            .set(bearer(juan.accessToken))
        ).body as {
          token: string;
        }
      ).token;
    const scan = async () =>
      (
        await api()
          .post('/api/check-ins/scan')
          .set(bearer(admin.accessToken))
          .send({ token: await token() })
      ).body as { code: string; source?: string };

    expect((await scan()).code).toBe('NO_ACCESS');
    await pay(juan, 'DAY_PASS');
    expect(await scan()).toMatchObject({ code: 'ALLOWED', source: 'DAY_PASS' });
  });

  it('dos mensualidades simultáneas suman dos meses', async () => {
    const eva = await registerClient('Eva');
    await expireAccess(eva.user.id);
    const [a, b] = await Promise.all([
      api().post('/api/payments').set(bearer(admin.accessToken)).send({
        userId: eva.user.id,
        planId: plans.MONTHLY.id,
        method: 'CASH',
      }),
      api().post('/api/payments').set(bearer(admin.accessToken)).send({
        userId: eva.user.id,
        planId: plans.MONTHLY.id,
        method: 'CASH',
      }),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const me = await api()
      .get(`/api/users/${eva.user.id}`)
      .set(bearer(admin.accessToken));
    const until = new Date(
      (me.body as AuthBody['user']).membership.accessUntil as string,
    );
    const days = (until.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(55);
    expect(days).toBeLessThan(63);
  });

  it('no vende planes inactivos', async () => {
    const tomas = await registerClient('Tomas');
    await api()
      .patch(`/api/plans/${plans.ENTRY_PACK.id}`)
      .set(bearer(admin.accessToken))
      .send({ active: false })
      .expect(200);
    const res = await pay(tomas, 'ENTRY_PACK', 400);
    expect(res.code).toBe('PLAN_INACTIVE');

    const visible = await api()
      .get('/api/plans')
      .set(bearer(tomas.accessToken));
    expect(
      (visible.body as Plan[]).some((p) => p.id === plans.ENTRY_PACK.id),
    ).toBe(false);
    const all = await api()
      .get('/api/plans?includeInactive=true')
      .set(bearer(admin.accessToken));
    expect((all.body as Plan[]).some((p) => p.id === plans.ENTRY_PACK.id)).toBe(
      true,
    );
  });

  it('cierre de caja: totales del día por medio de pago', async () => {
    const res = await api()
      .get('/api/payments')
      .set(bearer(admin.accessToken))
      .expect(200);
    const body = res.body as {
      total: number;
      count: number;
      byMethod: Record<string, number>;
      items: {
        user: { firstName: string };
        registeredBy: { firstName: string };
      }[];
    };
    // Pedro 100k, Sofía 100k (transferencia), Luis 15k, María 90k (tarjeta),
    // Juan 15k, Eva 2×100k.
    expect(body.count).toBe(7);
    expect(body.byMethod).toEqual({
      CASH: 330000,
      TRANSFER: 100000,
      CARD: 90000,
    });
    expect(body.total).toBe(520000);
    expect(body.items[0].registeredBy.firstName).toBe('Administrador');
  });

  it('el cliente ve su historial y el precio pagado no cambia', async () => {
    const lina = await registerClient('Lina');
    await pay(lina, 'MONTHLY');
    await api()
      .patch(`/api/plans/${plans.MONTHLY.id}`)
      .set(bearer(admin.accessToken))
      .send({ price: 120000 })
      .expect(200);
    const res = await api()
      .get('/api/payments/me')
      .set(bearer(lina.accessToken))
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect((res.body as { amount: number }[])[0].amount).toBe(100000);
  });
});
