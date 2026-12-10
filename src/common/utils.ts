/**
 * Minúsculas y sin tildes: "Jalón al Pecho" → "jalon al pecho".
 * Sirve para buscar sin importar tildes ni mayúsculas.
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Identificador legible para URLs: "Press de banca" → "press-de-banca". */
export function slugify(text: string): string {
  return normalizeText(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Copia solo los campos con valor. Los DTO tienen todos sus campos declarados
 * (aunque valgan undefined), y un `undefined` en una actualización borraría el dato.
 */
export function definedOnly<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
