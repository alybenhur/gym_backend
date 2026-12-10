import { definedOnly, normalizeText, slugify } from './utils';

describe('utilidades de texto', () => {
  it('quita tildes y mayúsculas', () => {
    expect(normalizeText(' Jalón al PECHO ')).toBe('jalon al pecho');
    expect(normalizeText('Cuádriceps y glúteos, ñandú')).toBe(
      'cuadriceps y gluteos, nandu',
    );
  });

  it('arma slugs para URLs', () => {
    expect(slugify('Press de banca con barra')).toBe(
      'press-de-banca-con-barra',
    );
    expect(slugify('Elevación de talones (sentado)')).toBe(
      'elevacion-de-talones-sentado',
    );
  });

  it('descarta campos sin valor', () => {
    expect(definedOnly({ a: 1, b: undefined, c: null })).toEqual({
      a: 1,
      c: null,
    });
  });
});
