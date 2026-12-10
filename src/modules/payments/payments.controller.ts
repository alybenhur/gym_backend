import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ParseObjectIdPipe } from '../../common/pipes';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import type { AuthUser } from '../../common/types';
import {
  CreatePaymentDto,
  DailyPaymentsDto,
  ListPaymentsQueryDto,
  PaymentDto,
  PaymentResultDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Registra un pago recibido en caja y activa el acceso del cliente */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @Post()
  create(
    @CurrentUser() staff: AuthUser,
    @Body() dto: CreatePaymentDto,
  ): Promise<PaymentResultDto> {
    return this.payments.create(dto, staff);
  }

  /** Pagos de un día con totales (por defecto, hoy) */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @Get()
  list(@Query() query: ListPaymentsQueryDto): Promise<DailyPaymentsDto> {
    return this.payments.listByDate(query.date);
  }

  /** Historial de pagos del usuario autenticado */
  @Get('me')
  mine(@CurrentUser() user: AuthUser): Promise<PaymentDto[]> {
    return this.payments.listMine(user.id);
  }

  /** Historial de pagos de un cliente (recepción y administrador) */
  @Roles(Role.RECEPTION, Role.ADMIN)
  @Get('user/:userId')
  byUser(
    @Param('userId', ParseObjectIdPipe) userId: string,
  ): Promise<PaymentDto[]> {
    return this.payments.listMine(userId);
  }
}
