import { CatalogSeeder } from '../src/modules/exercises/catalog.seeder';
import { EXERCISES, MUSCLES } from '../src/modules/exercises/seed/catalog.seed';
import { AuthBody, bearer, createTestApp } from './helpers';

describe('Catálogo inicial (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let seeder: CatalogSeeder;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    seeder = ctx.app.get(CatalogSeeder);
    token = (
      (
        await ctx
          .api()
          .post('/api/auth/login')
          .send({ email: 'admin@test.local', password: 'AdminTest1234' })
          .expect(200)
      ).body as AuthBody
    ).accessToken;
  });

  afterAll(() => ctx.close());

  it('los datos son coherentes', () => {
    const slugs = new Set(MUSCLES.map((m) => m.slug));
    for (const e of EXERCISES) {
      for (const s of [...e.primary, ...(e.secondary ?? [])]) {
        expect(slugs.has(s)).toBe(true);
      }
      expect(e.primary.length).toBeGreaterThan(0);
      expect(e.instructions.length).toBeGreaterThanOrEqual(3);
      expect(e.mistakes.length).toBeGreaterThan(0);
    }
    expect(new Set(EXERCISES.map((e) => e.name)).size).toBe(EXERCISES.length);
  });

  it('carga todo una vez y no duplica al volver a ejecutarse', async () => {
    expect(await seeder.seed()).toEqual({
      muscles: MUSCLES.length,
      exercises: EXERCISES.length,
    });
    expect(await seeder.seed()).toEqual({ muscles: 0, exercises: 0 });
  });

  it('cada categoría tiene al menos dos ejercicios', async () => {
    const groups = (
      await ctx
        .api()
        .get('/api/exercises/groups')
        .set(bearer(token))
        .expect(200)
    ).body as { group: string; count: number }[];
    expect(groups).toHaveLength(12);
    for (const g of groups) expect(g.count).toBeGreaterThanOrEqual(2);
    expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(EXERCISES.length);
  });

  it('no pisa lo que el administrador haya cambiado', async () => {
    const exercises = ctx.conn.collection('exercises');
    await exercises.updateOne(
      { slug: 'plancha' },
      { $set: { instructions: ['Versión del entrenador'] } },
    );
    await seeder.seed();
    const plank = await exercises.findOne({ slug: 'plancha' });
    expect(plank?.instructions).toEqual(['Versión del entrenador']);
  });
});
