import { Loading } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { SendouToastRegion } from "~/components/elements/Toast";
import { pendingMutations } from "~/hooks/useMutation";
import { render } from "~/utils/test-render";
import type { UserPageLayoutData } from "../api/user-page-queries";
import { UserPageLayoutContext } from "../user-page-hooks";
import EditWidgetsPage from "./u.$identifier.edit-widgets";

const mocks = vi.hoisted(() => ({ saveWidgets: vi.fn() }));

vi.mock("../api/user-page-queries", () => ({
	widgetsForm: async () => ({
		currentWidgets: [{ id: "bio", settings: { bio: "Hello" } }],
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
});
