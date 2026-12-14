import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Campos de medida que se guardan, en el orden en que se muestran. */
export const MEASURE_FIELDS = [
  'weightKg',
  'chestCm',
  'waistCm',
  'hipCm',
  'armCm',
  'thighCm',
  'calfCm',
] as const;
export type MeasureField = (typeof MEASURE_FIELDS)[number];

export class SaveMeasurementDto {
  /** Día de la medición (AAAA-MM-DD). Por defecto, hoy. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'day debe ser AAAA-MM-DD' })
  day?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(20)
  @Max(400)
  weightKg?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(50)
  @Max(200)
  chestCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(40)
  @Max(200)
  waistCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(50)
  @Max(200)
  hipCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(15)
  @Max(70)
  armCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(25)
  @Max(100)
  thighCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(20)
  @Max(70)
  calfCm?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class ListMeasurementsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 60;
}

export class MeasurementResponseDto {
  id: string;
  day: string;
  weightKg?: number;
  chestCm?: number;
  waistCm?: number;
  hipCm?: number;
  armCm?: number;
  thighCm?: number;
  calfCm?: number;
  notes?: string;
  /** true si la registró recepción o un administrador */
  byStaff: boolean;
}
