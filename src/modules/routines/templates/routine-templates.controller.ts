import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators';
import type { AuthUser } from '../../../common/types';
import { ActiveMembershipGuard } from '../../memberships/active-membership.guard';
import {
  RoutineTemplatesService,
  TemplatePreview,
  TemplateSummary,
} from './routine-templates.service';

/** Rutinas predefinidas basadas en la evidencia, adaptadas a cada cliente. */
@ApiTags('routine-templates')
@ApiBearerAuth()
@UseGuards(ActiveMembershipGuard)
@Controller('routine-templates')
export class RoutineTemplatesController {
  constructor(private readonly templates: RoutineTemplatesService) {}

  /** Plantillas disponibles; la recomendada para el cliente va primero */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<TemplateSummary[]> {
    return this.templates.list(user.id);
  }

  /** La plantilla calculada para el cliente (sin guardar) */
  @Get(':slug')
  preview(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
  ): Promise<TemplatePreview> {
    return this.templates.preview(user.id, slug);
  }

  /** Crea en "Mis rutinas" una rutina por cada día de la plantilla */
  @Post(':slug/apply')
  @HttpCode(201)
  apply(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
  ): Promise<{ ids: string[] }> {
    return this.templates.apply(user.id, slug);
  }
}
