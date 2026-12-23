import { holdRevalidationsDuring } from "~/features/chat/revalidation-scope";
import { useFetcher } from "~/glue/fetcher";
import {
	type ActionsOf,
	type FieldsOf,
	serializeFieldValue,
} from "~/utils/action-schemas";
import type { AnySchema } from "~/utils/schema";

// XXX: goes with the helpdesk pages, the last ones submitting to a route action
interface UseActionSubmitOptions {
	/** Route to submit to, an accessor when it can change. Defaults to the current route. */
	action?: string | (() => string);
}

/**
 * Programmatic `<ActionButton>`: submits an `_action` mutation type checked against the route's schema,
 * e.g. `submit("DELETE_FRIEND", { friendshipId })`. `state` is an accessor of the fetcher's state.
 */
export function useActionSubmit<TSchema extends AnySchema>(
	_schema: TSchema,
	opts?: UseActionSubmitOptions,
) {
	const fetcher = useFetcher();
	const actionPath = () =>
		typeof opts?.action === "function" ? opts.action() : opts?.action;

	const submit = <const TAction extends ActionsOf<TSchema>>(
		action: TAction,
		// biome-ignore lint/complexity/noBannedTypes: {} models "branch with no extra fields"
		...rest: {} extends FieldsOf<TSchema, TAction>
			? [fields?: FieldsOf<TSchema, TAction>]
			: [fields: FieldsOf<TSchema, TAction>]
	) => {
		const fields = (rest[0] ?? {}) as Record<string, unknown>;

		const payload: Record<string, string> = { _action: action };
		for (const [name, value] of Object.entries(fields)) {
			if (value === undefined || value === null) continue;
			payload[name] = serializeFieldValue(value);
		}
		void holdRevalidationsDuring(() =>
			fetcher.submit(payload, { method: "post", action: actionPath() }),
		);
	};

	return { submit, state: fetcher.state };
}
