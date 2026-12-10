import { JwtService } from '@nestjs/jwt';
import { Connection, Types } from 'mongoose';
import { AuthBody, bearer, createTestApp } from './helpers';

interface ScanBody {
  allowed: boolean;
  code: string;
  source?: string;
  entriesRemaining: number;
  accessUntil?: string;
  user: { id: string; firstName: string };
}

describe('Ingreso al gimnasio (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let conn: Connection;
  let admin: AuthBody;
  let reception: AuthBody;
  let phoneSeq = 3100000000;

  const api = () => ctx.api();

  async function registerClient(firstName: string): Promise<AuthBody> {
    const res = await api()
      .post('/api/auth/register')
      .send({
        email: `${firstName.toLowerCase()}@correo.com`,
        password: 'Clave1234',
        firstName,
        lastName: 'Prueba',
        phone: String(phoneSeq++),
        acceptTerms: true,
      })
      .expect(201);
    return res.body as AuthBody;
  }

  async function qrFor(client: AuthBody): Promise<string> {
    const res = await api()
      .get('/api/check-ins/qr-token')
      .set(bearer(client.accessToken))
      .expect(200);
    return (res.body as { token: string }).token;
  }

  async function scan(client: AuthBody, expected = 200): Promise<ScanBody> {
    const res = await api()
      .post('/api/check-ins/scan')
      .set(bearer(reception.accessToken))
      .send({ token: await qrFor(client) })
      .expect(expected);
    return res.body as ScanBody;
  }

  const users = () => conn.collection('users');
  const packs = () => conn.collection('entry_packs');
  const expireTrial = (id: string) =>
    users().updateOne(
      { _id: new Types.ObjectId(id) },
      { $set: { 'membership.accessUntil': new Date(Date.now() - 60_000) } },
    );
  const addPack = (id: string, total: number, days = 30) =>
    packs().insertOne({
      userId: new Types.ObjectId(id),
      totalEntries: total,
      usedEntries: 0,
      expiresAt: new Date(Date.now() + days * 86_400_000),
    });

  beforeAll(async () => {
    ctx = await createTestApp();
    conn = ctx.conn;
    const a = await api()
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'AdminTest1234' })
      .expect(200);
    admin = a.body as AuthBody;

    const luis = await registerClient('Luis');
    await api()
      .patch(`/api/users/${luis.user.id}`)
      .set(bearer(admin.accessToken))
      .send({ role: 'RECEPTION' })
      .expect(200);
    const r = await api()
      .post('/api/auth/login')
      .send({ email: 'luis@correo.com', password: 'Clave1234' })
      .expect(200);
    reception = r.body as AuthBody;
  });

  afterAll(() => ctx.close());

  it('el registro da 5 días de prueba que vencen al final del día', async () => {
    const ana = await registerClient('Ana');
    const m = ana.user.membership as Record<string, string>;
    expect(m.currentPlanType).toBe('TRIAL');
    expect(m.trialEndsAt).toBe(m.accessUntil);
    const days = (new Date(m.accessUntil).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(4);
    expect(days).toBeLessThan(5.01);
    expect(new Date(m.accessUntil).getUTCMilliseconds()).toBe(999);
  });

  it('el QR dura 60 segundos y un cliente no puede escanear', async () => {
    const ana = await registerClient('Andrea');
    const res = await api()
      .get('/api/check-ins/qr-token')
      .set(bearer(ana.accessToken))
      .expect(200);
    expect(res.body).toMatchObject({ expiresIn: 60 });

    await api()
      .post('/api/check-ins/scan')
      .set(bearer(ana.accessToken))
      .send({ token: (res.body as { token: string }).token })
      .expect(403);
  });

  it('con prueba vigente entra, y un segundo escaneo no duplica el ingreso', async () => {
    const pedro = await registerClient('Pedro');
    const first = await scan(pedro);
    expect(first).toMatchObject({
      allowed: true,
      code: 'ALLOWED',
      source: 'TRIAL',
      user: { firstName: 'Pedro' },
    });
    expect(first.accessUntil).toBeDefined();

    const second = await scan(pedro);
    expect(second).toMatchObject({ allowed: true, code: 'ALREADY_CHECKED_IN' });

    const list = await api()
      .get('/api/check-ins')
      .set(bearer(reception.accessToken))
      .expect(200);
    const body = list.body as {
      items: { method: string; user: { firstName: string } }[];
    };
    expect(body.items.filter((i) => i.user.firstName === 'Pedro')).toHaveLength(
      1,
    );
    expect(body.items[0].method).toBe('QR');

    const mine = await api()
      .get('/api/check-ins/me')
      .set(bearer(pedro.accessToken))
      .expect(200);
    expect(mine.body).toHaveLength(1);
  });

  it('rechaza QR vencidos, de otro tipo o mal formados', async () => {
    const sofia = await registerClient('Sofia');
    const expired = new JwtService().sign(
      {
        sub: sofia.user.id,
        type: 'checkin',
        exp: Math.floor(Date.now() / 1000) - 5,
      },
      { secret: process.env.JWT_ACCESS_SECRET },
    );
    const res = await api()
      .post('/api/check-ins/scan')
      .set(bearer(reception.accessToken))
      .send({ token: expired })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'INVALID_QR' });

    // Un token de sesión no sirve como QR.
    await api()
      .post('/api/check-ins/scan')
      .set(bearer(reception.accessToken))
      .send({ token: sofia.accessToken })
      .expect(400);
    await api()
      .post('/api/check-ins/scan')
      .set(bearer(reception.accessToken))
      .send({ token: 'no-es-un-qr' })
      .expect(400);
  });

  it('sin plan vigente ni entradas, se rechaza', async () => {
    const carlos = await registerClient('Carlos');
    await expireTrial(carlos.user.id);
    expect(await scan(carlos)).toMatchObject({
      allowed: false,
      code: 'NO_ACCESS',
      entriesRemaining: 0,
    });
  });

  it('con paquete descuenta una entrada por día', async () => {
    const maria = await registerClient('Maria');
    await expireTrial(maria.user.id);
    await addPack(maria.user.id, 2);

    expect(await scan(maria)).toMatchObject({
      allowed: true,
      code: 'ALLOWED',
      source: 'ENTRY_PACK',
      entriesRemaining: 1,
    });
    expect(await scan(maria)).toMatchObject({
      code: 'ALREADY_CHECKED_IN',
      entriesRemaining: 1,
    });

    const detail = await api()
      .get(`/api/users/${maria.user.id}`)
      .set(bearer(reception.accessToken))
      .expect(200);
    expect(detail.body).toMatchObject({ membership: { entriesAvailable: 1 } });
  });

  it('escaneos simultáneos gastan una sola entrada', async () => {
    const juan = await registerClient('Juan');
    await expireTrial(juan.user.id);
    await addPack(juan.user.id, 3);
    const token = await qrFor(juan);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        api()
          .post('/api/check-ins/scan')
          .set(bearer(reception.accessToken))
          .send({ token }),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const codes = results.map((r) => (r.body as ScanBody).code);
    expect(codes.filter((c) => c === 'ALLOWED')).toHaveLength(1);

    const pack = await packs().findOne({
      userId: new Types.ObjectId(juan.user.id),
    });
    expect(pack?.usedEntries).toBe(1);
    const rows = await conn
      .collection('check_ins')
      .countDocuments({ userId: new Types.ObjectId(juan.user.id) });
    expect(rows).toBe(1);
  });

  it('no usa paquetes vencidos', async () => {
    const lina = await registerClient('Lina');
    await expireTrial(lina.user.id);
    await addPack(lina.user.id, 5, -1);
    expect(await scan(lina)).toMatchObject({ code: 'NO_ACCESS' });
  });

  it('recepción registra ingresos manuales y ve las cuentas bloqueadas', async () => {
    const eva = await registerClient('Eva');
    const manual = await api()
      .post('/api/check-ins/manual')
      .set(bearer(reception.accessToken))
      .send({ userId: eva.user.id })
      .expect(200);
    expect(manual.body).toMatchObject({ allowed: true, code: 'ALLOWED' });

    const tomas = await registerClient('Tomas');
    await api()
      .patch(`/api/users/${tomas.user.id}`)
      .set(bearer(admin.accessToken))
      .send({ status: 'BLOCKED' })
      .expect(200);
    const blocked = await api()
      .post('/api/check-ins/manual')
      .set(bearer(reception.accessToken))
      .send({ userId: tomas.user.id })
      .expect(200);
    expect(blocked.body).toMatchObject({
      allowed: false,
      code: 'ACCOUNT_BLOCKED',
    });

    const list = await api()
      .get('/api/check-ins')
      .set(bearer(reception.accessToken))
      .expect(200);
    const items = (
      list.body as { items: { method: string; user: { firstName: string } }[] }
    ).items;
    expect(items.find((i) => i.user.firstName === 'Eva')?.method).toBe(
      'MANUAL',
    );
  });

  it('recepción busca clientes pero no puede cambiar roles', async () => {
    const res = await api()
      .get('/api/users?q=maria')
      .set(bearer(reception.accessToken))
      .expect(200);
    expect((res.body as { total: number }).total).toBe(1);

    await api()
      .patch(`/api/users/${admin.user.id}`)
      .set(bearer(reception.accessToken))
      .send({ role: 'CLIENT' })
      .expect(403);
  });
});
