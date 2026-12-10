import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { appError } from '../../common/errors';
import {
  Exercise,
  ExerciseDocument,
} from '../exercises/schemas/exercise.schema';
import { isProfileComplete } from '../users/dto/user-response.dto';
import { UsersService } from '../users/users.service';
import {
  ageOn,
  bmiOf,
  ExerciseOverride,
  prescribe,
  ProfileInput,
} from './prescription.engine';
import {
  PreviewRoutineDto,
  ProfileSnapshot,
  RoutineItemDto,
  RoutinePreviewResponse,
  RulesResponse,
} from './prescription.dto';
import {
  DEFAULT_RULES,
  PrescriptionRules,
  validateRules,
} from './prescription.rules';
import {
  PrescriptionRulesDoc,
  PrescriptionRulesDocument,
} from './prescription-rules.schema';

const RULES_ID = 'default';

@Injectable()
export class PrescriptionService {
  constructor(
    @InjectModel(PrescriptionRulesDoc.name)
    private readonly rulesModel: Model<PrescriptionRulesDocument>,
    @InjectModel(Exercise.name)
    private readonly exerciseModel: Model<ExerciseDocument>,
    private readonly users: UsersService,
  ) {}

  async getRules(): Promise<RulesResponse> {
    const doc = await this.rulesModel.findById(RULES_ID).lean().exec();
    return doc
      ? { rules: doc.rules, isDefault: false, updatedAt: doc.updatedAt }
      : { rules: structuredClone(DEFAULT_RULES), isDefault: true };
  }

  async updateRules(input: unknown, adminId: string): Promise<RulesResponse> {
    const errors = validateRules(input);
    if (errors.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Las reglas no son válidas',
        errors,
      );
    }
    // Solo se guardan las claves conocidas (sin campos extra del cliente).
    const rules = pick(input as PrescriptionRules);
    const doc = await this.rulesModel
      .findByIdAndUpdate(
        RULES_ID,
        { rules, updatedBy: new Types.ObjectId(adminId) },
        { upsert: true, returnDocument: 'after', lean: true },
      )
      .exec();
    if (!doc) return this.getRules();
    return { rules: doc.rules, isDefault: false, updatedAt: doc.updatedAt };
  }

  /** Vuelve a las reglas de fábrica. */
  async resetRules(): Promise<RulesResponse> {
    await this.rulesModel.deleteOne({ _id: RULES_ID }).exec();
    return this.getRules();
  }

  /** Vista previa desde el cuerpo de la petición: `items` o `exerciseIds`. */
  previewItems(
    userId: string,
    dto: PreviewRoutineDto,
  ): Promise<RoutinePreviewResponse> {
    const items: RoutineItemDto[] | undefined =
      dto.items ?? dto.exerciseIds?.map((exerciseId) => ({ exerciseId }));
    if (!items?.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Envía los ejercicios de la rutina',
      );
    }
    const ids = items.map((i) => i.exerciseId);
    if (new Set(ids).size !== ids.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'DUPLICATE_EXERCISE',
        'Un ejercicio aparece dos veces en la rutina',
      );
    }
    for (const i of items) {
      const r = i.override?.repsRange;
      if (r && r[0] > r[1]) {
        throw appError(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'En las repeticiones, el mínimo no puede ser mayor que el máximo',
        );
      }
    }
    return this.compute(
      userId,
      items.map((i) => ({
        exerciseId: i.exerciseId,
        override: i.override?.repsRange
          ? {
              ...i.override,
              repsRange: [i.override.repsRange[0], i.override.repsRange[1]],
            }
          : (i.override as ExerciseOverride | undefined),
      })),
    );
  }

  /** Calcula la rutina sin guardarla. */
  preview(
    userId: string,
    exerciseIds: string[],
    today = new Date(),
  ): Promise<RoutinePreviewResponse> {
    return this.compute(
      userId,
      exerciseIds.map((exerciseId) => ({ exerciseId })),
      today,
    );
  }

  /**
   * Prescripción para el cliente con su perfil actual, las reglas vigentes y
   * sus ajustes manuales. Los ejercicios deben existir y estar activos.
   */
  async compute(
    userId: string,
    items: { exerciseId: string; override?: ExerciseOverride }[],
    today = new Date(),
  ): Promise<RoutinePreviewResponse> {
    const profile = await this.profileOf(userId, today);
    const ids = items.map((i) => i.exerciseId);
    const found = await this.exerciseModel
      .find({ _id: { $in: ids }, active: true })
      .lean()
      .exec();
    const byId = new Map(found.map((e) => [e._id.toString(), e]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'EXERCISE_NOT_FOUND',
        'Algún ejercicio no existe o ya no está disponible',
        missing,
      );
    }
    const { rules } = await this.getRules();
    const result = prescribe(
      profile,
      items.map(({ exerciseId, override }) => {
        const e = byId.get(exerciseId)!;
        return {
          id: exerciseId,
          name: e.name,
          slug: e.slug,
          mode: e.mode,
          category: e.category,
          contraindications: e.contraindications ?? [],
          override,
        };
      }),
      rules,
    );
    return { ...result, profile: snapshotOf(profile) };
  }

  /** Datos del perfil que usa el motor; exige el perfil completo. */
  async profileOf(userId: string, today = new Date()): Promise<ProfileInput> {
    const user = await this.users.findById(userId);
    const p = user?.profile;
    if (!user || !p || !isProfileComplete(p)) {
      throw appError(
        HttpStatus.CONFLICT,
        'PROFILE_INCOMPLETE',
        'Completa tu perfil físico para calcular la rutina',
      );
    }
    return {
      age: ageOn(p.birthDate!, today),
      bmi: bmiOf(p.weightKg!, p.heightCm!),
      level: p.level!,
      goal: p.goal!,
      injuries: p.injuries ?? [],
      minutesPerSession: p.minutesPerSession!,
    };
  }
}

export function snapshotOf(profile: ProfileInput): ProfileSnapshot {
  return {
    age: profile.age,
    bmi: profile.bmi,
    level: profile.level,
    goal: profile.goal,
    minutesPerSession: profile.minutesPerSession,
  };
}

function pick(r: PrescriptionRules): PrescriptionRules {
  const keys = Object.keys(DEFAULT_RULES) as (keyof PrescriptionRules)[];
  return Object.fromEntries(
    keys.map((k) => [k, r[k]]),
  ) as unknown as PrescriptionRules;
}
