import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  Difficulty,
  Equipment,
  ExerciseCategory,
  ExerciseMode,
  Injury,
  MuscleGroup,
} from '../../../common/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Limpia una lista de textos: quita espacios y renglones vacíos. */
const cleanLines = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? (value as unknown[])
        .map((v) => (typeof v === 'string' ? v.trim() : v))
        .filter((v) => v !== '')
    : value;

export class CreateExerciseDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  /** Categoría del catálogo */
  @IsEnum(MuscleGroup)
  muscleGroup: MuscleGroup;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  /** Ids de los músculos principales (al menos uno) */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsMongoId({ each: true })
  primaryMuscles: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsMongoId({ each: true })
  secondaryMuscles?: string[];

  @IsArray()
  @ArrayUnique()
  @IsEnum(Equipment, { each: true })
  equipment: Equipment[];

  @IsEnum(Difficulty)
  difficulty: Difficulty;

  @IsEnum(ExerciseMode)
  mode: ExerciseMode;

  @IsEnum(ExerciseCategory)
  category: ExerciseCategory;

  /** Pasos, en orden */
  @Transform(cleanLines)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  instructions: string[];

  @IsOptional()
  @Transform(cleanLines)
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  commonMistakes?: string[];

  @IsOptional()
  @Transform(cleanLines)
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  tips?: string[];

  /** Lesiones con las que no se recomienda */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(Injury, { each: true })
  contraindications?: Injury[];

  /** false = no aparece en el catálogo de los clientes */
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateExerciseDto extends PartialType(CreateExerciseDto) {}
