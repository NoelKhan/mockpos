export type PosErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'INTERNAL_ERROR';

const STATUS_BY_CODE: Record<PosErrorCode, number> = {
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  NETWORK_ERROR: 503,
  INTERNAL_ERROR: 500,
};

export class PosError extends Error {
  readonly code: PosErrorCode;
  readonly field?: string;

  constructor(code: PosErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'PosError';
    this.code = code;
    this.field = field;
  }

  get status(): number {
    return STATUS_BY_CODE[this.code];
  }
}

export function isPosError(err: unknown): err is PosError {
  return err instanceof PosError;
}
