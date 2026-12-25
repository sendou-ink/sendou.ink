export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };

export type Result<T, E> = Ok<T> | Err<E>;

export function ok<T>(value: T): Ok<T> {
	return { ok: true, value };
}

export function err<E>(error: E): Err<E> {
	return { ok: false, error };
}

export function unwrapOr<T, D>(
	result: Result<T, unknown>,
	defaultValue: D,
): T | D {
	return result.ok ? result.value : defaultValue;
}

export function unwrap<T>(result: Result<T, unknown>): T {
	if (!result.ok) {
		throw new Error(`Expected Ok, got Err: ${JSON.stringify(result.error)}`);
	}

	return result.value;
}

/**
 * Returns the error value. Throws if the result is an `Ok`.
 * @internal
 */
export function unwrapErr<E>(result: Result<unknown, E>): E {
	if (result.ok) {
		throw new Error("Expected Err, got Ok");
	}

	return result.error;
}
