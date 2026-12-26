import * as R from "remeda";
import * as v from "valibot";
import type { CastAccount } from "~/db/tables-json";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { resolveCastAccount } from "~/features/live-streams/core/resolve-cast-account.server";
import * as StreamAccountInput from "~/features/live-streams/core/StreamAccountInput";
import { superTransformAsync } from "~/utils/schema";
import { adminStreamFormSchema } from "./tournament-admin-staff-schemas";

type AdminStreamFormValues = v.InferOutput<typeof adminStreamFormSchema>;

/**
 * {@link adminStreamFormSchema} with the inputs resolved to unique cast accounts, unknown YouTube channels surfacing as field errors.
 * @internal
 */
export function adminStreamFormSchemaServer({
	currentCastAccounts,
}: {
	currentCastAccounts: CastAccount[];
}) {
	return v.pipeAsync(
		adminStreamFormSchema,
		resolveCastAccounts(currentCastAccounts),
	);
}

/**
 * The cast accounts of values {@link adminStreamFormSchema} already parsed resolved as {@link adminStreamFormSchemaServer}
 * does, for a form mutation that loads the tournament after parsing them.
 */
export function resolvedCastAccountsSchema({
	currentCastAccounts,
}: {
	currentCastAccounts: CastAccount[];
}) {
	return v.pipeAsync(
		v.custom<AdminStreamFormValues>(() => true),
		resolveCastAccounts(currentCastAccounts),
	);
}

function resolveCastAccounts(currentCastAccounts: CastAccount[]) {
	return superTransformAsync(async (data: AdminStreamFormValues, ctx) => {
		const resolved = await Promise.all(
			data.castAccounts.map((input) => {
				const parsed = StreamAccountInput.parse(input);
				return parsed ? resolveCastAccount(parsed, currentCastAccounts) : null;
			}),
		);

		const castAccounts: CastAccount[] = [];
		for (const [index, castAccount] of resolved.entries()) {
			if (!castAccount) {
				ctx.addIssue({
					message: "forms:errors.youtubeChannelNotFound",
					path: ["castAccounts", index],
				});
				continue;
			}

			castAccounts.push(castAccount);
		}

		return { castAccounts: R.uniqueBy(castAccounts, LiveStream.key) };
	});
}
