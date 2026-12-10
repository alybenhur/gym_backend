import {
  HttpStatus,
  Injectable,
  PipeTransform,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { appError } from './errors';

const OBJECT_ID = /^[a-f\d]{24}$/i;

@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!OBJECT_ID.test(value)) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'INVALID_ID',
        'Identificador inválido',
      );
    }
    return value;
  }
}

function flattenErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; errors: string[] }[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints
      ? [{ field, errors: Object.values(e.constraints) }]
      : [];
    return [...own, ...flattenErrors(e.children ?? [], field)];
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      appError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Datos inválidos',
        flattenErrors(errors),
      ),
  });
}
