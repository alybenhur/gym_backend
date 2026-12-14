import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Difficulty,
  ExerciseCategory,
  Goal,
  Injury,
  Level,
  MuscleGroup,
} from '../../../common/enums';
import { appError } from '../../../common/errors';
import type { ExerciseSummaryDto } from '../../exercises/dto/exercise.dto';
import { ExercisesService } from '../../exercises/exercises.service';
import {
  Exercise,
  ExerciseDocument,
} from '../../exercises/schemas/exercise.schema';
import { Muscle, MuscleDocument } from '../../exercises/schemas/muscle.schema';
import type { RoutinePreviewResponse } from '../../prescription/prescription.dto';
import { PrescriptionService } from '../../prescription/prescription.service';
import { UsersService } from '../../users/users.service';
import { MAX_ROUTINES } from '../dto/routine.dto';
import { RoutinesService } from '../routines.service';
import { Routine, RoutineDocument } from '../schemas/routine.schema';
import {
  CARDIO_SLOT,
  ROUTINE_TEMPLATES,
  RoutineTemplate,
  Slot,
  templateForDays,
  templateSlugs,
} from './routine-templates.data';

/** Dificultades que se proponen según el nivel del cliente. */
const ALLOWED: Record<Level, Difficulty[]> = {
  [Level.BEGINNER]: [Difficulty.BEGINNER],
  [Level.INTERMEDIATE]: [Difficulty.BEGINNER, Difficulty.INTERMEDIATE],
  [Level.ADVANCED]: [
    Difficulty.BEGINNER,
    Difficulty.INTERMEDIATE,
    Difficulty.ADVANCED,
  ],
};

/**
 * Series efectivas por grupo muscular a la semana que se consideran el rango
 * de referencia. Para principiantes, menos volumen ya produce resultados.
 */
export const VOLUME_RANGE: Record<Level, [number, number]> = {
  [Level.BEGINNER]: [6, 12],
  [Level.INTERMEDIATE]: [10, 20],
  [Level.ADVANCED]: [10, 20],
};

const CARDIO_GOALS = [Goal.FAT_LOSS, Goal.ENDURANCE];

export interface TemplateSummary {
  slug: string;
  name: string;
  daysPerWeek: number;
  description: string;
  days: { name: string; daysOfWeek: number[]; focus: string }[];
  recommended: boolean;
}

export interface TemplateRoutinePreview {
  name: string;
  daysOfWeek: number[];
  focus: string;
  exercises: ExerciseSummaryDto[];
  plan: RoutinePreviewResponse;
  /** Huecos que no se pudieron llenar (por lesiones o catálogo) */
  skipped: string[];
}

export interface WeeklyVolume {
  group: MuscleGroup;
  /** Series efectivas: 1 si el músculo es principal, 0,5 si es secundario */
  sets: number;
  /** NA: grupos pequeños que se trabajan bien de forma indirecta */
  status: 'LOW' | 'OK' | 'HIGH' | 'NA';
}

/**
 * Espalda y hombros reúnen varios músculos (dorsal, trapecio, romboides,
 * lumbares; tres cabezas del deltoides), así que toleran más series en total.
 */
const WIDE_GROUPS: MuscleGroup[] = [MuscleGroup.BACK, MuscleGroup.SHOULDERS];

/** Grupos sin rango de referencia propio (se muestran sin valorar). */
const NO_RANGE: MuscleGroup[] = [
  MuscleGroup.FOREARMS,
  MuscleGroup.CALVES,
  MuscleGroup.CORE,
];

export interface TemplatePreview {
  slug: string;
  name: string;
  daysPerWeek: number;
  description: string;
  recommended: boolean;
  routines: TemplateRoutinePreview[];
  weeklyVolume: WeeklyVolume[];
  volumeRange: number[];
}

type CatalogExercise = {
  id: string;
  slug: string;
  name: string;
  difficulty: Difficulty;
  category: ExerciseCategory;
  contraindications: Injury[];
  primaryGroups: MuscleGroup[];
  secondaryGroups: MuscleGroup[];
};

@Injectable()
export class RoutineTemplatesService {
  constructor(
    @InjectModel(Exercise.name)
    private readonly exerciseModel: Model<ExerciseDocument>,
    @InjectModel(Muscle.name)
    private readonly muscleModel: Model<MuscleDocument>,
    @InjectModel(Routine.name)
    private readonly routineModel: Model<RoutineDocument>,
    private readonly prescription: PrescriptionService,
    private readonly routines: RoutinesService,
    private readonly exercises: ExercisesService,
    private readonly users: UsersService,
  ) {}

