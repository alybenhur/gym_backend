import { Global, Injectable, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
dayjs.extend(timezone);

/** Fechas en la zona horaria del gimnasio (GYM_TIMEZONE), no en la del servidor. */
@Injectable()
export class TimeService {
  readonly timezone: string;

  constructor(config: ConfigService) {
    this.timezone = config.getOrThrow<string>('GYM_TIMEZONE');
  }

  /** Día local del gimnasio en formato AAAA-MM-DD. */
  dateKey(at: Date = new Date()): string {
    return dayjs(at).tz(this.timezone).format('YYYY-MM-DD');
  }

  /** 23:59:59.999 hora del gimnasio, `plusDays` días después de `at`. */
  endOfDay(at: Date = new Date(), plusDays = 0): Date {
    return dayjs(at)
      .tz(this.timezone)
      .add(plusDays, 'day')
      .endOf('day')
      .toDate();
  }

  /** 00:00:00.000 hora del gimnasio del día de `at`. */
  startOfDay(at: Date = new Date()): Date {
    return dayjs(at).tz(this.timezone).startOf('day').toDate();
  }

  /** Lunes 00:00 hora del gimnasio de la semana de `at`. */
  startOfWeek(at: Date = new Date()): Date {
    const d = dayjs(at).tz(this.timezone).startOf('day');
    return d.subtract((d.day() + 6) % 7, 'day').toDate();
  }

  /** Día 1 a las 00:00 hora del gimnasio del mes de `at`. */
  startOfMonth(at: Date = new Date()): Date {
    return dayjs(at).tz(this.timezone).startOf('month').toDate();
  }

  /** Suma días en la zona del gimnasio (respeta cambios de horario). */
  addDays(at: Date, days: number): Date {
    return dayjs(at).tz(this.timezone).add(days, 'day').toDate();
  }

  /**
   * Fin de un periodo de `months` meses calendario que empieza el día `from`:
   * 15 ene → 14 feb. Si el día de inicio no existe en el mes final,
   * cubre hasta el último día de ese mes: 31 ene → 28 feb.
   */
  monthlyEnd(from: Date, months = 1): Date {
    const start = dayjs(from).tz(this.timezone).startOf('day');
    const target = start.add(months, 'month');
    const clamped = target.date() !== start.date();
    return (clamped ? target : target.subtract(1, 'day')).endOf('day').toDate();
  }
}

@Global()
@Module({
  providers: [TimeService],
  exports: [TimeService],
})
export class TimeModule {}
