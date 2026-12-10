import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import { CheckInsService } from './check-ins.service';
import {
  CheckInItemDto,
  CheckInListDto,
  CheckInResultDto,
  ListCheckInsQueryDto,
  ManualCheckInDto,
  QrTokenResponseDto,
  ScanCheckInDto,
} from './dto/check-in.dto';

@ApiTags('check-ins')
@ApiBearerAuth()
@Controller('check-ins')
export class CheckInsController {
  constructor(private readonly checkIns: CheckInsService) {}

  /** QR de ingreso del usuario autenticado (vence en segundos) */
  @Get('qr-token')
  qrToken(@CurrentUser() user: AuthUser): Promise<QrTokenResponseDto> {
    return this.checkIns.createQrToken(user);
  }

  /** Historial de ingresos del usuario autenticado */
  @Get('me')
  mine(@CurrentUser() user: AuthUser): Promise<CheckInItemDto[]> {
    return this.checkIns.listMine(user.id);
  }

  /** Historial de ingresos de un cliente (recepción y administrador) */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @Get('user/:userId')
  byUser(
    @Param('userId', ParseObjectIdPipe) userId: string,
  ): Promise<CheckInItemDto[]> {
    return this.checkIns.listMine(userId);
  }

  /** Recepción escanea el QR del cliente */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Post('scan')
  scan(
    @CurrentUser() staff: AuthUser,
    @Body() dto: ScanCheckInDto,
  ): Promise<CheckInResultDto> {
    return this.checkIns.scan(dto.token, staff);
  }

  /** Recepción registra el ingreso sin QR (cliente sin celular) */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Post('manual')
  manual(
    @CurrentUser() staff: AuthUser,
    @Body() dto: ManualCheckInDto,
  ): Promise<CheckInResultDto> {
    return this.checkIns.manual(dto.userId, staff);
  }

  /** Ingresos de un día (por defecto, hoy) */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @Get()
  list(@Query() query: ListCheckInsQueryDto): Promise<CheckInListDto> {
    return this.checkIns.listByDate(query.date);
  }
}
