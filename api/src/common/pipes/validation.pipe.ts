import { type ValidationError, ValidationPipe } from '@nestjs/common';
import { validationFailed } from '../errors/app-exception.js';

export interface FieldError {
  field: string;
  message: string;
}

const flatten = (errors: ValidationError[], parent = ''): FieldError[] =>
  errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) => ({
      field: path,
      message,
    }));
    return [...own, ...flatten(error.children ?? [], path)];
  });

/**
 * The single request-validation pipe: strips unknown properties, rejects
 * payloads that carry them, and reports field errors in the standard envelope.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    stopAtFirstError: false,
    exceptionFactory: (errors) =>
      validationFailed('Request validation failed', flatten(errors)),
  });
}
