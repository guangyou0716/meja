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

/**
 * The shop's own translations of the name params of a message, by param: e.g. `{ name: { zh:
 * '美禄 (Milo)' } }` for `params.name === 'Milo'`. A UI shows `params[p]` when a language is
 * missing, so only names that have translations are listed.
 */
export type ParamNames = Readonly<Record<string, Readonly<Partial<Record<string, string>>>>>;

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly key: MessageKey;
  readonly params: MessageParams;
  readonly paramNames: ParamNames;

  constructor(
    code: DomainErrorCode,
    message: string,
    key: MessageKey,
    params: MessageParams = {},
    paramNames: ParamNames = {}
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.key = key;
    this.params = params;
    this.paramNames = paramNames;
  }
}

/** Builds `ParamNames` from params whose thing may have no translations (those are left out). */
export function paramNames(
  byParam: Readonly<Record<string, Readonly<Partial<Record<string, string>>> | undefined>>
): ParamNames {
  const out: Record<string, Readonly<Partial<Record<string, string>>>> = {};
  for (const [param, names] of Object.entries(byParam)) if (names) out[param] = names;
  return out;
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
  params: MessageParams = {},
  names: ParamNames = {}
): Result<T> {
  return { ok: false, error: new DomainError(code, message, key, params, names) };
}
