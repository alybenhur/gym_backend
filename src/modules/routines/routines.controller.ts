import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import { ActiveMembershipGuard } from '../memberships/active-membership.guard';
import {
  CreateRoutineDto,
  RoutineDetailDto,
  RoutineSummaryDto,
  UpdateRoutineDto,
} from './dto/routine.dto';
import { RoutinesService } from './routines.service';

/** Rutinas propias del usuario. Requieren membresía vigente. */
@ApiTags('routines')
@ApiBearerAuth()
@UseGuards(ActiveMembershipGuard)
@Controller('routines')
export class RoutinesController {
  constructor(private readonly routines: RoutinesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<RoutineSummaryDto[]> {
    return this.routines.list(user.id);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<RoutineDetailDto> {
    return this.routines.get(user.id, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRoutineDto,
  ): Promise<RoutineDetailDto> {
    return this.routines.create(user.id, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateRoutineDto,
  ): Promise<RoutineDetailDto> {
    return this.routines.update(user.id, id, dto);
  }

  /** Vuelve a calcular con el perfil y las reglas actuales */
  @Post(':id/recalculate')
  @HttpCode(200)
  recalculate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<RoutineDetailDto> {
    return this.routines.recalculate(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<void> {
    return this.routines.remove(user.id, id);
  }
}
