import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { MuscleGroup } from '../../common/enums';
import { appError, isDuplicateKeyError } from '../../common/errors';
import { definedOnly, normalizeText, slugify } from '../../common/utils';
import { CreateExerciseDto, UpdateExerciseDto } from './dto/edit-exercise.dto';
import {
  ExerciseDetailDto,
  ExerciseSummaryDto,
  GroupCountDto,
  ListExercisesQueryDto,
  MuscleDto,
  SetAnimationDto,
  toMuscleDto,
  toMuscleRef,
} from './dto/exercise.dto';
import { MediaService } from '../media/media.service';
import { Exercise, ExerciseDocument } from './schemas/exercise.schema';
import { Muscle, MuscleDocument } from './schemas/muscle.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OBJECT_ID = /^[a-f\d]{24}$/i;

type Populated = Omit<
  ExerciseDocument,
  'primaryMuscles' | 'secondaryMuscles'
> & {
  primaryMuscles: MuscleDocument[];
  secondaryMuscles: MuscleDocument[];
};

@Injectable()
export class ExercisesService {
  constructor(
    @InjectModel(Exercise.name) private readonly exercises: Model<Exercise>,
    @InjectModel(Muscle.name) private readonly muscles: Model<Muscle>,
    private readonly media: MediaService,
  ) {}

  async create(dto: CreateExerciseDto): Promise<ExerciseDetailDto> {
    await this.assertMusclesExist([
      ...dto.primaryMuscles,
      ...(dto.secondaryMuscles ?? []),
    ]);
    if (await this.exercises.exists({ slug: slugify(dto.name) })) {
      throw appError(
        HttpStatus.CONFLICT,
        'EXERCISE_EXISTS',
        'Ya existe un ejercicio con ese nombre',
      );
    }
    try {
      const created = await this.exercises.create(this.toData(dto));
      return this.get(created._id.toString(), true);
    } catch (error) {
      throw this.mapDuplicate(error);
    }
  }

