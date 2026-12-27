/**
 * Mutation server functions. They are defined in a feature's `api/*-mutations.ts`, a module with `"use server"` at its top so the wrapper runs on the server as part of each
 * function. Anyone can call a server function with any argument, whatever its TypeScript type says, so the wrapper
 * requires a logged in user and parses the argument with the schema before the handler runs.
 */
import { respond } from "@solidjs/web";
import * as v from "valibot";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { requireUser } from "~/features/auth/core/user.server";
import { ConcurrentModificationError } from "~/utils/errors";
import { badRequest } from "~/utils/http-errors.server";
import type { AnySchema, AnySyncSchema } from "~/utils/schema";
import { fieldErrorsFromIssues } from "./parse.server";

type FieldErrors = Record<string, string>;

/** What `SendouForm` reads of a form mutation's answer: without field errors (or an error toast) the submit succeeded. */
export type FormMutationAnswer = { fieldErrors?: FieldErrors } | undefined;

/** Compile error for a `fieldErrors` key that is no field of the schema, its message would show nowhere. */
type WithKnownFields<TResult, TSchema extends AnySchema> = TResult extends {
	fieldErrors: infer TErrors;
}
	? string extends keyof TErrors
		? TResult
		: TResult & {
				fieldErrors: Record<
					Exclude<keyof TErrors, FieldPath<v.InferOutput<TSchema>>>,
					never
				>;
			}
	: TResult;

type FieldPath<TValues> =
	| KeyOfEach<TValues>
	| `${KeyOfEach<TValues>}[${string}`;

type KeyOfEach<T> = T extends unknown ? keyof T & string : never;

interface MutationContext {
	user: AuthenticatedUser;
}

/** What a caller passes: the schema's input, or its output when the input is `unknown` (a `preprocess`ed schema). */
export type MutationInput<TSchema extends AnySchema> =
	unknown extends v.InferInput<TSchema>
		? v.InferOutput<TSchema>
		: v.InferInput<TSchema>;

declare const FORM_MUTATION: unique symbol;

/** A mutation defined with `defineFormMutation`, the only kind `SendouForm`'s `mutation` takes. */
export type FormMutation<TValues> = ((values: TValues) => Promise<unknown>) & {
	readonly [FORM_MUTATION]: true;
};

/**
 * A mutation called with one argument, parsed with `schema` before `handler` runs: an argument that doesn't fit
 * answers with a 400 (the UI never sends such).
 *
 * @example
 * export const deleteBuild = defineMutation(id, async (buildId, { user }) => {
 * 	await BuildRepository.deleteById(buildId);
 * 	return reload({ revalidate: [queries.userBuilds.key] });
 * });
 */
export function defineMutation<TSchema extends AnySyncSchema, TResult>(
	schema: TSchema,
	handler: (
		input: v.InferOutput<TSchema>,
		context: MutationContext,
	) => Promise<TResult>,
) {
	return async (input: MutationInput<TSchema>): Promise<TResult> => {
		const user = requireUser();

		const parsed = v.safeParse(schema, input);
		if (!parsed.success) badRequest();

		return handler(parsed.output, { user });
	};
}

/**
 * {@link defineMutation} for what a logged out visitor may do too, e.g. a preference kept in a cookie.
 *
 * @example
 * export const setTheme = definePublicMutation(themeSchema, async (theme) => …);
 */
export function definePublicMutation<TSchema extends AnySyncSchema, TResult>(
	schema: TSchema,
	handler: (input: v.InferOutput<TSchema>) => Promise<TResult>,
) {
	return async (input: MutationInput<TSchema>): Promise<TResult> => {
		const parsed = v.safeParse(schema, input);
		if (!parsed.success) badRequest();

		return handler(parsed.output);
	};
}

/**
 * A mutation `SendouForm` calls with its values (its `mutation` prop), parsed with `schema` before `handler` runs:
 * invalid values answer with the field errors the form shows next to its fields.
 */
export function defineFormMutation<TSchema extends AnySchema, TResult>(
	schema: TSchema,
	handler: (
		values: v.InferOutput<TSchema>,
		context: MutationContext,
	) => Promise<TResult> & Promise<WithKnownFields<TResult, TSchema>>,
) {
	const mutation = async (
		values: MutationInput<TSchema>,
	): Promise<TResult | { fieldErrors: FieldErrors }> => {
		const user = requireUser();

		const parsed = await v.safeParseAsync(schema, values);
		if (!parsed.success) {
			return fieldErrors(fieldErrorsFromIssues([...parsed.issues]));
		}

		return handler(parsed.output, { user });
	};

	return mutation as typeof mutation & FormMutation<MutationInput<TSchema>>;
}

/**
 * The field errors a form mutation answers with. The page stays as it was, unless an error tells that it is out of
 * date (an option gone meanwhile): `revalidate` names the queries to refresh then.
 */
export function fieldErrors<TErrors extends FieldErrors>(
	errors: TErrors,
	{ revalidate = [] }: { revalidate?: string[] } = {},
) {
	return respond({ fieldErrors: errors }, { revalidate });
}

/**
 * Runs a mutation's work, answering with `refreshed()` instead when another request changed what it works on first
 * (a `ConcurrentModificationError`): the user acted on a page out of date, so it is refreshed to show the current
 * state rather than an error.
 *
 * @example
 * return refreshedOnConflict(async () => {
 * 	await SQGroupRepository.leaveGroup(user.id);
 * 	return redirect(SENDOUQ_PAGE);
 * }, () => reload({ revalidate: [queries.sqLookingGroups.key] }));
 */
export async function refreshedOnConflict<T>(
	run: () => Promise<T>,
	refreshed: () => T,
): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof ConcurrentModificationError) return refreshed();

		throw error;
	}
}
