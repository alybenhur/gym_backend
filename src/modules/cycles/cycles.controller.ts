import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import { ActiveMembershipGuard } from '../memberships/active-membership.guard';
import { CyclesService } from './cycles.service';
import {
  CloseCycleDto,
  CreateCycleDto,
  CycleDetailDto,
  CycleSummaryDto,
} from './dto/cycle.dto';

/** Ciclos de entrenamiento y su resultado, para comparar rutinas. */
@ApiTags('cycles')
@ApiBearerAuth()
@UseGuards(ActiveMembershipGuard)
@Controller('cycles')
export class CyclesController {
  constructor(private readonly cycles: CyclesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<CycleSummaryDto[]> {
    return this.cycles.list(user.id);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<CycleDetailDto> {
    return this.cycles.get(user.id, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCycleDto,
  ): Promise<CycleDetailDto> {
    return this.cycles.create(user.id, dto);
  }

  /** Termina el ciclo hoy (o en su fecha final si ya pasó) */
  @Post(':id/close')
  @HttpCode(200)
  close(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CloseCycleDto,
  ): Promise<CycleDetailDto> {
    return this.cycles.close(user.id, id, dto);
  }

  /** Aplica a la rutina una de las sugerencias del ciclo. */
  @Post(':id/suggestions/:suggestionId/apply')
  @HttpCode(200)
  applySuggestion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('suggestionId') suggestionId: string,
  ): Promise<CycleDetailDto> {
    return this.cycles.applySuggestion(user.id, id, suggestionId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
  ): Promise<void> {
    return this.cycles.remove(user.id, id);
  }
}
