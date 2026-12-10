import { Connection, Model } from 'mongoose';
import {
  Difficulty,
  Equipment,
  Injury,
  MuscleGroup,
} from '../src/common/enums';
import { Exercise as ExerciseSchema } from '../src/modules/exercises/schemas/exercise.schema';
import { Muscle as MuscleSchema } from '../src/modules/exercises/schemas/muscle.schema';
import { AuthBody, bearer, createTestApp } from './helpers';

interface Summary {
  id: string;
  name: string;
  slug: string;
  muscleGroup: string;
  primaryMuscles: { name: string; slug: string }[];
  hasAnimation: boolean;
}
interface Detail extends Summary {
  instructions: string[];
  secondaryMuscles: { name: string }[];
  contraindications: string[];
}

describe('Catálogo de ejercicios (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let conn: Connection;
  let admin: AuthBody;
  let client: AuthBody;
  const ids: Record<string, string> = {};
  const api = () => ctx.api();

  const get = async <T>(token: string, url: string, status = 200) =>
    (await api().get(url).set(bearer(token)).expect(status)).body as T;
  const names = (rows: Summary[]) => rows.map((r) => r.name);

  beforeAll(async () => {
    ctx = await createTestApp();
    conn = ctx.conn;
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
          email: 'cliente@catalogo.com',
          password: 'Clave1234',
          firstName: 'Cata',
          lastName: 'Logo',
          phone: '3400000000',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthBody;

    // Se usan los modelos (no la colección directa) para que se generen slug y texto de búsqueda.
    const Muscle = conn.models.Muscle as Model<MuscleSchema>;
    const Exercise = conn.models.Exercise as Model<ExerciseSchema>;
    const muscle = (
      name: string,
      group: MuscleGroup,
      functions: string[] = [],
    ) => Muscle.create({ name, group, functions });
    const quads = await muscle('Cuádriceps', MuscleGroup.QUADRICEPS, [
      'Extiende la rodilla',
    ]);
    const glutes = await muscle('Glúteo mayor', MuscleGroup.GLUTES);
    const pecs = await muscle('Pectoral mayor', MuscleGroup.CHEST);
    const triceps = await muscle('Tríceps braquial', MuscleGroup.TRICEPS);

    const fixtures: Partial<ExerciseSchema>[] = [
      {
        name: 'Sentadilla',
        muscleGroup: MuscleGroup.QUADRICEPS,
        primaryMuscles: [quads._id, glutes._id],
        equipment: [Equipment.BODYWEIGHT],
        difficulty: Difficulty.BEGINNER,
        instructions: [
          'Pies al ancho de los hombros',
          'Baja con la cadera atrás',
        ],
        contraindications: [Injury.KNEE],
        animation: { publicId: 'gym/ejercicios/sentadilla' },
      },
      {
        name: 'Prensa de piernas',
        muscleGroup: MuscleGroup.QUADRICEPS,
        primaryMuscles: [quads._id],
        equipment: [Equipment.MACHINE],
      },
      {
        name: 'Press de banca',
        muscleGroup: MuscleGroup.CHEST,
        primaryMuscles: [pecs._id],
        secondaryMuscles: [triceps._id],
        equipment: [Equipment.BARBELL, Equipment.BENCH],
        difficulty: Difficulty.INTERMEDIATE,
      },
      {
        name: 'Jalón al pecho',
        muscleGroup: MuscleGroup.BACK,
        equipment: [Equipment.CABLE],
      },
      {
        name: 'Fondos en paralelas',
        muscleGroup: MuscleGroup.TRICEPS,
        primaryMuscles: [triceps._id],
        equipment: [Equipment.BODYWEIGHT],
        active: false,
      },
    ];
    for (const data of fixtures) {
      const doc = await Exercise.create(data);
      ids[data.name!] = doc._id.toString();
    }
  });

  afterAll(() => ctx.close());

  it('categorías: las 12 en orden fijo con su conteo', async () => {
    const groups = await get<{ group: string; count: number }[]>(
      client.accessToken,
      '/api/exercises/groups',
    );
    expect(groups.map((g) => g.group)).toEqual([
      'CHEST',
      'BACK',
      'SHOULDERS',
      'BICEPS',
      'TRICEPS',
      'FOREARMS',
      'QUADRICEPS',
      'HAMSTRINGS',
      'GLUTES',
      'CALVES',
      'CORE',
      'CARDIO',
    ]);
    const count = Object.fromEntries(groups.map((g) => [g.group, g.count]));
    expect(count).toMatchObject({
      QUADRICEPS: 2,
      CHEST: 1,
      BACK: 1,
      TRICEPS: 0,
    });

    const all = await get<{ group: string; count: number }[]>(
      admin.accessToken,
      '/api/exercises/groups?includeInactive=true',
    );
    expect(all.find((g) => g.group === 'TRICEPS')?.count).toBe(1);
  });

  it('lista por categoría, ordenada por nombre, con su músculo principal', async () => {
    const rows = await get<Summary[]>(
      client.accessToken,
      '/api/exercises?group=QUADRICEPS',
    );
    expect(names(rows)).toEqual(['Prensa de piernas', 'Sentadilla']);
    const squat = rows.find((r) => r.name === 'Sentadilla')!;
    expect(squat.slug).toBe('sentadilla');
    expect(squat.hasAnimation).toBe(true);
    expect(squat.primaryMuscles.map((m) => m.slug)).toEqual([
      'cuadriceps',
      'gluteo-mayor',
    ]);
  });

  it('filtra por equipo y dificultad', async () => {
    expect(
      names(
        await get<Summary[]>(
          client.accessToken,
          '/api/exercises?equipment=MACHINE',
        ),
      ),
    ).toEqual(['Prensa de piernas']);
    expect(
      names(
        await get<Summary[]>(
          client.accessToken,
          '/api/exercises?difficulty=INTERMEDIATE',
        ),
      ),
    ).toEqual(['Press de banca']);
  });

  it('busca sin importar tildes ni mayúsculas', async () => {
    expect(
      names(await get<Summary[]>(client.accessToken, '/api/exercises?q=JALON')),
    ).toEqual(['Jalón al pecho']);
    expect(
      names(
        await get<Summary[]>(client.accessToken, '/api/exercises?q=press%20de'),
      ),
    ).toEqual(['Press de banca']);
  });

  it('filtra por músculo principal o secundario', async () => {
    expect(
      names(
        await get<Summary[]>(
          client.accessToken,
          '/api/exercises?muscle=triceps-braquial',
        ),
      ),
    ).toEqual(['Press de banca']);
    // El personal puede incluir los inactivos; el cliente no, aunque lo pida.
    expect(
      names(
        await get<Summary[]>(
          admin.accessToken,
          '/api/exercises?muscle=triceps-braquial&includeInactive=true',
        ),
      ),
    ).toEqual(['Fondos en paralelas', 'Press de banca']);
    expect(
      names(
        await get<Summary[]>(
          client.accessToken,
          '/api/exercises?muscle=triceps-braquial&includeInactive=true',
        ),
      ),
    ).toEqual(['Press de banca']);
    expect(
      await get<Summary[]>(
        client.accessToken,
        '/api/exercises?muscle=no-existe',
      ),
    ).toEqual([]);
  });

  it('detalle con instrucciones, músculos y contraindicaciones', async () => {
    const press = await get<Detail>(
      client.accessToken,
      `/api/exercises/${ids['Press de banca']}`,
    );
    expect(press.secondaryMuscles.map((m) => m.name)).toEqual([
      'Tríceps braquial',
    ]);
    const squat = await get<Detail>(
      client.accessToken,
      `/api/exercises/${ids['Sentadilla']}`,
    );
    expect(squat.instructions).toHaveLength(2);
    expect(squat.contraindications).toEqual(['KNEE']);
  });

  it('un ejercicio inactivo no se ve para clientes', async () => {
    await get(
      client.accessToken,
      `/api/exercises/${ids['Fondos en paralelas']}`,
      404,
    );
    await get(
      admin.accessToken,
      `/api/exercises/${ids['Fondos en paralelas']}`,
      200,
    );
  });

  it('músculos: lista y detalle por slug', async () => {
    const muscles = await get<{ slug: string }[]>(
      client.accessToken,
      '/api/muscles',
    );
    expect(muscles).toHaveLength(4);
    const quads = await get<{ name: string; functions: string[] }>(
      client.accessToken,
      '/api/muscles/cuadriceps',
    );
    expect(quads).toMatchObject({
      name: 'Cuádriceps',
      functions: ['Extiende la rodilla'],
    });
    await get(client.accessToken, '/api/muscles/no-existe', 404);
  });

  it('valida los filtros y pide sesión', async () => {
    await get(client.accessToken, '/api/exercises?group=PIERNAS', 400);
    await get(client.accessToken, '/api/exercises/123', 400);
    await api().get('/api/exercises/groups').expect(401);
  });
});
