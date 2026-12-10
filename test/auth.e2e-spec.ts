import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

interface AuthBody {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: Record<string, unknown> & { id: string; email: string; role: string };
}

describe('Autenticación y usuarios (e2e)', () => {
  let app: INestApplication<App>;
  let conn: Connection;
  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  const client = {
    email: '  Ana.Perez@Correo.com ',
    password: 'Clave1234',
    firstName: 'Ana',
    lastName: 'Pérez',
    phone: '3001234567',
    acceptTerms: true,
  };
  let session: AuthBody;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    conn = moduleRef.get<Connection>(getConnectionToken());
    if (!conn.name.endsWith('_test')) {
      throw new Error(`Base de datos de pruebas inesperada: ${conn.name}`);
    }
    await conn.dropDatabase();
    await Promise.all(Object.values(conn.models).map((m) => m.syncIndexes()));

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init(); // aquí se crea el administrador inicial
  });

  afterAll(async () => {
    await conn.dropDatabase();
    await app.close();
  });

  it('GET /api/health responde sin token', async () => {
    const res = await api().get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  describe('registro', () => {
    it('crea un cliente, normaliza el correo y no expone secretos', async () => {
      const res = await api()
        .post('/api/auth/register')
        .send(client)
        .expect(201);
      session = res.body as AuthBody;
      expect(session.accessToken).toEqual(expect.any(String));
      expect(session.refreshToken).toEqual(expect.any(String));
      expect(session.expiresIn).toBe(900);
      expect(session.user).toMatchObject({
        email: 'ana.perez@correo.com',
        role: 'CLIENT',
        status: 'ACTIVE',
      });
      expect(session.user).not.toHaveProperty('passwordHash');
      expect(session.user).not.toHaveProperty('sessions');
    });

    it('rechaza correo repetido', async () => {
      const res = await api()
        .post('/api/auth/register')
        .send({ ...client, phone: '3009999999' })
        .expect(409);
      expect(res.body).toMatchObject({ code: 'EMAIL_IN_USE' });
    });

    it('rechaza teléfono repetido', async () => {
      const res = await api()
        .post('/api/auth/register')
        .send({ ...client, email: 'otra@correo.com' })
        .expect(409);
      expect(res.body).toMatchObject({ code: 'PHONE_IN_USE' });
    });

    it('valida contraseña, términos y campos extra', async () => {
      const res = await api()
        .post('/api/auth/register')
        .send({
          ...client,
          email: 'nuevo@correo.com',
          phone: '3007654321',
          password: 'solotexto',
          acceptTerms: false,
          role: 'ADMIN',
        })
        .expect(400);
      const body = res.body as { code: string; details: { field: string }[] };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details.map((d) => d.field)).toEqual(
        expect.arrayContaining(['password', 'acceptTerms', 'role']),
      );
    });
  });

  describe('inicio de sesión y perfil', () => {
    it('rechaza contraseña incorrecta', async () => {
      const res = await api()
        .post('/api/auth/login')
        .send({ email: client.email, password: 'Incorrecta1' })
        .expect(401);
      expect(res.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });

    it('inicia sesión con mayúsculas en el correo', async () => {
      const res = await api()
        .post('/api/auth/login')
        .send({ email: 'ANA.PEREZ@correo.com', password: client.password })
        .expect(200);
      session = res.body as AuthBody;
    });

    it('GET /api/users/me exige token', async () => {
      const res = await api().get('/api/users/me').expect(401);
      expect(res.body).toMatchObject({ code: 'UNAUTHORIZED' });
    });

    it('GET /api/users/me devuelve al usuario', async () => {
      const res = await api()
        .get('/api/users/me')
        .set(bearer(session.accessToken))
        .expect(200);
      expect(res.body).toMatchObject({ email: 'ana.perez@correo.com' });
    });

    it('PATCH /api/users/me/profile actualiza solo lo enviado', async () => {
      await api()
        .patch('/api/users/me/profile')
        .set(bearer(session.accessToken))
        .send({
          weightKg: 62.5,
          heightCm: 165,
          goal: 'HYPERTROPHY',
          injuries: ['KNEE'],
        })
        .expect(200);
      const res = await api()
        .patch('/api/users/me/profile')
        .set(bearer(session.accessToken))
        .send({ level: 'BEGINNER', daysPerWeek: 4 })
        .expect(200);
      expect((res.body as AuthBody['user']).profile).toMatchObject({
        weightKg: 62.5,
        heightCm: 165,
        goal: 'HYPERTROPHY',
        injuries: ['KNEE'],
        level: 'BEGINNER',
        daysPerWeek: 4,
      });
    });

    it('el perfil queda completo cuando tiene todos los datos del motor', async () => {
      const me = await api()
        .get('/api/users/me')
        .set(bearer(session.accessToken))
        .expect(200);
      expect(me.body).toMatchObject({ profileComplete: false });

      const res = await api()
        .patch('/api/users/me/profile')
        .set(bearer(session.accessToken))
        .send({
          birthDate: '1995-06-15',
          sex: 'F',
          weightKg: 62.5,
          heightCm: 165,
          level: 'BEGINNER',
          goal: 'HYPERTROPHY',
          injuries: [],
          daysPerWeek: 3,
          minutesPerSession: 60,
        })
        .expect(200);
      expect(res.body).toMatchObject({ profileComplete: true });
    });

    it('PATCH /api/users/me/profile rechaza edades fuera de rango', async () => {
      const year = new Date().getUTCFullYear();
      for (const birthDate of [
        `${year - 5}-01-01`,
        '1900-01-01',
        `${year + 1}-01-01`,
      ]) {
        const res = await api()
          .patch('/api/users/me/profile')
          .set(bearer(session.accessToken))
          .send({ birthDate })
          .expect(400);
        expect(res.body).toMatchObject({ code: 'INVALID_BIRTH_DATE' });
      }
    });

    it('PATCH /api/users/me/profile valida los valores', async () => {
      const res = await api()
        .patch('/api/users/me/profile')
        .set(bearer(session.accessToken))
        .send({ goal: 'VOLAR', weightKg: 5 })
        .expect(400);
      expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    });

    it('PATCH /api/users/me cambia solo lo enviado', async () => {
      const res = await api()
        .patch('/api/users/me')
        .set(bearer(session.accessToken))
        .send({ lastName: 'Pérez Gómez' })
        .expect(200);
      expect(res.body).toMatchObject({
        firstName: 'Ana',
        lastName: 'Pérez Gómez',
        phone: '3001234567',
      });
    });
  });

  describe('renovación y cierre de sesión', () => {
    it('rota el refresh token y detecta su reutilización', async () => {
      const first = session.refreshToken;
      const res = await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: first })
        .expect(200);
      const second = (res.body as AuthBody).refreshToken;
      expect(second).not.toBe(first);

      // Reusar el token viejo cierra todas las sesiones, incluida la nueva.
      const reused = await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: first })
        .expect(401);
      expect(reused.body).toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });
      await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: second })
        .expect(401);
    });

    it('logout invalida el refresh token del dispositivo', async () => {
      const login = await api()
        .post('/api/auth/login')
        .send({ email: client.email, password: client.password })
        .expect(200);
      session = login.body as AuthBody;
      await api()
        .post('/api/auth/logout')
        .send({ refreshToken: session.refreshToken })
        .expect(204);
      await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
    });

    it('rechaza un refresh token mal formado', async () => {
      await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: 'no-es-un-jwt' })
        .expect(400);
    });
  });

  describe('roles de administrador', () => {
    let admin: AuthBody;
    let clientToken: string;

    beforeAll(async () => {
      const a = await api()
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: 'AdminTest1234' })
        .expect(200);
      admin = a.body as AuthBody;
      const c = await api()
        .post('/api/auth/login')
        .send({ email: client.email, password: client.password })
        .expect(200);
      session = c.body as AuthBody;
      clientToken = session.accessToken;
    });

    it('el administrador inicial existe con rol ADMIN', () => {
      expect(admin.user.role).toBe('ADMIN');
    });

    it('un cliente no puede listar usuarios', async () => {
      const res = await api()
        .get('/api/users')
        .set(bearer(clientToken))
        .expect(403);
      expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('el administrador lista y busca usuarios', async () => {
      const res = await api()
        .get('/api/users?q=pérez&role=CLIENT')
        .set(bearer(admin.accessToken))
        .expect(200);
      const body = res.body as { total: number; items: { email: string }[] };
      expect(body.total).toBe(1);
      expect(body.items[0].email).toBe('ana.perez@correo.com');
    });

    it('valida el id', async () => {
      const res = await api()
        .get('/api/users/123')
        .set(bearer(admin.accessToken))
        .expect(400);
      expect(res.body).toMatchObject({ code: 'INVALID_ID' });
    });

    it('el administrador no puede cambiarse a sí mismo', async () => {
      const res = await api()
        .patch(`/api/users/${admin.user.id}`)
        .set(bearer(admin.accessToken))
        .send({ role: 'CLIENT' })
        .expect(400);
      expect(res.body).toMatchObject({ code: 'CANNOT_MODIFY_SELF' });
    });

    it('asigna el rol de recepción', async () => {
      const res = await api()
        .patch(`/api/users/${session.user.id}`)
        .set(bearer(admin.accessToken))
        .send({ role: 'RECEPTION' })
        .expect(200);
      expect(res.body).toMatchObject({ role: 'RECEPTION' });
    });

    it('bloquear una cuenta corta el acceso de inmediato', async () => {
      await api()
        .patch(`/api/users/${session.user.id}`)
        .set(bearer(admin.accessToken))
        .send({ status: 'BLOCKED' })
        .expect(200);

      const me = await api()
        .get('/api/users/me')
        .set(bearer(clientToken))
        .expect(403);
      expect(me.body).toMatchObject({ code: 'ACCOUNT_BLOCKED' });
      await api()
        .post('/api/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(403);
      const login = await api()
        .post('/api/auth/login')
        .send({ email: client.email, password: client.password })
        .expect(403);
      expect(login.body).toMatchObject({ code: 'ACCOUNT_BLOCKED' });
    });
  });
});
