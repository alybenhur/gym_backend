import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PlanType } from '../../../common/enums';
import { PlanDocument } from '../schemas/plan.schema';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdatePlanDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name?: string;

  /** Precio en pesos, sin decimales */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  price?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  months?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  entries?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  validityDays?: number;
}

export class CreatePlanDto extends UpdatePlanDto {
  @IsEnum(PlanType)
  type: PlanType;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  declare name: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  declare price: number;

  @ValidateIf((o: CreatePlanDto) => o.type === PlanType.ENTRY_PACK)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  declare entries?: number;

  @ValidateIf((o: CreatePlanDto) => o.type === PlanType.ENTRY_PACK)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  declare validityDays?: number;
}

export class ListPlansQueryDto {
  /** Incluir planes inactivos (solo personal) */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class PlanResponseDto {
  id: string;
  name: string;
  @ApiProperty({ enum: PlanType })
  type: PlanType;
  months?: number;
  entries?: number;
  validityDays?: number;
  price: number;
  currency: string;
  active: boolean;
  description?: string;
}

export function toPlanResponse(plan: PlanDocument): PlanResponseDto {
  return {
    id: plan._id.toString(),
    name: plan.name,
    type: plan.type,
    months: plan.months,
    entries: plan.entries,
    validityDays: plan.validityDays,
    price: plan.price,
    currency: plan.currency,
    active: plan.active,
    description: plan.description,
  };
}
