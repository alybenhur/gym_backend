import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MuscleGroup } from '../../common/enums';
import { appError } from '../../common/errors';
import { ExercisesService } from '../exercises/exercises.service';
import type { ExercisePrescription } from '../prescription/prescription.engine';
import type { RoutinePreviewResponse } from '../prescription/prescription.dto';
import {
  PrescriptionService,
  snapshotOf,
} from '../prescription/prescription.service';
import {
  CreateRoutineDto,
  MAX_ROUTINES,
  RoutineDetailDto,
  RoutineItemDto,
  RoutineSummaryDto,
  UpdateRoutineDto,
} from './dto/routine.dto';
import { Routine, RoutineDocument } from './schemas/routine.schema';

@Injectable()
export class RoutinesService {
  constructor(
    @InjectModel(Routine.name)
    private readonly routines: Model<RoutineDocument>,
    private readonly prescription: PrescriptionService,
    private readonly exercises: ExercisesService,
  ) {}

  async list(userId: string): Promise<RoutineSummaryDto[]> {
    const rows = await this.routines
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ updatedAt: -1 })
      .exec();
    const ids = [
      ...new Set(
        rows.flatMap((r) => r.items.map((i) => i.exerciseId.toString())),
      ),
    ];
    const summaries = await this.exercises.summariesByIds(ids);
    return rows.map((r) => ({
      id: r._id.toString(),
      name: r.name,
      daysOfWeek: r.daysOfWeek,
      exerciseCount: r.items.length,
      estimatedTotalMin: r.estimatedTotalMin,
      fitsTime: r.fitsTime,
      thumbnails: r.items
        .map(
          (i) =>
            summaries.get(i.exerciseId.toString())?.animation?.thumbnailUrl,
        )
        .filter((u): u is string => !!u)
        .slice(0, 3),
      muscleGroups: [
        ...new Set(
          r.items
            .map((i) => summaries.get(i.exerciseId.toString())?.muscleGroup)
            .filter((g): g is MuscleGroup => !!g),
        ),
      ],
      updatedAt: r.updatedAt,
    }));
  }

  async get(userId: string, id: string): Promise<RoutineDetailDto> {
    return this.toDetail(await this.findOwn(userId, id));
  }

  async create(
    userId: string,
    dto: CreateRoutineDto,
  ): Promise<RoutineDetailDto> {
    const count = await this.routines
      .countDocuments({ userId: new Types.ObjectId(userId) })
      .exec();
    if (count >= MAX_ROUTINES) {
      throw appError(
        HttpStatus.CONFLICT,
        'ROUTINE_LIMIT',
        `Puedes tener hasta ${MAX_ROUTINES} rutinas; borra alguna para crear otra`,
      );
    }
    const result = await this.calculate(userId, dto.items);
    const doc = await this.routines.create({
      userId: new Types.ObjectId(userId),
      name: dto.name,
      daysOfWeek: sortDays(dto.daysOfWeek ?? []),
      notes: dto.notes || undefined,
      ...this.fromResult(dto.items, result),
    });
    return this.toDetail(doc);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateRoutineDto,
  ): Promise<RoutineDetailDto> {
    const doc = await this.findOwn(userId, id);
    if (dto.name !== undefined) doc.name = dto.name;
    if (dto.daysOfWeek !== undefined) doc.daysOfWeek = sortDays(dto.daysOfWeek);
    if (dto.notes !== undefined) doc.notes = dto.notes || undefined;
    // Cambiar ejercicios o ajustes vuelve a calcular la prescripción.
    if (dto.items !== undefined) {
      const result = await this.calculate(userId, dto.items);
      doc.set(this.fromResult(dto.items, result));
    }
    await doc.save();
    return this.toDetail(doc);
  }

  /** Recalcula con el perfil y las reglas actuales, conservando los ajustes. */
  async recalculate(userId: string, id: string): Promise<RoutineDetailDto> {
    const doc = await this.findOwn(userId, id);
    const items = doc.items.map((i) => ({
      exerciseId: i.exerciseId.toString(),
      override: plainOverride(i.override),
    }));
    const result = await this.calculate(userId, items);
    doc.set(this.fromResult(items, result));
    await doc.save();
    return this.toDetail(doc);
  }

  /**
   * Ajusta un ejercicio de la rutina: fija sus series o lo cambia por otro.
   * La prescripción se recalcula con el perfil y las reglas actuales.
   */
  async adjustItem(
    userId: string,
    id: string,
    exerciseId: string,
    change: { sets?: number; replaceWith?: string },
  ): Promise<RoutineDetailDto> {
    const doc = await this.findOwn(userId, id);
    const items: RoutineItemDto[] = doc.items.map((i) => ({
      exerciseId: i.exerciseId.toString(),
      override: plainOverride(i.override),
    }));
    const item = items.find((i) => i.exerciseId === exerciseId);
    if (!item) {
      throw appError(
        HttpStatus.CONFLICT,
        'ROUTINE_CHANGED',
        'La rutina ya no tiene ese ejercicio',
      );
    }
    if (change.replaceWith) {
      item.exerciseId = change.replaceWith;
      item.override = undefined;
    }
    if (change.sets) item.override = { ...item.override, sets: change.sets };
    const result = await this.calculate(userId, items);
    doc.set(this.fromResult(items, result));
    await doc.save();
    return this.toDetail(doc);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.findOwn(userId, id);
    await this.routines.deleteOne({ _id: id }).exec();
  }

  // ------------------------------------------------------------------ apoyo

  private async calculate(
    userId: string,
    items: RoutineItemDto[],
  ): Promise<RoutinePreviewResponse> {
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
    return this.prescription.compute(
      userId,
      items.map((i) => ({
        exerciseId: i.exerciseId,
        override: plainOverride(i.override),
      })),
    );
  }

  private fromResult(items: RoutineItemDto[], result: RoutinePreviewResponse) {
    return {
      items: items.map((i, idx) => ({
        exerciseId: new Types.ObjectId(i.exerciseId),
        override: plainOverride(i.override),
        prescription: toItemPrescription(result.exercises[idx]),
      })),
      warmupMin: result.warmupMin,
      estimatedTotalMin: result.estimatedTotalMin,
      availableMin: result.availableMin,
      fitsTime: result.fitsTime,
      adjustments: result.adjustments,
      profileSnapshot: result.profile,
      generatedAt: new Date(),
    };
  }

  private async findOwn(userId: string, id: string): Promise<RoutineDocument> {
    const doc = await this.routines.findById(id).exec();
    // Una rutina ajena responde igual que una inexistente.
    if (!doc || doc.userId.toString() !== userId) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'ROUTINE_NOT_FOUND',
        'Rutina no encontrada',
      );
    }
    return doc;
  }

  private async toDetail(doc: RoutineDocument): Promise<RoutineDetailDto> {
    const summaries = await this.exercises.summariesByIds(
      doc.items.map((i) => i.exerciseId.toString()),
    );
    return {
      id: doc._id.toString(),
      name: doc.name,
      daysOfWeek: doc.daysOfWeek,
      notes: doc.notes,
      items: doc.items.map((i) => {
        const p = i.prescription;
        return {
          exerciseId: i.exerciseId.toString(),
          exercise: summaries.get(i.exerciseId.toString()) ?? null,
          override: plainOverride(i.override),
          prescription: {
            sets: p.sets,
            repsRange: p.repsRange?.length ? p.repsRange : undefined,
            durationSec: p.durationSec,
            restSec: p.restSec,
            tempo: p.tempo,
            estimatedSec: p.estimatedSec,
            warnings: p.warnings,
            blocked: p.blocked,
            customized: p.customized,
          },
        };
      }),
      warmupMin: doc.warmupMin,
      estimatedTotalMin: doc.estimatedTotalMin,
      availableMin: doc.availableMin,
      fitsTime: doc.fitsTime,
      adjustments: doc.adjustments,
      profileSnapshot: {
        age: doc.profileSnapshot.age,
        bmi: doc.profileSnapshot.bmi,
        level: doc.profileSnapshot.level,
        goal: doc.profileSnapshot.goal,
        minutesPerSession: doc.profileSnapshot.minutesPerSession,
      },
      generatedAt: doc.generatedAt,
      outdated: await this.isOutdated(doc),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  /** El perfil del cliente o las reglas del motor cambiaron desde el cálculo. */
  private async isOutdated(doc: RoutineDocument): Promise<boolean> {
    const { updatedAt } = await this.prescription.getRules();
    if (updatedAt && updatedAt > doc.generatedAt) return true;
    try {
      const now = snapshotOf(
        await this.prescription.profileOf(doc.userId.toString()),
      );
      const then = doc.profileSnapshot;
      return (
        now.age !== then.age ||
        now.bmi !== then.bmi ||
        now.level !== then.level ||
        now.goal !== then.goal ||
        now.minutesPerSession !== then.minutesPerSession
      );
    } catch {
      return false; // sin perfil completo no se puede recalcular
    }
  }
}

function sortDays(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Quita claves vacías (Mongoose guarda subdocumentos con campos undefined). */
function plainOverride(o?: {
  sets?: number;
  repsRange?: [number, number] | number[];
  durationSec?: number;
  restSec?: number;
}) {
  if (!o) return undefined;
  const out: {
    sets?: number;
    repsRange?: [number, number];
    durationSec?: number;
    restSec?: number;
  } = {};
  if (o.sets != null) out.sets = o.sets;
  if (o.repsRange?.length === 2) {
    out.repsRange = [o.repsRange[0], o.repsRange[1]];
  }
  if (o.durationSec != null) out.durationSec = o.durationSec;
  if (o.restSec != null) out.restSec = o.restSec;
  return Object.keys(out).length ? out : undefined;
}

function toItemPrescription(p: ExercisePrescription) {
  return {
    sets: p.sets,
    repsRange: p.repsRange,
    durationSec: p.durationSec,
    restSec: p.restSec,
    tempo: p.tempo,
    estimatedSec: p.estimatedSec,
    warnings: p.warnings,
    blocked: p.blocked,
    customized: p.customized,
  };
}
