import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { CycleReport, MeasureChangeOut, Verdict } from '../cycle.report';
import type { Suggestion } from '../cycle.suggestions';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const MAX_CYCLES = 30;

export class CreateCycleDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name: string;

  /** Rutinas que se seguirán en el ciclo */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsMongoId({ each: true })
  routineIds: string[];

  /** Duración en semanas (de 4 a 12; 8 por defecto) */
  @IsOptional()
  @IsInt()
  @Min(4)
  @Max(12)
  weeks?: number;

  /** AAAA-MM-DD; por defecto hoy. Puede ser hasta 4 semanas atrás. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDay?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CloseCycleDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export type CycleStatus = 'ACTIVE' | 'FINISHED' | 'CLOSED';

export class CycleSummaryDto {
  id: string;
  name: string;
  routineNames: string[];
  startDay: string;
  endDay: string;
  weeks: number;
  /** ACTIVE en curso · FINISHED pasó la fecha final · CLOSED cerrado */
  status: CycleStatus;
  weekNumber: number;
  adherencePct: number | null;
  avgWeeklyPct: number | null;
  expectedWeeklyPct: number;
  measureChanges: MeasureChangeOut[];
  verdict: Verdict;
}

export class CycleDetailDto extends CycleSummaryDto {
  routineIds: string[];
  closedDay?: string;
  notes?: string;
  report: CycleReport;
  /** Ajustes propuestos según el resultado del ciclo */
  suggestions: Suggestion[];
  /** Sugerencias ya aplicadas */
  appliedSuggestions: string[];
}
