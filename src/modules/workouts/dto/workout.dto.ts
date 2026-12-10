import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class WorkoutSetDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  reps?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(500)
  weightKg?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7200)
  durationSec?: number;

  @IsBoolean()
  done: boolean;
}

export class WorkoutEntryDto {
  @IsMongoId()
  exerciseId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => WorkoutSetDto)
  sets: WorkoutSetDto[];
}

export class CreateWorkoutDto {
  @IsOptional()
  @IsMongoId()
  routineId?: string;

  @IsDateString()
  startedAt: string;

  @IsDateString()
  finishedAt: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  perceivedEffort?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => WorkoutEntryDto)
  entries: WorkoutEntryDto[];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class ListWorkoutsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;

  @IsOptional()
  @IsMongoId()
  routineId?: string;
}

export class LastWorkoutQueryDto {
  @IsMongoId()
  routineId: string;
}

export class WorkoutSetResponseDto {
  reps?: number;
  weightKg?: number;
  durationSec?: number;
  done: boolean;
}

export class WorkoutEntryResponseDto {
  exerciseId: string;
  exerciseName: string;
  sets: WorkoutSetResponseDto[];
}

export class WorkoutResponseDto {
  id: string;
  routineId?: string;
  routineName?: string;
  startedAt: Date;
  finishedAt: Date;
  durationMin: number;
  perceivedEffort?: number;
  completedSets: number;
  totalSets: number;
  entries: WorkoutEntryResponseDto[];
  notes?: string;
}

export class LastWorkoutResponseDto {
  /** null si aún no ha entrenado esa rutina */
  workout: WorkoutResponseDto | null;
}
