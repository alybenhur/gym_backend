import { ConfigService } from '@nestjs/config';
import { TimeService } from './time.service';

describe('TimeService (America/Bogota, UTC-5)', () => {
  const time = new TimeService(
    new ConfigService({ GYM_TIMEZONE: 'America/Bogota' }),
  );
  // 10 dic 03:00 UTC = 9 dic 22:00 en Bogotá
  const lateNight = new Date('2026-12-10T03:00:00Z');

  it('usa el día local del gimnasio, no el de UTC', () => {
    expect(time.dateKey(lateNight)).toBe('2026-12-09');
  });

  it('el fin del día es a las 23:59:59.999 hora de Bogotá', () => {
    expect(time.endOfDay(lateNight).toISOString()).toBe(
      '2026-12-10T04:59:59.999Z',
    );
  });

  describe('mes calendario', () => {
    // Fechas a mediodía de Bogotá (17:00 UTC) para no depender de la hora.
    const at = (d: string) => new Date(`${d}T17:00:00Z`);
    const end = (from: string, months = 1) =>
      time.dateKey(time.monthlyEnd(at(from), months));

    it('15 ene → 14 feb', () => expect(end('2027-01-15')).toBe('2027-02-14'));
    it('9 dic → 8 ene (cambio de año)', () =>
      expect(end('2026-12-09')).toBe('2027-01-08'));
    it('31 ene → 28 feb', () => expect(end('2027-01-31')).toBe('2027-02-28'));
    it('31 ene → 29 feb en año bisiesto', () =>
      expect(end('2028-01-31')).toBe('2028-02-29'));
    it('31 mar → 30 abr', () => expect(end('2027-03-31')).toBe('2027-04-30'));
    it('1 feb → 28 feb', () => expect(end('2027-02-01')).toBe('2027-02-28'));
    it('3 meses: 10 ene → 9 abr', () =>
      expect(end('2027-01-10', 3)).toBe('2027-04-09'));
    it('termina a las 23:59:59.999 de Bogotá', () =>
      expect(time.monthlyEnd(at('2027-01-15')).toISOString()).toBe(
        '2027-02-15T04:59:59.999Z',
      ));
    it('el inicio del día es 00:00 de Bogotá', () =>
      expect(time.startOfDay(lateNight).toISOString()).toBe(
        '2026-12-09T05:00:00.000Z',
      ));
  });

  it('suma días locales (prueba de 5 días = hoy + 4)', () => {
    expect(time.endOfDay(lateNight, 4).toISOString()).toBe(
      '2026-12-14T04:59:59.999Z',
    );
  });

  describe('semana y mes', () => {
    it('la semana empieza el lunes a medianoche de Bogotá', () => {
      // Domingo 13 dic 2026, 23:30 en Bogotá = lunes 14 dic 04:30 UTC.
      const sunday = new Date('2026-12-14T04:30:00Z');
      expect(time.startOfWeek(sunday).toISOString()).toBe(
        '2026-12-07T05:00:00.000Z',
      );
      // Lunes 14 dic 00:00 en Bogotá: ya es la semana nueva.
      const monday = new Date('2026-12-14T05:00:00Z');
      expect(time.startOfWeek(monday).toISOString()).toBe(
        '2026-12-14T05:00:00.000Z',
      );
    });

    it('el mes empieza el día 1 a medianoche de Bogotá', () => {
      // 1 ene 2027 02:00 UTC todavía es 31 dic en Bogotá.
      expect(
        time.startOfMonth(new Date('2027-01-01T02:00:00Z')).toISOString(),
      ).toBe('2026-12-01T05:00:00.000Z');
    });
  });
});
