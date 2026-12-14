import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { appError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import { UsersService } from '../users/users.service';
import {
  MEASURE_FIELDS,
  MeasurementResponseDto,
  SaveMeasurementDto,
} from './dto/measurement.dto';
import {
  BodyMeasurement,
  BodyMeasurementDocument,
} from './schemas/body-measurement.schema';

/** Hasta cuántos años atrás se acepta registrar una medición. */
const MAX_YEARS_BACK = 5;

@Injectable()
export class MeasurementsService {
  constructor(
    @InjectModel(BodyMeasurement.name)
    private readonly measurements: Model<BodyMeasurementDocument>,
    private readonly users: UsersService,
    private readonly time: TimeService,
  ) {}

  async list(userId: string, limit: number): Promise<MeasurementResponseDto[]> {
    const rows = await this.measurements
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ day: -1 })
      .limit(limit)
      .exec();
    return rows.map((r) => toResponse(r, userId));
  }

  /**
   * Guarda las medidas de un día. Si ese día ya tenía medidas, las reemplaza
   * con lo enviado. Si es la medición más reciente y trae el peso, también
   * actualiza el peso del perfil (lo usa el motor de prescripción).
   */
  async save(
    userId: string,
    recordedBy: string,
    dto: SaveMeasurementDto,
    now = new Date(),
  ): Promise<MeasurementResponseDto> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Usuario no encontrado',
      );
    }
    const today = this.time.dateKey(now);
    const day = dto.day ?? today;
    const oldest = `${Number(today.slice(0, 4)) - MAX_YEARS_BACK}${today.slice(4)}`;
    if (!isRealDate(day) || day > today || day < oldest) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'INVALID_DAY',
        'La fecha de la medición no es válida',
      );
    }
    const values: Partial<Record<(typeof MEASURE_FIELDS)[number], number>> = {};
    for (const f of MEASURE_FIELDS) {
      if (dto[f] !== undefined && dto[f] !== null) values[f] = dto[f];
    }
    if (Object.keys(values).length === 0) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'EMPTY_MEASUREMENT',
        'Registra al menos una medida',
      );
    }

    const unset = Object.fromEntries(
      MEASURE_FIELDS.filter((f) => values[f] === undefined).map((f) => [f, 1]),
    );
    const uid = new Types.ObjectId(userId);
    const doc = await this.measurements
      .findOneAndUpdate(
        { userId: uid, day },
        {
          $set: {
            ...values,
            notes: dto.notes || undefined,
            recordedBy: new Types.ObjectId(recordedBy),
          },
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
          $setOnInsert: { userId: uid, day },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();

    if (values.weightKg !== undefined) {
      const newer = await this.measurements
        .exists({ userId: uid, day: { $gt: day }, weightKg: { $exists: true } })
        .exec();
      if (!newer) {
        await this.users.updateProfile(userId, { weightKg: values.weightKg });
      }
    }
    return toResponse(doc, userId);
  }

  async remove(
    id: string,
    requester: { id: string; staff: boolean },
  ): Promise<void> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.measurements.findById(id).exec()
      : null;
    if (!doc || (!requester.staff && doc.userId.toString() !== requester.id)) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'MEASUREMENT_NOT_FOUND',
        'Medición no encontrada',
      );
    }
    await doc.deleteOne();
  }
}

function isRealDate(day: string): boolean {
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

function toResponse(
  doc: BodyMeasurementDocument,
  userId: string,
): MeasurementResponseDto {
  const out: MeasurementResponseDto = {
    id: doc._id.toString(),
    day: doc.day,
    notes: doc.notes,
    byStaff: doc.recordedBy.toString() !== userId,
  };
  for (const f of MEASURE_FIELDS) {
    if (doc[f] !== undefined && doc[f] !== null) out[f] = doc[f];
  }
  return out;
}
