import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { ActiveMembershipGuard } from '../memberships/active-membership.guard';
import {
  CreateWorkoutDto,
  LastWorkoutQueryDto,
  LastWorkoutResponseDto,
  ListWorkoutsQueryDto,
  StatsQueryDto,
  StrengthQueryDto,
  StrengthResponseDto,
  WorkoutResponseDto,
  WorkoutStatsDto,
} from './dto/workout.dto';
import { WorkoutsService } from './workouts.service';

/** Registro de entrenamientos del usuario. Requiere membresía vigente. */
@ApiTags('workouts')
@ApiBearerAuth()
@UseGuards(ActiveMembershipGuard)
@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  /** Guarda una sesión terminada */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateWorkoutDto,
  ): Promise<WorkoutResponseDto> {
    return this.workouts.create(user.id, dto);
  }

  /** Historial, del más reciente al más antiguo */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListWorkoutsQueryDto,
  ): Promise<WorkoutResponseDto[]> {
    return this.workouts.list(user.id, query);
  }

  /** Sesiones y minutos por semana, del mes y totales */
  @Get('stats')
  stats(
    @CurrentUser() user: AuthUser,
    @Query() query: StatsQueryDto,
  ): Promise<WorkoutStatsDto> {
    return this.workouts.stats(user.id, query.weeks);
  }

  /** Fuerza estimada (1RM) por ejercicio y semana */
  @Get('strength')
  strength(
    @CurrentUser() user: AuthUser,
    @Query() query: StrengthQueryDto,
  ): Promise<StrengthResponseDto> {
    return this.workouts.strength(user.id, query.weeks);
  }

  /** Último entrenamiento de una rutina */
  @Get('last')
  async last(
    @CurrentUser() user: AuthUser,
    @Query() query: LastWorkoutQueryDto,
  ): Promise<LastWorkoutResponseDto> {
    return { workout: await this.workouts.last(user.id, query.routineId) };
  }
}
