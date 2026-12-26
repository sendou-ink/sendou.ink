import { requireUser } from "~/features/auth/core/user.server";
import { tournamentSharedCached } from "~/features/tournament-bracket/core/Tournament.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import type { SerializeFrom } from "~/utils/types";
import { venueSearchSearchParams } from "../calendar-search-params";
import * as EventOrganizations from "../core/EventOrganizations.server";
import * as VenueSearch from "../core/VenueSearch.server";

export type VenueSearchResponse = SerializeFrom<typeof GET>;

export const GET = async ({ request }: HandlerArgs) => {
	const user = requireUser();
	const { q: query, tournamentId } = venueSearchSearchParams.parse(request);

	const canSearch =
		user.roles.includes("TOURNAMENT_ADDER") ||
		user.roles.includes("CALENDAR_EVENT_ADDER") ||
		(await EventOrganizations.findValid(user.id, false)).length > 0 ||
		(tournamentId !== null &&
			(await tournamentSharedCached(tournamentId)).canEditEventInfo(user));

	if (!canSearch) {
		return { results: [], isUnavailable: false, query };
	}

	const results = await VenueSearch.search({ query, userId: user.id });

	return { results: results ?? [], isUnavailable: results === null, query };
};
