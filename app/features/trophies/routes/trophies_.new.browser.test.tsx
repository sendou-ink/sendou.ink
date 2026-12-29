import type { JSX } from "@solidjs/web";
import { Loading } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { compressTrophyModel } from "../trophies-utils";
import NewTrophyPage from "./trophies_.new";

const mocks = vi.hoisted(() => ({
	editableTrophyModel: vi.fn<(trophyId: number) => Promise<string>>(),
}));

vi.mock("../components/Trophy", () => ({
	Trophy: () => null,
	TrophyContextProvider: (props: { children: JSX.Element }) => props.children,
	useTrophiesUnsupported: () => () => false,
}));
vi.mock("../api/trophy-queries", () => ({
	trophySubmissions: async () => ({
		canReview: false,
		ownUnreviewedCount: 0,
		pendingTrophies: [],
	}),
	manageableTrophies: async () => ({
		editableTrophies: [trophy(1, "Sundae Cup"), trophy(2, "Monday Cup")],
		backfillTrophies: [],
		backfillSeries: [],
	}),
	editableTrophyModel: mocks.editableTrophyModel,
}));
vi.mock("../api/trophy-mutations", () => ({
	submitTrophy: async () => {},
	submitTrophyUpdate: async () => {},
}));

const trophy = (id: number, name: string) => ({
	id,
	name,
	organizationId: null,
	managerId: null,
	creatorId: null,
	permissions: { EDIT: [1] },
});

describe("NewTrophyPage", () => {
	test("reads the model of a trophy once it is picked for an update", async () => {
		mocks.editableTrophyModel.mockImplementation(async (trophyId) =>
			compressTrophyModel(`model of trophy ${trophyId}`),
		);
		const screen = await render(() => <NewTrophyPage />, {
			user: { id: 1 } as LoggedInUser,
			wrapper: (props) => <Loading>{props.children}</Loading>,
		});
		// the app's flex body would otherwise leave the page too narrow to click
		screen.container.style.width = "100%";
		const pickTrophy = async (name: string) => {
			await screen
				.getByRole("button", { name: "new.update.selectLabel" })
				.click();
			await screen.getByRole("option", { name }).click();
		};
		const model = screen.getByRole("textbox", { name: "3D model state" });

		await screen.getByRole("tab", { name: "Manage" }).click();
		expect(mocks.editableTrophyModel).not.toHaveBeenCalled();

		await pickTrophy("Sundae Cup");
		await expect.element(model).toHaveValue("model of trophy 1");

		await pickTrophy("Monday Cup");
		await expect.element(model).toHaveValue("model of trophy 2");
	});
});
