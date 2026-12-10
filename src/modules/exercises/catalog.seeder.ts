import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ExerciseMode } from '../../common/enums';
import { slugify } from '../../common/utils';
import { Exercise } from './schemas/exercise.schema';
import { Muscle } from './schemas/muscle.schema';
import { EXERCISES, MUSCLES } from './seed/catalog.seed';

/**
 * Carga el catálogo inicial al arrancar. Solo inserta lo que falta (por slug),
 * así que nunca pisa lo que el administrador haya editado y se puede volver a
 * ejecutar sin duplicar. Se desactiva con SEED_CATALOG=false.
 */
@Injectable()
export class CatalogSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(CatalogSeeder.name);

  constructor(
    @InjectModel(Muscle.name) private readonly muscles: Model<Muscle>,
    @InjectModel(Exercise.name) private readonly exercises: Model<Exercise>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get<boolean>('SEED_CATALOG', true)) return;
    const result = await this.seed();
    if (result.muscles || result.exercises) {
      this.logger.log(
        `Catálogo inicial: ${result.muscles} músculos y ${result.exercises} ejercicios agregados`,
      );
    }
  }

  async seed(): Promise<{ muscles: number; exercises: number }> {
    let addedMuscles = 0;
    for (const m of MUSCLES) {
      const res = await this.muscles.updateOne(
        { slug: m.slug },
        { $setOnInsert: { ...m } },
        { upsert: true },
      );
      addedMuscles += res.upsertedCount;
    }

    const ids = new Map<string, Types.ObjectId>(
      (await this.muscles.find({}, { slug: 1 }).exec()).map((m) => [
        m.slug,
        m._id,
      ]),
    );
    const ref = (slugs: string[] = []) =>
      slugs.map((s) => {
        const id = ids.get(s);
        if (!id) throw new Error(`Músculo inexistente en el catálogo: ${s}`);
        return id;
      });

    const existing = new Set(
      (await this.exercises.find({}, { slug: 1 }).exec()).map((e) => e.slug),
    );
    let addedExercises = 0;
    for (const e of EXERCISES) {
      if (existing.has(slugify(e.name))) continue;
      await this.exercises.create({
        name: e.name,
        muscleGroup: e.group,
        primaryMuscles: ref(e.primary),
        secondaryMuscles: ref(e.secondary),
        equipment: e.equipment,
        difficulty: e.difficulty,
        mode: e.mode ?? ExerciseMode.REPS,
        category: e.category,
        instructions: e.instructions,
        commonMistakes: e.mistakes,
        tips: e.tips ?? [],
        contraindications: e.contraindications ?? [],
      });
      addedExercises++;
    }
    return { muscles: addedMuscles, exercises: addedExercises };
  }
}
