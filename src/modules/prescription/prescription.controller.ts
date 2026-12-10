import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import type { AuthUser } from '../../common/types';
import { ActiveMembershipGuard } from '../memberships/active-membership.guard';
import {
  PreviewRoutineDto,
  RoutinePreviewResponse,
  RulesResponse,
} from './prescription.dto';
import { PrescriptionService } from './prescription.service';

@ApiTags('prescription')
@ApiBearerAuth()
@Controller()
export class PrescriptionController {
  constructor(private readonly prescription: PrescriptionService) {}

  /** Calcula series, repeticiones, descansos y tiempo total sin guardar */
  @Post('routines/preview')
  @UseGuards(ActiveMembershipGuard)
  @HttpCode(200)
  preview(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreviewRoutineDto,
  ): Promise<RoutinePreviewResponse> {
    return this.prescription.preview(user.id, dto.exerciseIds);
  }

  /** Reglas vigentes del motor */
  @Get('prescription-rules')
  @Roles(Role.ADMIN)
  rules(): Promise<RulesResponse> {
    return this.prescription.getRules();
  }

  /** Reemplaza las reglas (se validan todas) */
  @Put('prescription-rules')
  @Roles(Role.ADMIN)
  @ApiBody({ schema: { type: 'object' } })
  update(
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>,
  ): Promise<RulesResponse> {
    return this.prescription.updateRules(body, user.id);
  }

  /** Vuelve a las reglas de fábrica */
  @Post('prescription-rules/reset')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  reset(): Promise<RulesResponse> {
    return this.prescription.resetRules();
  }
}
