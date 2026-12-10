import { ApiProperty } from '@nestjs/swagger';
import { IsJWT, IsMongoId, IsOptional, Matches } from 'class-validator';
import { CheckInMethod, CheckInSource } from '../../../common/enums';

export class ScanCheckInDto {
  /** Contenido del QR que muestra el cliente */
  @IsJWT()
  token: string;
}

export class ManualCheckInDto {
  /** Cliente al que se le registra el ingreso sin QR */
  @IsMongoId()
  userId: string;
}

export class ListCheckInsQueryDto {
  /** Día local (AAAA-MM-DD). Por defecto, hoy. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

export class QrTokenResponseDto {
  token: string;
  /** Segundos de vigencia del QR */
  expiresIn: number;
}

export class CheckInUserDto {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string;
  avatarUrl?: string;
}

export enum CheckInResultCode {
  ALLOWED = 'ALLOWED',
  ALREADY_CHECKED_IN = 'ALREADY_CHECKED_IN',
  NO_ACCESS = 'NO_ACCESS',
  ACCOUNT_BLOCKED = 'ACCOUNT_BLOCKED',
}

/** Resultado que ve recepción al escanear. */
export class CheckInResultDto {
  /** true si la persona puede entrar */
  allowed: boolean;
  @ApiProperty({ enum: CheckInResultCode })
  code: CheckInResultCode;
  message: string;
  user: CheckInUserDto;
  @ApiProperty({ enum: CheckInSource, required: false })
  source?: CheckInSource;
  checkedInAt?: Date;
  /** Fin del acceso por tiempo (prueba, mes o pase diario), si lo tiene */
  accessUntil?: Date;
  /** Entradas que le quedan en paquetes vigentes */
  entriesRemaining: number;
}

export class CheckInItemDto {
  id: string;
  date: string;
  checkedInAt: Date;
  @ApiProperty({ enum: CheckInSource })
  source: CheckInSource;
  @ApiProperty({ enum: CheckInMethod })
  method: CheckInMethod;
  user?: CheckInUserDto;
}

export class CheckInListDto {
  date: string;
  total: number;
  items: CheckInItemDto[];
}