  /**
   * Edita un ejercicio. Si cambia el nombre, el slug se conserva para no romper
   * los enlaces ni la animación ya subida.
   */
  async update(id: string, dto: UpdateExerciseDto): Promise<ExerciseDetailDto> {
    const exercise = await this.exercises.findById(id).exec();
    if (!exercise) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'EXERCISE_NOT_FOUND',
        'Ejercicio no encontrado',
      );
    }
    await this.assertMusclesExist([
      ...(dto.primaryMuscles ?? []),
      ...(dto.secondaryMuscles ?? []),
    ]);
    exercise.set(this.toData(definedOnly(dto)));
    await exercise.save(); // save (y no updateOne) para recalcular el texto de búsqueda
    return this.get(id, true);
  }

  private toData(dto: Partial<CreateExerciseDto>): Partial<Exercise> {
    const toIds = (ids?: string[]) => ids?.map((m) => new Types.ObjectId(m));
    return definedOnly({
      ...dto,
      primaryMuscles: toIds(dto.primaryMuscles),
      secondaryMuscles: toIds(dto.secondaryMuscles),
    });
  }

  private async assertMusclesExist(ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    if (!unique.length) return;
    const found = await this.muscles.countDocuments({ _id: { $in: unique } });
    if (found !== unique.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'MUSCLE_NOT_FOUND',
        'Alguno de los músculos no existe',
      );
    }
  }

  private mapDuplicate(error: unknown): unknown {
    return isDuplicateKeyError(error)
      ? appError(
          HttpStatus.CONFLICT,
          'EXERCISE_EXISTS',
          'Ya existe un ejercicio con ese nombre',
        )
      : error;
  }

  /** Asocia la animación ya subida a Cloudinary (en la carpeta de ejercicios). */
  async setAnimation(
    id: string,
    dto: SetAnimationDto,
  ): Promise<ExerciseDetailDto> {
    this.media.assertConfigured();
    if (!dto.publicId.startsWith(`${this.media.exerciseFolder}/`)) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'INVALID_MEDIA',
        'La animación debe estar en la carpeta de ejercicios de Cloudinary',
      );
    }
    await this.updateOrFail(id, {
      $set: {
        animation: { publicId: dto.publicId, durationSec: dto.durationSec },
      },
    });
    return this.get(id, true);
  }

  async clearAnimation(id: string): Promise<ExerciseDetailDto> {
    await this.updateOrFail(id, { $unset: { animation: 1 } });
    return this.get(id, true);
  }

  private async updateOrFail(id: string, update: Record<string, unknown>) {
    const res = await this.exercises.updateOne({ _id: id }, update);
    if (res.matchedCount === 0) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'EXERCISE_NOT_FOUND',
        'Ejercicio no encontrado',
      );
    }
  }

  async listMuscles(): Promise<MuscleDto[]> {
    const rows = await this.muscles.find().sort({ group: 1, name: 1 }).exec();
    return rows.map(toMuscleDto);
  }

  async getMuscle(idOrSlug: string): Promise<MuscleDto> {
    const muscle = await this.findMuscle(idOrSlug);
    if (!muscle) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'MUSCLE_NOT_FOUND',
        'Músculo no encontrado',
      );
    }
    return toMuscleDto(muscle);
  }

  /** Las 12 categorías, en orden fijo, con cuántos ejercicios tiene cada una. */
  async groups(includeInactive: boolean): Promise<GroupCountDto[]> {
    const rows = await this.exercises.aggregate<{
      _id: MuscleGroup;
      count: number;
    }>([
      { $match: includeInactive ? {} : { active: true } },
      { $group: { _id: '$muscleGroup', count: { $sum: 1 } } },
    ]);
    const counts = new Map(rows.map((r) => [r._id, r.count]));
    return Object.values(MuscleGroup).map((group) => ({
      group,
      count: counts.get(group) ?? 0,
    }));
  }

  async list(
    query: ListExercisesQueryDto,
    includeInactive: boolean,
  ): Promise<ExerciseSummaryDto[]> {
    const filter: QueryFilter<Exercise> = {};
    if (!includeInactive) filter.active = true;
    if (query.group) filter.muscleGroup = query.group;
    if (query.equipment) filter.equipment = query.equipment;
    if (query.difficulty) filter.difficulty = query.difficulty;
    if (query.q) {
      filter.searchText = new RegExp(escapeRegex(normalizeText(query.q)));
    }
    if (query.muscle) {
      const muscle = await this.findMuscle(query.muscle);
      if (!muscle) return [];
      filter.$or = [
        { primaryMuscles: muscle._id },
        { secondaryMuscles: muscle._id },
      ];
    }
    const rows = (await this.exercises
      .find(filter)
      .sort({ name: 1 })
      .populate(['primaryMuscles', 'secondaryMuscles'])
      .exec()) as unknown as Populated[];
    return rows.map((r) => this.toSummary(r));
  }

  async get(id: string, includeInactive: boolean): Promise<ExerciseDetailDto> {
    const row = (await this.exercises
      .findById(id)
      .populate(['primaryMuscles', 'secondaryMuscles'])
      .exec()) as unknown as Populated | null;
    if (!row || (!row.active && !includeInactive)) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'EXERCISE_NOT_FOUND',
        'Ejercicio no encontrado',
      );
    }
    return {
      ...this.toSummary(row),
      description: row.description,
      instructions: row.instructions,
      commonMistakes: row.commonMistakes,
      tips: row.tips,
      secondaryMuscles: row.secondaryMuscles.map(toMuscleRef),
      contraindications: row.contraindications,
    };
  }

  /** Resúmenes (con animación) de varios ejercicios, activos o no. */
  async summariesByIds(
    ids: string[],
  ): Promise<Map<string, ExerciseSummaryDto>> {
    const rows = (await this.exercises
      .find({ _id: { $in: ids } })
      .populate(['primaryMuscles', 'secondaryMuscles'])
      .exec()) as unknown as Populated[];
    return new Map(rows.map((r) => [r._id.toString(), this.toSummary(r)]));
  }

  private findMuscle(idOrSlug: string) {
    return OBJECT_ID.test(idOrSlug)
      ? this.muscles.findById(new Types.ObjectId(idOrSlug)).exec()
      : this.muscles.findOne({ slug: idOrSlug.toLowerCase() }).exec();
  }

  private toSummary(row: Populated): ExerciseSummaryDto {
    return {
      id: row._id.toString(),
      name: row.name,
      slug: row.slug,
      muscleGroup: row.muscleGroup,
      equipment: row.equipment,
      difficulty: row.difficulty,
      mode: row.mode,
      category: row.category,
      primaryMuscles: row.primaryMuscles.map(toMuscleRef),
      hasAnimation: !!row.animation?.publicId,
      animation: row.animation?.publicId
        ? {
            url: this.media.videoUrl(row.animation.publicId),
            thumbnailUrl: this.media.thumbnailUrl(row.animation.publicId),
            durationSec: row.animation.durationSec,
          }
        : undefined,
      active: row.active,
    };
  }
}
