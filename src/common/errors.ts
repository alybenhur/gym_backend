import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Error con forma uniforme para la app: { statusCode, code, message, details? }.
 * `code` es estable y la app lo usa para decidir qué mostrar.
 */
export function appError(
  status: HttpStatus,
  code: string,
  message: string,
  details?: unknown,
): HttpException {
  const body: Record<string, unknown> = { statusCode: status, code, message };
  if (details !== undefined) body.details = details;
  return new HttpException(body, status);
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}
