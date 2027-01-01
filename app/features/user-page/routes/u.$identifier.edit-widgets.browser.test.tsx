import { Loading } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { SendouToastRegion } from "~/components/elements/Toast";
import { pendingMutations } from "~/hooks/useMutation";
import { localTimeZone } from "~/utils/dates";
import { render } from "~/utils/test-render";
import type { UserPageLayoutData } from "../api/user-page-queries";
import { UserPageLayoutContext } from "../user-page-hooks";
import EditWidgetsPage from "./u.$identifier.edit-widgets";

const mocks = vi.hoisted(() => ({
	saveWidgets: vi.fn(),
	currentWidgets: vi.fn(
		() => [{ id: "bio", settings: { bio: "Hello" } }] as unknown[],
	),
}));

vi.mock("../api/user-page-queries", () => ({
	widgetsForm: async () => ({
		currentWidgets: mocks.currentWidgets(),
		ownedBadges: [],
		ownedTrophies: [],
		authoredTrophies: [],
	}),
}));
vi.mock("../api/user-page-mutations", () => ({
	saveWidgets: mocks.saveWidgets,
}));

const LAYOUT_DATA = {
	user: { id: 1, username: "user", customUrl: null },
} as unknown as UserPageLayoutData;

async function saveAnsweredWith(answer: unknown) {
	mocks.saveWidgets.mockResolvedValueOnce(answer);

	const screen = await render(() => <EditWidgetsPage />, {
		wrapper: (props) => (
			<UserPageLayoutContext value={() => LAYOUT_DATA}>
				<Loading>{props.children}</Loading>
				<SendouToastRegion />
			</UserPageLayoutContext>
		),
	});
	await screen.getByRole("button", { name: "Save" }).click();
	await expect.poll(() => mocks.saveWidgets).toHaveBeenCalled();
	await expect.poll(() => pendingMutations()).toBe(0);

	return screen;
}

describe("EditWidgetsPage", () => {
	test("shows no error once the widgets were saved", async () => {
		const screen = await saveAnsweredWith(null);

		expect(screen.getByRole("alert").all()).toHaveLength(0);
	});

	test("tells when the widgets were refused", async () => {
		const screen = await saveAnsweredWith({
			fieldErrors: { widgets: "user:widgets.saveError" },
		});

		await expect
			.element(screen.getByText("Saving failed", { exact: false }))
			.toBeVisible();
	});

	test("sends an edited countdown date as an instant", async () => {
		mocks.currentWidgets.mockReturnValueOnce([
			{
				id: "countdown",
				settings: {
					title: "Party",
					date: Temporal.Instant.from("2027-01-01T12:00:00Z"),
				},
			},
		]);
		mocks.saveWidgets.mockClear();
		mocks.saveWidgets.mockResolvedValueOnce(null);

		const screen = await render(() => <EditWidgetsPage />, {
			wrapper: (props) => (
				<UserPageLayoutContext value={() => LAYOUT_DATA}>
					<Loading>{props.children}</Loading>
				</UserPageLayoutContext>
			),
		});
		await screen.getByTestId("widget-settings-countdown").click();
		await screen.getByLabelText("Date").fill("2027-06-01T12:00");
		await screen.getByRole("button", { name: "Save" }).click();
		await expect.poll(() => mocks.saveWidgets).toHaveBeenCalled();

		expect(mocks.saveWidgets.mock.lastCall?.[0]).toEqual({
			widgets: [
				{
					id: "countdown",
					settings: {
						title: "Party",
						date: Temporal.PlainDateTime.from("2027-06-01T12:00")
							.toZonedDateTime(localTimeZone())
							.toInstant(),
					},
				},
			],
		});
	});
});
