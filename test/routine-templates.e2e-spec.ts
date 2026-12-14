import { CatalogSeeder } from '../src/modules/exercises/catalog.seeder';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Preview {
  slug: string;
  recommended: boolean;
  routines: {
    name: string;
    daysOfWeek: number[];
    exercises: { slug: string; name: string }[];
    plan: { exercises: { sets: number; blocked: boolean }[] };
    skipped: string[];
  }[];
  weeklyVolume: { group: string; sets: number; status: string }[];
  volumeRange: number[];
}

describe('Plantillas de rutinas (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let ana: AuthBody;
  const api = () => ctx.api();

  const profile = {
    birthDate: '1995-01-01',
    sex: 'M',
    weightKg: 75,
    heightCm: 175,
    level: 'BEGINNER',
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

  const setProfile = (u: AuthBody, p: Record<string, unknown>) =>
    api()
      .patch('/api/users/me/profile')
      .set(bearer(u.accessToken))
      .send({ ...profile, ...p })
      .expect(200);

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.app.get(CatalogSeeder).seed();
    ana = await register('ana.plantillas@test.com', '3600000020');
  });

  afterAll(() => ctx.close());

  it('pide el perfil completo para calcular una plantilla', async () => {
    const res = await api()
      .get('/api/routine-templates/cuerpo-completo-3-dias')
      .set(bearer(ana.accessToken))
      .expect(409);
    expect((res.body as { code: string }).code).toBe('PROFILE_INCOMPLETE');
  });

  it('lista las plantillas con la recomendada primero', async () => {
    await setProfile(ana, {});
    const res = await api()
      .get('/api/routine-templates')
      .set(bearer(ana.accessToken))
      .expect(200);
    const list = res.body as { slug: string; recommended: boolean }[];
    expect(list).toHaveLength(5);
    expect(list[0]).toMatchObject({
      slug: 'cuerpo-completo-3-dias',
      recommended: true,
    });
    expect(list.filter((t) => t.recommended)).toHaveLength(1);
  });

  it('adapta los ejercicios al nivel y calcula el volumen semanal', async () => {
    const res = await api()
      .get('/api/routine-templates/cuerpo-completo-3-dias')
      .set(bearer(ana.accessToken))
      .expect(200);
    const p = res.body as Preview;
    expect(p.routines.map((r) => r.name)).toEqual([
      'Cuerpo completo A',
      'Cuerpo completo B',
      'Cuerpo completo C',
    ]);
    const slugs = p.routines.flatMap((r) => r.exercises.map((e) => e.slug));
    // Principiante: flexiones en vez de press de banca, prensa en vez de
    // sentadilla con barra.
    expect(slugs).toContain('flexiones-de-pecho');
    expect(slugs).not.toContain('press-de-banca-con-barra');
    expect(slugs).not.toContain('sentadilla-con-barra');
    expect(slugs).toContain('prensa-de-piernas');
    expect(p.volumeRange).toEqual([6, 12]);
    const chest = p.weeklyVolume.find((v) => v.group === 'CHEST');
    expect(chest?.sets).toBeGreaterThan(0);
    for (const r of p.routines) {
      expect(r.plan.exercises).toHaveLength(r.exercises.length);
    }
  });

  it('evita ejercicios que chocan con las lesiones', async () => {
    await setProfile(ana, { level: 'INTERMEDIATE', injuries: ['KNEE'] });
    const res = await api()
      .get('/api/routine-templates/torso-pierna-4-dias')
      .set(bearer(ana.accessToken))
      .expect(200);
    const p = res.body as Preview;
    const slugs = p.routines.flatMap((r) => r.exercises.map((e) => e.slug));
    for (const bad of [
      'sentadilla-con-barra',
      'prensa-de-piernas',
      'extension-de-piernas-en-maquina',
      'curl-femoral-acostado',
    ]) {
      expect(slugs).not.toContain(bad);
    }
    // El hueco de bisagra de cadera usa el peso muerto rumano (sin rodilla).
    expect(slugs).toContain('peso-muerto-rumano');
    expect(p.routines.some((r) => r.skipped.length > 0)).toBe(true);
    expect(p.volumeRange).toEqual([10, 20]);
  });

  it('agrega cardio para bajar grasa', async () => {
    await setProfile(ana, { goal: 'FAT_LOSS', injuries: [] });
    const res = await api()
      .get('/api/routine-templates/cuerpo-completo-2-dias')
      .set(bearer(ana.accessToken))
      .expect(200);
    const p = res.body as Preview;
    for (const r of p.routines) {
      expect(r.exercises.at(-1)?.slug).toBe('bicicleta-estatica');
    }
    expect(p.weeklyVolume.some((v) => v.group === 'CARDIO')).toBe(false);
  });

  it('aplica la plantilla creando una rutina por día', async () => {
    await setProfile(ana, { goal: 'HYPERTROPHY' });
    const res = await api()
      .post('/api/routine-templates/empuje-tiron-pierna-6-dias/apply')
      .set(bearer(ana.accessToken))
      .expect(201);
    expect((res.body as { ids: string[] }).ids).toHaveLength(3);
    const list = (
      await api().get('/api/routines').set(bearer(ana.accessToken)).expect(200)
    ).body as { name: string; daysOfWeek: number[] }[];
    expect(list.map((r) => [r.name, r.daysOfWeek])).toEqual(
      expect.arrayContaining([
        ['Empuje', [1, 4]],
        ['Tirón', [2, 5]],
        ['Pierna', [3, 6]],
      ]),
    );
  });

  it('respeta el límite de rutinas y las plantillas inexistentes', async () => {
    // Ya tiene 3; 2 plantillas de 5 días la llevarían a 13.
    await api()
      .post('/api/routine-templates/torso-pierna-empuje-tiron-5-dias/apply')
      .set(bearer(ana.accessToken))
      .expect(201);
    const res = await api()
      .post('/api/routine-templates/torso-pierna-empuje-tiron-5-dias/apply')
      .set(bearer(ana.accessToken))
      .expect(409);
    expect((res.body as { code: string }).code).toBe('ROUTINE_LIMIT');
    await api()
      .get('/api/routine-templates/no-existe')
      .set(bearer(ana.accessToken))
      .expect(404);
  });
});
