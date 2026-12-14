import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Level } from '../../common/enums';
import { appError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import {
  BodyMeasurement,
  BodyMeasurementDocument,
} from '../measurements/schemas/body-measurement.schema';
import { Routine, RoutineDocument } from '../routines/schemas/routine.schema';
import {
  Exercise,
  ExerciseDocument,
} from '../exercises/schemas/exercise.schema';
import { Muscle, MuscleDocument } from '../exercises/schemas/muscle.schema';
import { RoutinesService } from '../routines/routines.service';
import { UsersService } from '../users/users.service';
import { Workout, WorkoutDocument } from '../workouts/schemas/workout.schema';
import { WorkoutsService } from '../workouts/workouts.service';
import { addDaysKey, buildReport, CycleReport } from './cycle.report';
import {
  buildSuggestions,
  CatalogItem,
  Suggestion,
  SuggestionRoutine,
} from './cycle.suggestions';
import {
  CloseCycleDto,
  CreateCycleDto,
  CycleDetailDto,
  CycleSummaryDto,
  MAX_CYCLES,
} from './dto/cycle.dto';
import {
  TrainingCycle,
  TrainingCycleDocument,
} from './schemas/training-cycle.schema';

/** Hasta cuántos días atrás puede empezar un ciclo. */
const MAX_BACKDATE_DAYS = 28;
/** Una medición hasta 14 días antes del inicio sirve como punto de partida. */
const BASELINE_DAYS = 14;

@Injectable()
export class CyclesService {
  constructor(
    @InjectModel(TrainingCycle.name)
    private readonly cycles: Model<TrainingCycleDocument>,
    @InjectModel(Routine.name)
    private readonly routines: Model<RoutineDocument>,
    @InjectModel(Workout.name)
    private readonly workouts: Model<WorkoutDocument>,
    @InjectModel(BodyMeasurement.name)
    private readonly measurements: Model<BodyMeasurementDocument>,
    @InjectModel(Exercise.name)
    private readonly exercises: Model<ExerciseDocument>,
    @InjectModel(Muscle.name)
    private readonly muscles: Model<MuscleDocument>,
    private readonly workoutsService: WorkoutsService,
    private readonly routinesService: RoutinesService,
    private readonly users: UsersService,
    private readonly time: TimeService,
  ) {}

  /** Ciclos del cliente, del más reciente al más antiguo, con su resultado. */
  async list(userId: string): Promise<CycleSummaryDto[]> {
    const docs = await this.cycles
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ startDay: -1, createdAt: -1 })
      .exec();
    const out: CycleSummaryDto[] = [];
    for (const d of docs) out.push(this.summary(d, await this.report(d)));
    return out;
  }

  async get(userId: string, id: string): Promise<CycleDetailDto> {
    return this.detail(await this.findOwn(userId, id));
  }

  async create(userId: string, dto: CreateCycleDto): Promise<CycleDetailDto> {
    const uid = new Types.ObjectId(userId);
    const today = this.time.dateKey();
    const startDay = dto.startDay ?? today;
    if (
      !isRealDay(startDay) ||
      startDay > today ||
      startDay < addDaysKey(today, -MAX_BACKDATE_DAYS)
    ) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'INVALID_DAY',
        `El ciclo puede empezar hoy o hasta ${MAX_BACKDATE_DAYS} días atrás`,
      );
    }
    const weeks = dto.weeks ?? 8;

    // Solo un ciclo en curso. Uno que ya pasó su fecha final se cierra solo.
    const active = await this.cycles
      .findOne({ userId: uid, closedDay: { $exists: false } })
      .exec();
    if (active) {
      const end = addDaysKey(active.startDay, active.weeks * 7 - 1);
      if (end >= today) {
        throw appError(
          HttpStatus.CONFLICT,
          'CYCLE_ACTIVE',
          'Ya tienes un ciclo en curso; ciérralo para empezar otro',
        );
      }
      active.closedDay = end;
      await active.save();
    }
    if (
      (await this.cycles.countDocuments({ userId: uid }).exec()) >= MAX_CYCLES
    ) {
      throw appError(
        HttpStatus.CONFLICT,
        'CYCLE_LIMIT',
        `Puedes guardar hasta ${MAX_CYCLES} ciclos; borra alguno antiguo`,
      );
    }

    const ids = [...new Set(dto.routineIds)];
    const routines = await this.routines
      .find({ _id: { $in: ids }, userId: uid })
      .select({ name: 1 })
      .lean()
      .exec();
    if (routines.length !== ids.length) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'ROUTINE_NOT_FOUND',
        'Alguna rutina no existe o no es tuya',
      );
    }
    const byId = new Map(routines.map((r) => [r._id.toString(), r.name]));
    const user = await this.users.findById(userId);
    const doc = await this.cycles.create({
      userId: uid,
      name: dto.name,
      routineIds: ids.map((i) => new Types.ObjectId(i)),
      routineNames: ids.map((i) => byId.get(i)!),
      startDay,
      weeks,
      level: user?.profile?.level,
      goal: user?.profile?.goal,
      notes: dto.notes || undefined,
    });
    return this.detail(doc);
  }

  async close(
    userId: string,
    id: string,
    dto: CloseCycleDto,
  ): Promise<CycleDetailDto> {
    const doc = await this.findOwn(userId, id);
    if (doc.closedDay) {
      throw appError(
        HttpStatus.CONFLICT,
        'CYCLE_CLOSED',
        'Este ciclo ya está cerrado',
      );
    }
    const today = this.time.dateKey();
    const end = addDaysKey(doc.startDay, doc.weeks * 7 - 1);
    doc.closedDay = today < end ? today : end;
    if (dto.notes !== undefined) doc.notes = dto.notes || undefined;
    await doc.save();
    return this.detail(doc);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.findOwn(userId, id);
    await this.cycles.deleteOne({ _id: id }).exec();
  }

  // ------------------------------------------------------------------ apoyo

  private async findOwn(
    userId: string,
    id: string,
  ): Promise<TrainingCycleDocument> {
    const doc = await this.cycles.findById(id).exec();
    if (!doc || doc.userId.toString() !== userId) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'CYCLE_NOT_FOUND',
        'Ciclo no encontrado',
      );
    }
    return doc;
  }

  /** Aplica a la rutina un ajuste propuesto (más series u otro ejercicio). */
  async applySuggestion(
    userId: string,
    id: string,
    suggestionId: string,
  ): Promise<CycleDetailDto> {
    const doc = await this.findOwn(userId, id);
    const report = await this.report(doc);
    const s = (await this.suggestions(doc, report)).find(
      (x) => x.id === suggestionId,
    );
    const action = s?.action;
    if (!action || action.type === 'OPEN_TEMPLATES') {
      throw appError(
        HttpStatus.NOT_FOUND,
        'SUGGESTION_NOT_FOUND',
        'Esta sugerencia ya no aplica; vuelve a abrir el ciclo',
      );
    }
    await this.routinesService.adjustItem(
      userId,
      action.routineId,
      action.exerciseId,
      action.type === 'ADD_SET'
        ? { sets: action.toSets }
        : { replaceWith: action.replacementId },
    );
    doc.appliedSuggestions = [...(doc.appliedSuggestions ?? []), s.id];
    await doc.save();
    return this.detail(doc);
  }

  private async detail(doc: TrainingCycleDocument): Promise<CycleDetailDto> {
    const report = await this.report(doc);
    return {
      ...this.summary(doc, report),
      routineIds: doc.routineIds.map((r) => r.toString()),
      closedDay: doc.closedDay,
      notes: doc.notes,
      report,
      suggestions: await this.suggestions(doc, report),
      appliedSuggestions: doc.appliedSuggestions ?? [],
    };
  }

  private async suggestions(
    doc: TrainingCycleDocument,
    report: CycleReport,
  ): Promise<Suggestion[]> {
    const routines = await this.routines
      .find({ _id: { $in: doc.routineIds }, userId: doc.userId })
      .lean()
      .exec();
    const profile = (await this.users.findById(doc.userId.toString()))?.profile;
    const level = doc.level ?? profile?.level ?? Level.BEGINNER;
    const order = doc.routineIds.map((r) => r.toString());
    const list: SuggestionRoutine[] = routines
      .sort(
        (a, b) =>
          order.indexOf(a._id.toString()) - order.indexOf(b._id.toString()),
      )
      .map((r) => ({
        id: r._id.toString(),
        name: r.name,
        daysOfWeek: r.daysOfWeek ?? [],
        estimatedTotalMin: r.estimatedTotalMin ?? 0,
        items: r.items.map((i) => ({
          exerciseId: i.exerciseId.toString(),
          sets: i.prescription.sets,
          blocked: i.prescription.blocked,
        })),
      }));
    return buildSuggestions({
      report,
      level,
      goal: doc.goal ?? profile?.goal,
      injuries: profile?.injuries ?? [],
      daysPerWeek: profile?.daysPerWeek,
      minutesPerSession: profile?.minutesPerSession,
      routines: list,
      catalog: await this.catalog(),
      applied: doc.appliedSuggestions ?? [],
    });
  }

  /** Ejercicios activos con sus grupos musculares (para proponer cambios). */
  private async catalog(): Promise<Map<string, CatalogItem>> {
    const rows = await this.exercises.find({ active: true }).lean().exec();
    const muscles = await this.muscles.find().lean().exec();
    const groupOf = new Map(muscles.map((m) => [m._id.toString(), m.group]));
    const groups = (ids: Types.ObjectId[] = []) => [
      ...new Set(
        ids.map((id) => groupOf.get(id.toString())).filter((g) => !!g),
      ),
    ];
    return new Map(
      rows.map((r) => {
        const primaryGroups = groups(r.primaryMuscles);
        const item: CatalogItem = {
          id: r._id.toString(),
          name: r.name,
          muscleGroup: r.muscleGroup,
          mode: r.mode,
          category: r.category,
          difficulty: r.difficulty,
          contraindications: r.contraindications ?? [],
          primaryGroups,
          secondaryGroups: groups(r.secondaryMuscles).filter(
            (g) => !primaryGroups.includes(g),
          ),
          hasAnimation: !!r.animation?.publicId,
        };
        return [item.id, item];
      }),
    );
  }

  private summary(
    doc: TrainingCycleDocument,
    report: CycleReport,
  ): CycleSummaryDto {
    return {
      id: doc._id.toString(),
      name: doc.name,
      routineNames: doc.routineNames,
      startDay: doc.startDay,
      endDay: report.endDay,
      weeks: doc.weeks,
      status: doc.closedDay
        ? 'CLOSED'
        : report.finished
          ? 'FINISHED'
          : 'ACTIVE',
      weekNumber: report.weekNumber,
      adherencePct: report.adherence.pct,
      avgWeeklyPct: report.strength.avgWeeklyPct,
      expectedWeeklyPct: report.strength.expectedWeeklyPct,
      measureChanges: report.measurements.changes,
      verdict: report.verdict,
    };
  }

  /** Lee entrenamientos, fuerza y medidas del periodo y arma el informe. */
  private async report(doc: TrainingCycleDocument): Promise<CycleReport> {
    const userId = doc.userId.toString();
    const today = this.time.dateKey();
    const endDay = addDaysKey(doc.startDay, doc.weeks * 7 - 1);
    let lastDay = doc.closedDay ?? today;
    if (lastDay > endDay) lastDay = endDay;
    const from = this.time.startOfDay(noonOf(doc.startDay));
    const to = this.time.endOfDay(noonOf(lastDay));

    const routines = await this.routines
      .find({ _id: { $in: doc.routineIds }, userId: doc.userId })
      .select({ daysOfWeek: 1, items: 1 })
      .lean()
      .exec();
    const user = await this.users.findById(userId);
    const daysPlanned = routines.reduce(
      (s, r) => s + (r.daysOfWeek?.length ?? 0),
      0,
    );
    const plannedPerWeek =
      daysPlanned ||
      user?.profile?.daysPerWeek ||
      Math.max(1, doc.routineIds.length);

    const sessions = await this.workouts
      .countDocuments({
        userId: doc.userId,
        routineId: { $in: doc.routineIds },
        finishedAt: { $gte: from, $lte: to },
      })
      .exec();

    const exerciseIds = [
      ...new Set(
        routines.flatMap((r) => r.items.map((i) => i.exerciseId.toString())),
      ),
    ];
    const strength = await this.workoutsService.strengthBetween(
      userId,
      from,
      to,
      exerciseIds.length ? exerciseIds : undefined,
    );

    const rows = await this.measurements
      .find({
        userId: doc.userId,
        day: {
          $gte: addDaysKey(doc.startDay, -BASELINE_DAYS),
          $lte: lastDay,
        },
      })
      .sort({ day: 1 })
      .lean()
      .exec();
    // Punto de partida: la última medición antes del inicio (o la primera).
    const before = rows.filter((m) => m.day <= doc.startDay);
    const baseline = before.length ? before[before.length - 1] : rows[0];
    const measurements = baseline
      ? rows.filter((m) => m.day >= baseline.day)
      : [];

    return buildReport({
      startDay: doc.startDay,
      weeks: doc.weeks,
      lastDay,
      level: doc.level ?? user?.profile?.level ?? Level.BEGINNER,
      plannedPerWeek,
      sessions,
      strength,
      measurements: measurements as unknown as ({ day: string } & Record<
        string,
        number | string
      >)[],
    });
  }
}

const noonOf = (day: string) => new Date(`${day}T12:00:00Z`);

function isRealDay(day: string): boolean {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}
