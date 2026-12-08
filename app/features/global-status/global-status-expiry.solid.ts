// twin-of: global-status-expiry.ts@8c3538557494
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
} from "solid-js";
import type { GlobalStatus } from "./global-status-types";

/**
 * Whether a queued group has gone inactive since the server resolved the
 * status. Expiry is exactly what happens to a user who sits still, leaving no
 * navigation or event to refresh the status by, so the browser times it out.
 */
export function useHasSqGroupExpired(
	status: Accessor<GlobalStatus | null>,
): Accessor<boolean> {
	const expiresAt = createMemo(() => {
		const current = status();
		return current?.state === "SQ_QUEUED" ? current.expiresAt : undefined;
	});

	const [hasExpired, setHasExpired] = createSignal(false);

	createEffect(expiresAt, (expiry) => {
		if (expiry === undefined) return;

		const msLeft = expiry - Date.now();
		if (msLeft <= 0) {
			setHasExpired(true);
			return;
		}

		setHasExpired(false);
		const timeout = setTimeout(() => setHasExpired(true), msLeft);

		return () => clearTimeout(timeout);
	});

	return () => expiresAt() !== undefined && hasExpired();
}
