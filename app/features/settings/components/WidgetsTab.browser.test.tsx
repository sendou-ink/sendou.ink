import { Loading } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { SendouToastRegion } from "~/components/elements/Toast";
import { UnsavedChangesGuard } from "~/form/UnsavedChangesGuard";
import { pendingMutations } from "~/hooks/useMutation";
import { localTimeZone } from "~/utils/dates";
import { render } from "~/utils/test-render";
import { WidgetsTab } from "./WidgetsTab";

const mocks = vi.hoisted(() => ({
	saveWidgets: vi.fn(),
	currentWidgets: vi.fn(
		() => [{ id: "bio", settings: { bio: "Hello" } }] as unknown[],
	),
}));

vi.mock("~/features/user-page/api/user-page-queries", () => ({
	widgetsForm: async () => ({
		currentWidgets: mocks.currentWidgets(),
		ownedBadges: [],
		ownedTrophies: [],
		authoredTrophies: [],
	}),
}));
vi.mock("~/features/user-page/api/user-page-mutations", () => ({
	saveWidgets: mocks.saveWidgets,
}));

const SAVED = { toast: { message: "Widgets saved", variant: "success" } };

async function saveAnsweredWith(answer: unknown) {
	mocks.saveWidgets.mockResolvedValueOnce(answer);

	const screen = await render(() => <WidgetsTab />, {
		wrapper: (props) => (
			<div style={{ width: "600px" }}>
				<Loading>{props.children}</Loading>
				<SendouToastRegion />
			</div>
		),
	});
	await screen.getByRole("button", { name: "Save" }).click();
	await expect.poll(() => mocks.saveWidgets).toHaveBeenCalled();
	await expect.poll(() => pendingMutations()).toBe(0);

	return screen;
}

const isUnloadBlocked = () =>
	!window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

async function saveAddedWidgetAnsweredWith(answer: unknown) {
	mocks.saveWidgets.mockClear();
	mocks.saveWidgets.mockResolvedValueOnce(answer);

	const screen = await render(() => <WidgetsTab />, {
		wrapper: (props) => (
			<div style={{ width: "600px" }}>
				<Loading>{props.children}</Loading>
				<UnsavedChangesGuard />
			</div>
		),
	});
	await screen.getByTestId("add-widget-join-date").click();
	await expect.poll(isUnloadBlocked).toBe(true);

	await screen.getByRole("button", { name: "Save" }).click();
	await expect.poll(() => mocks.saveWidgets).toHaveBeenCalled();
	await expect.poll(() => pendingMutations()).toBe(0);

	return screen;
}

describe("WidgetsTab", () => {
	test("shows no error once the widgets were saved", async () => {
		const screen = await saveAnsweredWith(SAVED);

		expect(
			screen.getByText("Saving failed", { exact: false }).all(),
		).toHaveLength(0);
	});

	test("tells when the widgets were refused", async () => {
		const screen = await saveAnsweredWith({
			fieldErrors: { widgets: "user:widgets.saveError" },
		});

		await expect
			.element(screen.getByText("Saving failed", { exact: false }))
			.toBeVisible();
	});

	test("has nothing unsaved once the widgets were saved", async () => {
		await saveAddedWidgetAnsweredWith(SAVED);

		await expect.poll(isUnloadBlocked).toBe(false);
	});

	test("keeps the changes unsaved when the widgets were refused", async () => {
		const screen = await saveAddedWidgetAnsweredWith({
			fieldErrors: { widgets: "user:widgets.saveError" },
		});

		await expect
			.element(screen.getByText("Saving failed", { exact: false }))
			.toBeVisible();
		expect(isUnloadBlocked()).toBe(true);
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
		mocks.saveWidgets.mockResolvedValueOnce(SAVED);

		const screen = await render(() => <WidgetsTab />, {
			wrapper: (props) => <Loading>{props.children}</Loading>,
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
