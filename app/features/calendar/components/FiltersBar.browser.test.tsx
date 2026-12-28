import { createMemo, Loading } from "solid-js";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { render } from "~/utils/test-render";
import type { CalendarWeekData } from "../api/calendar-queries";
import { calendarSearchParams } from "../calendar-search-params";
import { FiltersBar } from "./FiltersBar";

describe("FiltersBar", () => {
	test("empties the organizer field right away while the filtered events load", async () => {
		const answers: Array<() => void> = [];

		/** Loads its data again whenever a filter changes, as the calendar page does. */
		function Calendar() {
			const searchParams = useLocationSearchParams(calendarSearchParams);
			const data = createMemo(async () => {
				const filters = searchParams();
				if (!filters.useDefaults) {
					await new Promise<void>((resolve) => answers.push(resolve));
				}

				return { filters } as unknown as CalendarWeekData;
			});

			return <FiltersBar data={data()} />;
		}

		const screen = await render(() => <Calendar />, {
			user: { id: 1 } as LoggedInUser,
			wrapper: (props) => <Loading>{props.children}</Loading>,
		});
		await screen.getByTestId("add-filter-button").click();
		await screen.getByTestId("menu-item-organizers-filter").click();
		const field = screen.getByRole("textbox").first();

		await field.fill("abc");
		await userEvent.keyboard("{Enter}");
		await expect.poll(() => answers.length).toBe(1);
		await expect.element(field).toHaveValue("");

		await userEvent.keyboard("def{Enter}");
		await expect.poll(() => answers.length).toBe(2);
		for (const answer of answers) answer();

		await expect
			.element(screen.getByRole("button", { name: "Remove abc" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Remove def" }))
			.toBeVisible();
	});
});
