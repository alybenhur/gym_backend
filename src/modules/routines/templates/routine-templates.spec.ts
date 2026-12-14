import { slugify } from '../../../common/utils';
import { EXERCISES } from '../../exercises/seed/catalog.seed';
import {
  ROUTINE_TEMPLATES,
  templateForDays,
  templateSlugs,
} from './routine-templates.data';

describe('plantillas de rutinas', () => {
  it('todos los ejercicios existen en el catálogo base', () => {
    const catalog = new Set(EXERCISES.map((e) => slugify(e.name)));
    expect(templateSlugs().filter((s) => !catalog.has(s))).toEqual([]);
  });

  it('los días de cada plantilla coinciden con sus días por semana', () => {
    for (const t of ROUTINE_TEMPLATES) {
      const days = t.days.flatMap((d) => d.daysOfWeek);
      expect(days).toHaveLength(t.daysPerWeek);
      expect(new Set(days).size).toBe(days.length);
    }
  });

  it('recomienda según los días disponibles', () => {
    expect(templateForDays(1).daysPerWeek).toBe(2);
    expect(templateForDays(4).daysPerWeek).toBe(4);
    expect(templateForDays(7).daysPerWeek).toBe(6);
  });
});
