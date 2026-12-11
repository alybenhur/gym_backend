import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { appError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import { UsersService } from '../users/users.service';
import { ExercisesService } from '../exercises/exercises.service';
import { Routine, RoutineDocument } from '../routines/schemas/routine.schema';
import {
  CreateWorkoutDto,
  ListWorkoutsQueryDto,
  WorkoutResponseDto,
  WorkoutStatsDto,
} from './dto/workout.dto';
import { Workout, WorkoutDocument } from './schemas/workout.schema';

/** Duración máxima creíble de una sesión. */
const MAX_SESSION_MIN = 6 * 60;

@Injectable()
export class WorkoutsService {
  constructor(
    @InjectModel(Workout.name)
    private readonly workouts: Model<WorkoutDocument>,
    @InjectModel(Routine.name)
    private readonly routines: Model<RoutineDocument>,
    private readonly exercises: ExercisesService,
    private readonly users: UsersService,
    private readonly time: TimeService,
  ) {}

  async create(
    userId: string,
    dto: CreateWorkoutDto,
    now = new Date(),
  ): Promise<WorkoutResponseDto> {
    const startedAt = new Date(dto.startedAt);
    const finishedAt = new Date(dto.finishedAt);
    const minutes = (finishedAt.getTime() - startedAt.getTime()) / 60_000;
    if (
      minutes < 0 ||
      minutes > MAX_SESSION_MIN ||
      finishedAt.getTime() > now.getTime() + 5 * 60_000
    ) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'INVALID_DATES',
        'Las horas de inicio y fin del entrenamiento no son válidas',
      );
    }

    let routineName: string | undefined;
    if (dto.routineId) {
      const routine = await this.routines.findById(dto.routineId).exec();
      if (!routine || routine.userId.toString() !== userId) {
        throw appError(
          HttpStatus.NOT_FOUND,
          'ROUTINE_NOT_FOUND',
          'Rutina no encontrada',
        );
      }
      routineName = routine.name;
    }

    const ids = dto.entries.map((e) => e.exerciseId);
    const summaries = await this.exercises.summariesByIds(ids);
    const missing = ids.filter((id) => !summaries.has(id));
    if (missing.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'EXERCISE_NOT_FOUND',
        'Algún ejercicio no existe',
        missing,
      );
    }

    const sets = dto.entries.flatMap((e) => e.sets);
    const doc = await this.workouts.create({
      userId: new Types.ObjectId(userId),
      routineId: dto.routineId ? new Types.ObjectId(dto.routineId) : undefined,
      routineName,
      startedAt,
      finishedAt,
      durationMin: Math.max(1, Math.round(minutes)),
      perceivedEffort: dto.perceivedEffort,
      entries: dto.entries.map((e) => ({
        exerciseId: new Types.ObjectId(e.exerciseId),
        exerciseName: summaries.get(e.exerciseId)!.name,
        sets: e.sets,
      })),
      completedSets: sets.filter((s) => s.done).length,
      totalSets: sets.length,
      notes: dto.notes || undefined,
    });
    return toResponse(doc);
  }

  async list(
    userId: string,
    query: ListWorkoutsQueryDto,
  ): Promise<WorkoutResponseDto[]> {
    const rows = await this.workouts
      .find({
        userId: new Types.ObjectId(userId),
        ...(query.routineId
          ? { routineId: new Types.ObjectId(query.routineId) }
          : {}),
        ...(query.before
          ? { finishedAt: { $lt: new Date(query.before) } }
          : {}),
      })
      .sort({ finishedAt: -1 })
      .limit(query.limit)
      .exec();
    return rows.map(toResponse);
  }

  /** Resumen por semanas (hora del gimnasio), del mes y total. */
  async stats(
    userId: string,
    weeks: number,
    now = new Date(),
  ): Promise<WorkoutStatsDto> {
    const uid = new Types.ObjectId(userId);
    const thisWeekStart = this.time.startOfWeek(now);
    const starts = Array.from({ length: weeks }, (_, i) =>
      this.time.addDays(thisWeekStart, -7 * (weeks - 1 - i)),
    );
    const monthStart = this.time.startOfMonth(now);
    const from = starts[0] < monthStart ? starts[0] : monthStart;

    const [recent, totals, user] = await Promise.all([
      this.workouts
        .find({ userId: uid, finishedAt: { $gte: from } })
        .select({ finishedAt: 1, durationMin: 1, completedSets: 1 })
        .lean()
        .exec(),
      this.workouts
        .aggregate<{ sessions: number; minutes: number }>([
          { $match: { userId: uid } },
          {
            $group: {
              _id: null,
              sessions: { $sum: 1 },
              minutes: { $sum: '$durationMin' },
            },
          },
        ])
        .exec(),
      this.users.findById(userId),
    ]);

    const weekStats = starts.map((start, i) => {
      const end = i + 1 < starts.length ? starts[i + 1] : null;
      const inWeek = recent.filter(
        (w) => w.finishedAt >= start && (!end || w.finishedAt < end),
      );
      return {
        start: this.time.dateKey(start),
        sessions: inWeek.length,
        minutes: inWeek.reduce((m, w) => m + w.durationMin, 0),
      };
    });
    const month = recent.filter((w) => w.finishedAt >= monthStart);
    return {
      weeks: weekStats,
      thisWeek: {
        sessions: weekStats[weekStats.length - 1].sessions,
        goal: user?.profile?.daysPerWeek ?? null,
      },
      thisMonth: {
        sessions: month.length,
        minutes: month.reduce((m, w) => m + w.durationMin, 0),
        completedSets: month.reduce((m, w) => m + w.completedSets, 0),
      },
      total: {
        sessions: totals[0]?.sessions ?? 0,
        minutes: totals[0]?.minutes ?? 0,
      },
    };
  }

  /** Último entrenamiento de una rutina (para precargar pesos y repeticiones). */
  async last(
    userId: string,
    routineId: string,
  ): Promise<WorkoutResponseDto | null> {
    const doc = await this.workouts
      .findOne({
        userId: new Types.ObjectId(userId),
        routineId: new Types.ObjectId(routineId),
      })
      .sort({ finishedAt: -1 })
      .exec();
    return doc ? toResponse(doc) : null;
  }
}

function toResponse(doc: WorkoutDocument): WorkoutResponseDto {
  return {
    id: doc._id.toString(),
    routineId: doc.routineId?.toString(),
    routineName: doc.routineName,
    startedAt: doc.startedAt,
    finishedAt: doc.finishedAt,
    durationMin: doc.durationMin,
    perceivedEffort: doc.perceivedEffort,
    completedSets: doc.completedSets,
    totalSets: doc.totalSets,
    notes: doc.notes,
    entries: doc.entries.map((e) => ({
      exerciseId: e.exerciseId.toString(),
      exerciseName: e.exerciseName,
      sets: e.sets.map((s) => ({
        reps: s.reps ?? undefined,
        weightKg: s.weightKg ?? undefined,
        durationSec: s.durationSec ?? undefined,
        done: s.done,
      })),
    })),
  };
}
