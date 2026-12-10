import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsMongoId,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Goal, Level } from '../../common/enums';
import type { RoutinePrescription } from './prescription.engine';
import type { PrescriptionRules } from './prescription.rules';

export class RoutineOverrideDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  sets?: number;

  /** [mínimo, máximo] */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(50, { each: true })
  repsRange?: number[];

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(7200)
  durationSec?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  restSec?: number;
}

export class RoutineItemDto {
  @IsMongoId()
  exerciseId: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => RoutineOverrideDto)
  override?: RoutineOverrideDto;
}

export class PreviewRoutineDto {
  /** Ejercicios en el orden en que se harán (sin ajustes) */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsMongoId({ each: true })
  exerciseIds?: string[];

  /** O bien: ejercicios con los ajustes manuales del cliente */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RoutineItemDto)
  items?: RoutineItemDto[];
}

/** Datos del perfil con los que se calculó una rutina */
export interface ProfileSnapshot {
  age: number;
  bmi: number;
  level: Level;
  goal: Goal;
  minutesPerSession: number;
}

export interface RoutinePreviewResponse extends RoutinePrescription {
  profile: ProfileSnapshot;
}

export interface RulesResponse {
  rules: PrescriptionRules;
  /** true si nadie las ha cambiado (son las de fábrica) */
  isDefault: boolean;
  updatedAt?: Date;
}
