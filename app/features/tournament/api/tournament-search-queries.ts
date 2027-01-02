import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as TournamentRepository from "../TournamentRepository.server";

const RECENT_WINDOW_DAYS = 7;

const tournamentSearchArgsSchema = v.object({
	query: v.pipe(v.string(), v.maxLength(100)),
	limit: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(25)),
	/** `"PAST"` for the tournaments that have started, `"RECENT"` for those of the past week and upcoming ones. */
	window: v.picklist(["PAST", "RECENT"]),
});

/** The tournaments named like `query`, for `TournamentSearch`. `null` for a logged out viewer. */
export const tournamentSearch = query(
	async (args: v.InferInput<typeof tournamentSearchArgsSchema>) => {
		"use server";
		const {
			query: text,
			limit,
			window,
		} = v.parse(tournamentSearchArgsSchema, args);

		if (!getUser() || !text) return null;

		return {
			tournaments: await TournamentRepository.searchByName({
				query: text,
				limit,
				...(window === "PAST"
					? { maxStartTime: Temporal.Now.instant() }
					: {
							minStartTime: Temporal.Now.instant().subtract({
								hours: 24 * RECENT_WINDOW_DAYS,
							}),
						}),
			}),
			query: text,
		};
	},
	"tournamentSearch",
);
