export type DomainErrorCode =
  | 'invalid_shop'
  | 'invalid_input'
  | 'not_found'
  | 'unavailable'
  | 'invalid_choice'
  | 'key_reused'
  | 'invalid_transition';

/**
 * A stable key for each user-facing message, so a UI can show it in the chosen language. The
 * English `message` is for logs and tests.
 */
export type MessageKey =
  | 'duplicate_id'
  | 'id_required'
  | 'name_required'
  | 'price_invalid'
  | 'stall_unknown'
  | 'choice_group_invalid'
  | 'table_unknown'
  | 'cart_empty'
  | 'cart_too_big'
  | 'item_unknown'
  | 'stall_closed'
  | 'sold_out'
  | 'qty_invalid'
  | 'note_too_long'
  | 'choice_missing'
  | 'choice_too_many'
  | 'choice_unknown'
  | 'choice_group_unknown'
  | 'time_invalid'
  | 'client_key_invalid'
  | 'client_key_reused'
  | 'ticket_unknown'
  | 'ticket_bad_step'
  | 'cancel_reason_required'
  | 'cancel_only_new';

export type MessageParams = Readonly<Record<string, string | number>>;

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly key: MessageKey;
  readonly params: MessageParams;

  constructor(code: DomainErrorCode, message: string, key: MessageKey, params: MessageParams = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.key = key;
    this.params = params;
  }
}

export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: DomainError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T = never>(
  code: DomainErrorCode,
  message: string,
  key: MessageKey,
  params: MessageParams = {}
): Result<T> {
  return { ok: false, error: new DomainError(code, message, key, params) };
}
