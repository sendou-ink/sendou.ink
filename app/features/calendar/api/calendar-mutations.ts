"use server";

import { redirect } from "@solidjs/web";
import * as v from "valibot";
import { refreshUser } from "~/features/auth/core/user-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineMutation } from "~/form/mutation.server";
import { dayMonthYear } from "~/utils/schema";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import { calendarPage } from "../calendar-urls";
import * as queries from "./calendar-queries";

/** Saves the filters as the ones the calendar starts from for the viewer, and goes to the week viewed to show them. */
export const saveFiltersAsDefault = defineMutation(
	v.object({
		filters: calendarFiltersSearchParamsSchema,
		viewed: v.nullable(dayMonthYear),
	}),
	async ({ filters, viewed }) => {
		await UserRepository.updateOwnPreferences({
			defaultCalendarFilters: filters,
		});
		await refreshUser();

		return redirect(calendarPage({ dayMonthYear: viewed ?? undefined }), {
			revalidate: [queries.calendarWeek.key],
		});
	},
);
