import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { MuscleGroup } from '../../../common/enums';
import { ExerciseSummaryDto } from '../../exercises/dto/exercise.dto';
import {
  RoutineItemDto,
  RoutineOverrideDto,
} from '../../prescription/prescription.dto';
import type { ProfileSnapshot } from '../../prescription/prescription.dto';

export { RoutineItemDto, RoutineOverrideDto };

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const MAX_ROUTINES = 10;

export class CreateRoutineDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name: string;

  /** 1 = lunes … 7 = domingo (los repetidos se ignoran) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(14)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  daysOfWeek?: number[];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  notes?: string;

  /** Ejercicios en el orden en que se harán */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RoutineItemDto)
  items: RoutineItemDto[];
}

export class UpdateRoutineDto extends PartialType(CreateRoutineDto) {}

/** Lo que calculó el motor para un ejercicio (con los ajustes del cliente). */
export class ItemPrescriptionDto {
  sets: number;
  /** [mínimo, máximo] */
  repsRange?: number[];
  durationSec?: number;
  restSec: number;
  /** Segundos de bajada, pausa y subida */
  tempo: number[];
  estimatedSec: number;
  warnings: string[];
  blocked: boolean;
  customized: boolean;
}

export class RoutineItemResponseDto {
  exerciseId: string;
  /** null si el ejercicio ya no existe en el catálogo */
  exercise: ExerciseSummaryDto | null;
  override?: RoutineOverrideDto;
  prescription: ItemPrescriptionDto;
}

export class RoutineSummaryDto {
  id: string;
  name: string;
  daysOfWeek: number[];
  exerciseCount: number;
  estimatedTotalMin: number;
  fitsTime: boolean;
  /** Miniaturas de los primeros ejercicios con animación */
  thumbnails: string[];
  /** Grupos musculares de la rutina, en el orden en que aparecen */
  @ApiProperty({ enum: MuscleGroup, isArray: true })
  muscleGroups: MuscleGroup[];
  updatedAt?: Date;
}

export class RoutineDetailDto {
  id: string;
  name: string;
  daysOfWeek: number[];
  notes?: string;
  items: RoutineItemResponseDto[];
  warmupMin: number;
  estimatedTotalMin: number;
  availableMin: number;
  fitsTime: boolean;
  adjustments: string[];
  profileSnapshot: ProfileSnapshot;
  generatedAt: Date;
  /** El perfil o las reglas cambiaron desde el cálculo: conviene recalcular */
  outdated: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
