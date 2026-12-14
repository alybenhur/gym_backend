import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import { ActiveMembershipGuard } from '../memberships/active-membership.guard';
import {
  ListMeasurementsQueryDto,
  MeasurementResponseDto,
  SaveMeasurementDto,
} from './dto/measurement.dto';
import { MeasurementsService } from './measurements.service';

const isStaff = (user: AuthUser) =>
  user.role === Role.ADMIN || user.role === Role.RECEPTION;

/**
 * Medidas corporales (peso y perímetros). El cliente registra las suyas;
 * recepción y administración pueden registrarlas por un cliente.
 */
@ApiTags('measurements')
@ApiBearerAuth()
@UseGuards(ActiveMembershipGuard)
@Controller('measurements')
export class MeasurementsController {
  constructor(private readonly measurements: MeasurementsService) {}

  /** Mis medidas, de la más reciente a la más antigua */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListMeasurementsQueryDto,
  ): Promise<MeasurementResponseDto[]> {
    return this.measurements.list(user.id, query.limit);
  }

  /** Registra mis medidas de un día (reemplaza las de ese día si ya había) */
  @Post()
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveMeasurementDto,
  ): Promise<MeasurementResponseDto> {
    return this.measurements.save(user.id, user.id, dto);
  }

  /** Medidas de un cliente (recepción y administración) */
  @Roles(Role.ADMIN, Role.RECEPTION)
  @Get('clients/:userId')
  listForClient(
    @Param('userId', ParseObjectIdPipe) userId: string,
    @Query() query: ListMeasurementsQueryDto,
  ): Promise<MeasurementResponseDto[]> {
    return this.measurements.list(userId, query.limit);
  }

  /** Registra las medidas de un cliente (recepción y administración) */
  @Roles(Role.ADMIN, Role.RECEPTION)
  @Post('clients/:userId')
  saveForClient(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseObjectIdPipe) userId: string,
    @Body() dto: SaveMeasurementDto,
  ): Promise<MeasurementResponseDto> {
    return this.measurements.save(userId, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.measurements.remove(id, { id: user.id, staff: isStaff(user) });
  }
}
