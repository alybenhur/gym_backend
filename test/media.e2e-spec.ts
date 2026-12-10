import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { MuscleGroup } from '../src/common/enums';
import { Exercise } from '../src/modules/exercises/schemas/exercise.schema';
import { MediaService } from '../src/modules/media/media.service';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Detail {
  hasAnimation: boolean;
  animation?: { url?: string; thumbnailUrl?: string; durationSec?: number };
}

describe('Animaciones en Cloudinary (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let admin: AuthBody;
  let client: AuthBody;
  let exerciseId: string;
  const api = () => ctx.api();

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
          email: 'video@test.com',
          password: 'Clave1234',
          firstName: 'Vi',
          lastName: 'Deo',
          phone: '3500000000',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthBody;
    const exercises = ctx.conn.models.Exercise as Model<Exercise>;
    const squat = await exercises.create({
      name: 'Sentadilla',
      muscleGroup: MuscleGroup.QUADRICEPS,
    });
    exerciseId = squat._id.toString();
  });

  afterAll(() => ctx.close());

  it('firma la subida solo a la carpeta de ejercicios', async () => {
    const res = await api()
      .post('/api/media/exercise-animation/signature')
      .set(bearer(admin.accessToken))
      .expect(200);
    const sig = res.body as {
      cloudName: string;
      apiKey: string;
      timestamp: number;
      signature: string;
      folder: string;
      uploadUrl: string;
    };
    expect(sig).toMatchObject({
      cloudName: 'gym-test',
      apiKey: '123456789',
      folder: 'gymtest/exercises',
      uploadUrl: 'https://api.cloudinary.com/v1_1/gym-test/video/upload',
    });
    const expected = createHash('sha1')
      .update(
        `folder=gymtest/exercises&timestamp=${sig.timestamp}secreto-de-prueba`,
      )
      .digest('hex');
    expect(sig.signature).toBe(expected);
    expect(JSON.stringify(sig)).not.toContain('secreto-de-prueba');
  });

  it('solo el administrador puede pedir firmas y asociar videos', async () => {
    await api()
      .post('/api/media/exercise-animation/signature')
      .set(bearer(client.accessToken))
      .expect(403);
    await api()
      .put(`/api/exercises/${exerciseId}/animation`)
      .set(bearer(client.accessToken))
      .send({ publicId: 'gymtest/exercises/sentadilla' })
      .expect(403);
  });

  it('asocia la animación y entrega URLs optimizadas', async () => {
    await api()
      .put(`/api/exercises/${exerciseId}/animation`)
      .set(bearer(admin.accessToken))
      .send({ publicId: 'gymtest/exercises/sentadilla', durationSec: 4.5 })
      .expect(200);

    const detail = (
      await api()
        .get(`/api/exercises/${exerciseId}`)
        .set(bearer(client.accessToken))
        .expect(200)
    ).body as Detail;
    expect(detail.hasAnimation).toBe(true);
    expect(detail.animation).toEqual({
      url: 'https://res.cloudinary.com/gym-test/video/upload/q_auto/gymtest/exercises/sentadilla.mp4',
      thumbnailUrl:
        'https://res.cloudinary.com/gym-test/video/upload/so_1,w_480,h_480,c_fill,q_auto/gymtest/exercises/sentadilla.jpg',
      durationSec: 4.5,
    });
  });

  it('rechaza videos fuera de la carpeta o con nombres raros', async () => {
    const res = await api()
      .put(`/api/exercises/${exerciseId}/animation`)
      .set(bearer(admin.accessToken))
      .send({ publicId: 'otra-carpeta/video' })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'INVALID_MEDIA' });
    await api()
      .put(`/api/exercises/${exerciseId}/animation`)
      .set(bearer(admin.accessToken))
      .send({ publicId: 'gymtest/exercises/../../x.mp4?a=1' })
      .expect(400);
  });

  it('quita la animación', async () => {
    const res = await api()
      .delete(`/api/exercises/${exerciseId}/animation`)
      .set(bearer(admin.accessToken))
      .expect(200);
    expect(res.body).toMatchObject({ hasAnimation: false });
    expect((res.body as Detail).animation).toBeUndefined();
  });

  it('sin credenciales, la firma responde que no está configurado', () => {
    const media = new MediaService({
      // Sin ninguna variable: ConfigService también leería el entorno de las pruebas.
      get: () => undefined,
    } as unknown as ConfigService);
    expect(media.isConfigured).toBe(false);
    expect(() => media.signVideoUpload()).toThrow(
      'Cloudinary no está configurado',
    );
  });
});
