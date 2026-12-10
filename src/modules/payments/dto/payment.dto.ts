import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaymentMethod, PaymentStatus, PlanType } from '../../../common/enums';
import { UserResponseDto } from '../../users/dto/user-response.dto';

export class CreatePaymentDto {
  /** Cliente que paga */
  @IsMongoId()
  userId: string;

  @IsMongoId()
  planId: string;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  /** Número de transferencia o voucher (opcional) */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(60)
  reference?: string;
}

export class ListPaymentsQueryDto {
  /** Día local (AAAA-MM-DD). Por defecto, hoy. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

export class PaymentPersonDto {
  id: string;
  firstName: string;
  lastName: string;
}

export class PaymentDto {
  id: string;
  date: string;
  createdAt?: Date;
  amount: number;
  currency: string;
  @ApiProperty({ enum: PaymentMethod })
  method: PaymentMethod;
  @ApiProperty({ enum: PaymentStatus })
  status: PaymentStatus;
  reference?: string;
  planName: string;
  @ApiProperty({ enum: PlanType })
  planType: PlanType;
  coverageFrom?: Date;
  coverageTo?: Date;
  /** Entradas del paquete comprado, si aplica */
  entries?: number;
  user?: PaymentPersonDto;
  registeredBy?: PaymentPersonDto;
}

export class PaymentResultDto {
  payment: PaymentDto;
  /** Cliente con su acceso ya actualizado */
  user: UserResponseDto;
}

export class DailyPaymentsDto {
  date: string;
  /** Total recibido en el día (pagos aprobados) */
  total: number;
  count: number;
  /** Total por medio de pago */
  byMethod: Record<PaymentMethod, number>;
  items: PaymentDto[];
}
