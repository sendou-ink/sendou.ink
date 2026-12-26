import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import * as CalendarFeedRepository from "../CalendarFeedRepository.server";
import * as UserEvents from "../core/UserEvents.server";

export const userEvents = query(async () => {
	"use server";

	const user = requireUser();

	return UserEvents.byCategory(user.id);
}, "userEvents");

/** The secret of the viewer's personal calendar feed, `null` until they create one. */
export const calendarFeedToken = query(async () => {
	"use server";

	requireUser();

	return (await CalendarFeedRepository.findOwnToken()) ?? null;
}, "calendarFeedToken");
