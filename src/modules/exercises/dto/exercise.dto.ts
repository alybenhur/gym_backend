import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  Difficulty,
  Equipment,
  ExerciseCategory,
  ExerciseMode,
  Injury,
  MuscleGroup,
} from '../../../common/enums';
import { MuscleDocument } from '../schemas/muscle.schema';

export class ListExercisesQueryDto {
  @IsOptional()
  @IsEnum(MuscleGroup)
  group?: MuscleGroup;

  /** Músculo (slug o id): ejercicios donde es principal o secundario */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  muscle?: string;

  @IsOptional()
  @IsEnum(Equipment)
  equipment?: Equipment;

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  /** Busca en el nombre, sin importar tildes ni mayúsculas */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(60)
  q?: string;

  /** Incluir ejercicios inactivos (solo personal) */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class MuscleDto {
  id: string;
  name: string;
  slug: string;
  @ApiProperty({ enum: MuscleGroup })
  group: MuscleGroup;
  description?: string;
  functions: string[];
  imageUrl?: string;
}

export class MuscleRefDto {
  id: string;
  name: string;
  slug: string;
  @ApiProperty({ enum: MuscleGroup })
  group: MuscleGroup;
}

export class GroupCountDto {
  @ApiProperty({ enum: MuscleGroup })
  group: MuscleGroup;
  count: number;
}

export class SetAnimationDto {
  /** public_id que devolvió Cloudinary al subir el video */
  @IsString()
  @Matches(/^[A-Za-z0-9_\-/]{3,200}$/)
  publicId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.5)
  @Max(120)
  durationSec?: number;
}

export class ExerciseAnimationDto {
  /** MP4 optimizado para reproducir en bucle */
  url?: string;
  /** Imagen fija para listas */
  thumbnailUrl?: string;
  durationSec?: number;
}

export class ExerciseSummaryDto {
  id: string;
  name: string;
  slug: string;
  @ApiProperty({ enum: MuscleGroup })
  muscleGroup: MuscleGroup;
  @ApiProperty({ enum: Equipment, isArray: true })
  equipment: Equipment[];
  @ApiProperty({ enum: Difficulty })
  difficulty: Difficulty;
  @ApiProperty({ enum: ExerciseMode })
  mode: ExerciseMode;
  @ApiProperty({ enum: ExerciseCategory })
  category: ExerciseCategory;
  primaryMuscles: MuscleRefDto[];
  /** true si ya tiene animación subida */
  hasAnimation: boolean;
  animation?: ExerciseAnimationDto;
  active: boolean;
}

export class ExerciseDetailDto extends ExerciseSummaryDto {
  description?: string;
  instructions: string[];
  commonMistakes: string[];
  tips: string[];
  secondaryMuscles: MuscleRefDto[];
  @ApiProperty({ enum: Injury, isArray: true })
  contraindications: Injury[];
}

export function toMuscleDto(m: MuscleDocument): MuscleDto {
  return {
    id: m._id.toString(),
    name: m.name,
    slug: m.slug,
    group: m.group,
    description: m.description,
    functions: m.functions ?? [],
    imageUrl: m.imageUrl,
  };
}

export function toMuscleRef(m: MuscleDocument): MuscleRefDto {
  return { id: m._id.toString(), name: m.name, slug: m.slug, group: m.group };
}
