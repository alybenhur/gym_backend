import {
  HttpStatus,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PlanType } from '../../common/enums';
import { appError } from '../../common/errors';
import { definedOnly } from '../../common/utils';
import { CreatePlanDto, UpdatePlanDto } from './dto/plan.dto';
import { Plan, PlanDocument } from './schemas/plan.schema';

/** Planes iniciales: el administrador ajusta los precios desde la app. */
const DEFAULT_PLANS: Partial<Plan>[] = [
  {
    name: 'Mensualidad',
    type: PlanType.MONTHLY,
    months: 1,
    price: 100_000,
    description: 'Acceso ilimitado durante un mes calendario',
    sortOrder: 1,
  },
  {
    name: 'Pase diario',
    type: PlanType.DAY_PASS,
    price: 12_000,
    description: 'Acceso durante el día de la compra',
    sortOrder: 2,
  },
  {
    name: 'Paquete 10 entradas',
    type: PlanType.ENTRY_PACK,
    entries: 10,
    validityDays: 30,
    price: 90_000,
    description: '10 ingresos para usar en 30 días',
    sortOrder: 3,
  },
];

@Injectable()
export class PlansService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlansService.name);

  constructor(@InjectModel(Plan.name) private readonly plans: Model<Plan>) {}

  async onApplicationBootstrap(): Promise<void> {
    if ((await this.plans.estimatedDocumentCount()) > 0) return;
    await this.plans.insertMany(DEFAULT_PLANS);
    this.logger.log('Planes iniciales creados (revisa los precios)');
  }

  list(includeInactive = false): Promise<PlanDocument[]> {
    return this.plans
      .find(includeInactive ? {} : { active: true })
      .sort({ sortOrder: 1, price: 1 })
      .exec();
  }

  async findById(id: string): Promise<PlanDocument> {
    const plan = await this.plans.findById(id).exec();
    if (!plan) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'PLAN_NOT_FOUND',
        'Plan no encontrado',
      );
    }
    return plan;
  }

  async create(dto: CreatePlanDto): Promise<PlanDocument> {
    const data = definedOnly(dto) as Partial<Plan>;
    if (dto.type === PlanType.MONTHLY) data.months = dto.months ?? 1;
    if (dto.type !== PlanType.ENTRY_PACK) {
      delete data.entries;
      delete data.validityDays;
    }
    if (dto.type !== PlanType.MONTHLY) delete data.months;
    const last = await this.plans.findOne().sort({ sortOrder: -1 }).exec();
    return this.plans.create({
      ...data,
      sortOrder: (last?.sortOrder ?? 0) + 1,
    });
  }

  async update(id: string, dto: UpdatePlanDto): Promise<PlanDocument> {
    const plan = await this.findById(id);
    // Solo se aceptan los campos que corresponden al tipo de plan.
    const misplaced =
      (dto.months !== undefined && plan.type !== PlanType.MONTHLY) ||
      ((dto.entries !== undefined || dto.validityDays !== undefined) &&
        plan.type !== PlanType.ENTRY_PACK);
    if (misplaced) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'FIELD_NOT_ALLOWED',
        'Ese dato no aplica para este tipo de plan',
      );
    }
    plan.set(definedOnly(dto));
    return plan.save();
  }
}
