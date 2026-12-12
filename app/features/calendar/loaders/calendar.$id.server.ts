import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import type { LoaderFunctionArgs } from "~/utils/http";
import { redirect } from "~/utils/http";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { tournamentPage } from "~/utils/urls";

export const loader = async (args: LoaderFunctionArgs) => {
	const params = parseParams({
		params: args.params,
		schema: idObject,
	});
	const event = notFoundIfNullish(
		await CalendarRepository.findById(params.id, {
			includeMapPool: true,
			includeBadgePrizes: true,
		}),
	);

	if (event.tournamentId) {
		throw redirect(tournamentPage(event.tournamentId));
	}

	return {
		event,
		results: await CalendarRepository.findResultsByEventId(params.id),
	};
};