  /** Plantillas, con la recomendada para el cliente primero. */
  async list(userId: string): Promise<TemplateSummary[]> {
    const recommended = await this.recommendedSlug(userId);
    return ROUTINE_TEMPLATES.map((t) => this.summary(t, recommended)).sort(
      (a, b) => Number(b.recommended) - Number(a.recommended),
    );
  }

  /** La plantilla calculada para el cliente, sin guardar nada. */
  async preview(userId: string, slug: string): Promise<TemplatePreview> {
    const template = this.find(slug);
    const { level } = await this.prescription.profileOf(userId);
    const built = await this.build(userId, template);
    const range = VOLUME_RANGE[level];
    return {
      ...this.summary(template, await this.recommendedSlug(userId)),
      routines: built.map((b) => ({
        name: b.day.name,
        daysOfWeek: b.day.daysOfWeek,
        focus: b.day.focus,
        exercises: b.exerciseIds.map((id) => b.summaries.get(id)!),
        plan: b.plan,
        skipped: b.skipped,
      })),
      weeklyVolume: weeklyVolume(built, range),
      volumeRange: range,
    };
  }

  /** Crea en "Mis rutinas" una rutina por cada día de la plantilla. */
  async apply(userId: string, slug: string): Promise<{ ids: string[] }> {
    const template = this.find(slug);
    const count = await this.routineModel
      .countDocuments({ userId: new Types.ObjectId(userId) })
      .exec();
    if (count + template.days.length > MAX_ROUTINES) {
      throw appError(
        HttpStatus.CONFLICT,
        'ROUTINE_LIMIT',
        `Esta plantilla agrega ${template.days.length} rutinas y puedes tener ` +
          `hasta ${MAX_ROUTINES}; borra alguna para usarla`,
      );
    }
    const built = await this.build(userId, template);
    const ids: string[] = [];
    for (const b of built) {
      const created = await this.routines.create(userId, {
        name: b.day.name,
        daysOfWeek: b.day.daysOfWeek,
        notes: `Plantilla: ${template.name}`,
        items: b.exerciseIds.map((exerciseId) => ({ exerciseId })),
      });
      ids.push(created.id);
    }
    return { ids };
  }

  // ------------------------------------------------------------------ apoyo

  private find(slug: string): RoutineTemplate {
    const t = ROUTINE_TEMPLATES.find((x) => x.slug === slug);
    if (!t) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'TEMPLATE_NOT_FOUND',
        'Plantilla no encontrada',
      );
    }
    return t;
  }

  private summary(t: RoutineTemplate, recommended: string | null) {
    return {
      slug: t.slug,
      name: t.name,
      daysPerWeek: t.daysPerWeek,
      description: t.description,
      days: t.days.map((d) => ({
        name: d.name,
        daysOfWeek: d.daysOfWeek,
        focus: d.focus,
      })),
      recommended: t.slug === recommended,
    };
  }

  private async recommendedSlug(userId: string): Promise<string | null> {
    const user = await this.users.findById(userId);
    const days = user?.profile?.daysPerWeek;
    return days ? templateForDays(days).slug : null;
  }

  /** Elige los ejercicios de cada día y calcula su prescripción. */
  private async build(userId: string, template: RoutineTemplate) {
    // Exige el perfil completo (responde 409 si falta algo).
    const profile = await this.prescription.profileOf(userId);
    const catalog = await this.catalog();
    const withCardio = CARDIO_GOALS.includes(profile.goal);

    const result: {
      day: RoutineTemplate['days'][number];
      exerciseIds: string[];
      skipped: string[];
      plan: RoutinePreviewResponse;
      summaries: Map<string, ExerciseSummaryDto>;
      catalog: Map<string, CatalogExercise>;
    }[] = [];
    for (const day of template.days) {
      const slots = withCardio ? [...day.slots, CARDIO_SLOT] : day.slots;
      const chosen: CatalogExercise[] = [];
      const skipped: string[] = [];
      for (const slot of slots) {
        const pick = choose(
          slot,
          catalog,
          profile.level,
          profile.injuries,
          chosen,
        );
        if (pick === 'INJURY') {
          skipped.push(
            `Se omitió ${catalog.get(slot[0])?.name ?? 'un ejercicio'} ` +
              'por tus lesiones',
          );
        } else if (pick) {
          const first = catalog.get(slot[0]);
          if (
            first &&
            first.id !== pick.id &&
            first.contraindications.some((c) => profile.injuries.includes(c))
          ) {
            skipped.push(
              `${first.name} se cambió por ${pick.name} por tus lesiones`,
            );
          }
          chosen.push(pick);
        }
      }
      const exerciseIds = chosen.map((c) => c.id);
      const plan = await this.prescription.compute(
        userId,
        exerciseIds.map((exerciseId) => ({ exerciseId })),
      );
      const summaries = await this.exercises.summariesByIds(exerciseIds);
      result.push({
        day,
        exerciseIds,
        skipped,
        plan,
        summaries,
        catalog: new Map(chosen.map((c) => [c.id, c])),
      });
    }
    return result;
  }

  /** Ejercicios activos que usan las plantillas, con sus grupos musculares. */
  private async catalog(): Promise<Map<string, CatalogExercise>> {
    const rows = await this.exerciseModel
      .find({ slug: { $in: templateSlugs() }, active: true })
      .lean()
      .exec();
    const muscleIds = rows.flatMap((r) => [
      ...r.primaryMuscles,
      ...(r.secondaryMuscles ?? []),
    ]);
    const muscles = await this.muscleModel
      .find({ _id: { $in: muscleIds } })
      .lean()
      .exec();
    const groupOf = new Map(muscles.map((m) => [m._id.toString(), m.group]));
    const groups = (ids: Types.ObjectId[] = []) => [
      ...new Set(
        ids
          .map((id) => groupOf.get(id.toString()))
          .filter((g): g is MuscleGroup => !!g),
      ),
    ];
    return new Map(
      rows.map((r) => {
        const primaryGroups = groups(r.primaryMuscles);
        return [
          r.slug,
          {
            id: r._id.toString(),
            slug: r.slug,
            name: r.name,
            difficulty: r.difficulty,
            category: r.category,
            contraindications: r.contraindications ?? [],
            primaryGroups,
            secondaryGroups: groups(r.secondaryMuscles).filter(
              (g) => !primaryGroups.includes(g),
            ),
          },
        ];
      }),
    );
  }
}

