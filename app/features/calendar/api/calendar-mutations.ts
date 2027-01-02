"use server";

import { redirect } from "@solidjs/web";
import * as v from "valibot";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineMutation } from "~/form/mutation.server";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import { calendarPage } from "../calendar-urls";
import * as queries from "./calendar-queries";

/** Saves the filters as the ones the calendar starts from for the viewer, and goes to the week viewed to show them. */
export const saveFiltersAsDefault = defineMutation(
	v.object({
		filters: calendarFiltersSearchParamsSchema,
		dayViewed: v.nullable(v.instance(Temporal.PlainDate)),
	}),
	async ({ filters, dayViewed }) => {
		await UserRepository.updateOwnPreferences({
			defaultCalendarFilters: filters,
		});

		return redirect(calendarPage({ dayViewed: dayViewed ?? undefined }), {
			revalidate: [queries.calendarWeek.key],
		});
	},
);
