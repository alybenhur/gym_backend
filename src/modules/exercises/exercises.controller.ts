import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CreateExerciseDto, UpdateExerciseDto } from './dto/edit-exercise.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import {
  ExerciseDetailDto,
  ExerciseSummaryDto,
  GroupCountDto,
  ListExercisesQueryDto,
  MuscleDto,
  SetAnimationDto,
} from './dto/exercise.dto';
import { ExercisesService } from './exercises.service';

/** Los inactivos solo los ve el personal, y solo si los pide. */
const seesInactive = (user: AuthUser, asked?: boolean) =>
  user.role !== Role.CLIENT && asked === true;

@ApiTags('exercises')
@ApiBearerAuth()
@Controller('exercises')
export class ExercisesController {
  constructor(private readonly exercises: ExercisesService) {}

  /** Crea un ejercicio (administrador) */
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateExerciseDto): Promise<ExerciseDetailDto> {
    return this.exercises.create(dto);
  }

  /** Edita un ejercicio o lo saca del catálogo con active=false (administrador) */
  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateExerciseDto,
  ): Promise<ExerciseDetailDto> {
    return this.exercises.update(id, dto);
  }

  /** Asocia la animación subida a Cloudinary (administrador) */
  @Roles(Role.ADMIN)
  @Put(':id/animation')
  setAnimation(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: SetAnimationDto,
  ): Promise<ExerciseDetailDto> {
    return this.exercises.setAnimation(id, dto);
  }

  /** Quita la animación del ejercicio (administrador) */
  @Roles(Role.ADMIN)
  @Delete(':id/animation')
  clearAnimation(
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<ExerciseDetailDto> {
    return this.exercises.clearAnimation(id);
  }

  /** Categorías por grupo muscular con su número de ejercicios */
  @Get('groups')
  groups(
    @CurrentUser() user: AuthUser,
    @Query() query: ListExercisesQueryDto,
  ): Promise<GroupCountDto[]> {
    return this.exercises.groups(seesInactive(user, query.includeInactive));
  }

  /** Ejercicios con filtros por categoría, músculo, equipo, dificultad y texto */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListExercisesQueryDto,
  ): Promise<ExerciseSummaryDto[]> {
    return this.exercises.list(
      query,
      seesInactive(user, query.includeInactive),
    );
  }

  /** Detalle: instrucciones, errores comunes y músculos */
  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<ExerciseDetailDto> {
    return this.exercises.get(id, user.role !== Role.CLIENT);
  }
}

@ApiTags('exercises')
@ApiBearerAuth()
@Controller('muscles')
export class MusclesController {
  constructor(private readonly exercises: ExercisesService) {}

  /** Músculos con su descripción y función */
  @Get()
  list(): Promise<MuscleDto[]> {
    return this.exercises.listMuscles();
  }

  /** Un músculo por id o slug (por ejemplo, "cuadriceps") */
  @Get(':idOrSlug')
  get(@Param('idOrSlug') idOrSlug: string): Promise<MuscleDto> {
    return this.exercises.getMuscle(idOrSlug);
  }
}
