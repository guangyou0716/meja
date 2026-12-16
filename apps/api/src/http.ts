import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import type { DomainError, DomainErrorCode, Result } from '@meja/domain';
import { BodyError } from './body';

const STATUS: Record<DomainErrorCode, number> = {
  invalid_input: HttpStatus.UNPROCESSABLE_ENTITY,
  invalid_choice: HttpStatus.UNPROCESSABLE_ENTITY,
  not_found: HttpStatus.NOT_FOUND,
  unavailable: HttpStatus.CONFLICT,
  key_reused: HttpStatus.CONFLICT,
  invalid_transition: HttpStatus.CONFLICT,
  // The shop data itself is broken: a server problem, not the caller's.
  invalid_shop: HttpStatus.INTERNAL_SERVER_ERROR
};

/**
 * The JSON a client gets for a refused request. `key`, `params` and `paramNames` are what the web
 * app's catalogs need to show the refusal in English, Malay or Chinese.
 */
export function domainErrorBody(e: DomainError) {
  return {
    error: {
      code: e.code,
      key: e.key,
      message: e.message,
      params: e.params,
      paramNames: e.paramNames
    }
  };
}

/** The value of an ok result, or the domain refusal as an HTTP error. */
export function unwrap<T>(r: Result<T>): T {
  if (r.ok) return r.value;
  throw new HttpException(domainErrorBody(r.error), STATUS[r.error.code]);
}

/** Runs a body parser; a shape problem becomes a 400. */
export function parse<T>(parser: (v: unknown) => T, body: unknown): T {
  try {
    return parser(body);
  } catch (e) {
    if (e instanceof BodyError) throw new BadRequestException(e.message);
    throw e;
  }
}