/**
 * Primera opción del hueco que el nivel permite y que no choca con las
 * lesiones. Si solo hay opciones de más nivel, usa la primera sin lesión.
 * 'INJURY' si todas chocan con las lesiones; null si no hay ninguna en el
 * catálogo o ya están todas en el día.
 */
export function choose(
  slot: Slot,
  catalog: Map<string, CatalogExercise>,
  level: Level,
  injuries: Injury[],
  taken: CatalogExercise[],
): CatalogExercise | 'INJURY' | null {
  const options = slot
    .map((s) => catalog.get(s))
    .filter((e): e is CatalogExercise => !!e)
    .filter((e) => !taken.some((t) => t.id === e.id));
  if (!options.length) return null;
  const safe = options.filter(
    (e) => !e.contraindications.some((c) => injuries.includes(c)),
  );
  if (!safe.length) return 'INJURY';
  return safe.find((e) => ALLOWED[level].includes(e.difficulty)) ?? safe[0];
}

/** Series efectivas por grupo muscular a la semana. */
function weeklyVolume(
  built: {
    day: { daysOfWeek: number[] };
    exerciseIds: string[];
    plan: RoutinePreviewResponse;
    catalog: Map<string, CatalogExercise>;
  }[],
  [min, max]: [number, number],
): WeeklyVolume[] {
  const totals = new Map<MuscleGroup, number>();
  const add = (g: MuscleGroup, n: number) =>
    totals.set(g, (totals.get(g) ?? 0) + n);
  for (const b of built) {
    const freq = b.day.daysOfWeek.length;
    b.plan.exercises.forEach((p, i) => {
      if (p.blocked) return;
      const e = b.catalog.get(b.exerciseIds[i]);
      if (!e) return;
      for (const g of e.primaryGroups) add(g, p.sets * freq);
      // En los de aislamiento el trabajo de los secundarios es mínimo.
      if (e.category === ExerciseCategory.ISOLATION) return;
      for (const g of e.secondaryGroups) add(g, 0.5 * p.sets * freq);
    });
  }
  totals.delete(MuscleGroup.CARDIO);
  return [...totals.entries()]
    .map(([group, sets]): WeeklyVolume => ({
      group,
      sets: Math.round(sets * 2) / 2,
      status: NO_RANGE.includes(group)
        ? 'NA'
        : sets < min
          ? 'LOW'
          : sets > (WIDE_GROUPS.includes(group) ? max * 1.5 : max)
            ? 'HIGH'
            : 'OK',
    }))
    .sort(
      (a, b) =>
        Object.values(MuscleGroup).indexOf(a.group) -
        Object.values(MuscleGroup).indexOf(b.group),
    );
}
