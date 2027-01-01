import { beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type * as NavShortcuts from "~/components/layout/NavShortcuts";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { QuickAccessEditor } from "./QuickAccessEditor";

const mocks = vi.hoisted(() => ({
	updateQuickAccess: vi.fn(async (_keys: string[] | null) => {}),
}));

vi.mock("../api/settings-mutations", () => ({
	updateQuickAccess: mocks.updateQuickAccess,
}));

/** Rendered without layout data, so no team or organization can be shown. */
function renderEditor(quickAccess?: NavShortcuts.Key[]) {
	const user = {
		id: 1,
		username: "Tester",
		customUrl: null,
		roles: [],
		preferences: { quickAccess },
	} as unknown as LoggedInUser;

	return render(() => <QuickAccessEditor user={user} />, { user });
}

describe("QuickAccessEditor", () => {
	beforeEach(() => {
		mocks.updateQuickAccess.mockClear();
	});

	test("adding to the default icons saves them with the new one last", async () => {
		const screen = await renderEditor();

		await screen.getByRole("button", { name: "Tester" }).click();

		const saved = mocks.updateQuickAccess.mock.calls[0][0];
		expect(saved?.[0]).toBe("sendouq");
		expect(saved?.at(-1)).toBe("profile");
	});

	describe("keeps a saved team that can't be shown at the moment", () => {
		test("when adding", async () => {
			const screen = await renderEditor(["team-1", "plans"]);

			await screen.getByRole("button", { name: "Builds" }).click();

			expect(mocks.updateQuickAccess).toHaveBeenCalledExactlyOnceWith([
				"team-1",
				"plans",
				"builds",
			]);
		});

		test("when removing", async () => {
			const screen = await renderEditor(["team-1", "plans", "builds"]);

			await screen.getByRole("button", { name: "Remove Planner" }).click();

			expect(mocks.updateQuickAccess).toHaveBeenCalledExactlyOnceWith([
				"team-1",
				"builds",
			]);
		});

		test("when reordering", async () => {
			const screen = await renderEditor(["team-1", "plans", "builds"]);

			const handle = screen.getByRole("button", {
				name: "Builds (drag to reorder)",
			});
			(handle.element() as HTMLElement).focus();
			await userEvent.keyboard(" {ArrowLeft}{ArrowUp} ");

			await vi.waitFor(() =>
				expect(mocks.updateQuickAccess).toHaveBeenCalledExactlyOnceWith([
					"builds",
					"plans",
					"team-1",
				]),
			);
		});
	});
});
