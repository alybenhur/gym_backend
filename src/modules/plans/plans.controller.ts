import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators';
import { Role } from '../../common/enums';
import { ParseObjectIdPipe } from '../../common/pipes';
import type { AuthUser } from '../../common/types';
import {
  CreatePlanDto,
  ListPlansQueryDto,
  PlanResponseDto,
  toPlanResponse,
  UpdatePlanDto,
} from './dto/plan.dto';
import { PlansService } from './plans.service';

@ApiTags('plans')
@ApiBearerAuth()
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  /** Planes a la venta con su precio actual */
  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListPlansQueryDto,
  ): Promise<PlanResponseDto[]> {
    const staff = user.role !== Role.CLIENT;
    const plans = await this.plans.list(
      staff && query.includeInactive === true,
    );
    return plans.map(toPlanResponse);
  }

  /** Crea un plan (administrador) */
  @Roles(Role.ADMIN)
  @Post()
  async create(@Body() dto: CreatePlanDto): Promise<PlanResponseDto> {
    return toPlanResponse(await this.plans.create(dto));
  }

  /** Cambia precio, nombre o estado de un plan (administrador) */
  @Roles(Role.ADMIN)
  @Patch(':id')
  async update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdatePlanDto,
  ): Promise<PlanResponseDto> {
    return toPlanResponse(await this.plans.update(id, dto));
  }
}
