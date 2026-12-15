"use server";

import { reload } from "@solidjs/web";
import * as v from "valibot";
import { defineMutation } from "~/form/mutation.server";
import * as CalendarFeedRepository from "../CalendarFeedRepository.server";
import * as queries from "./events-queries";

/** Creates the viewer's personal calendar feed, or replaces its secret, which stops the old feed URL working. */
export const generateCalendarFeedToken = defineMutation(v.void(), async () => {
	await CalendarFeedRepository.upsertOwnToken();

	return reload({ revalidate: [queries.calendarFeedToken.key] });
});
