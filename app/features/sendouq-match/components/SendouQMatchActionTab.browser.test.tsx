import { createSignal, createStore } from "solid-js";
import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { SendouTabs } from "~/components/elements/Tabs";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import type { SendouQMatchData } from "../api/q-match-queries";
import {
	SendouQMatchContext,
	SendouQMatchReportedWeaponsContext,
} from "../q-match-hooks";
import { SendouQMatchActionTab } from "./SendouQMatchActionTab";

const VIEWER_ID = 1;
const ALPHA_ID = 10;
const BRAVO_ID = 20;

const member = (id: number) => ({
	id,
	username: `Player ${id}`,
	weapons: [{ weaponSplId: 40, isFavorite: false }],
});

const REPORTED_MATCH = {
	match: {
		id: 1,
		createdAt: 1_700_000_000,
		isLocked: false,
		isCanceled: false,
		cancelRequestedByUserId: null,
		mapList: [1, 2, 3, 4].map((stageId) => ({
			id: stageId,
			stageId,
			mode: "SZ",
			winnerGroupId: ALPHA_ID,
			reportedAt: 1_700_000_000,
			reportedByUserId: VIEWER_ID,
		})),
		groupAlpha: {
			id: ALPHA_ID,
			team: null,
			matchmade: false,
			members: [1, 2, 3, 4].map(member),
		},
		groupBravo: {
			id: BRAVO_ID,
			team: null,
			matchmade: false,
			members: [5, 6, 7, 8].map(member),
		},
	},
	ingestedScoreboards: [],
	hasJoinedNewGroup: false,
	someGroupMemberHasJoinedNewGroup: false,
	isOffSeason: false,
} as unknown as SendouQMatchData;

const submitButton = () => page.getByTestId("submit-weapon-button");

describe("SendouQMatchActionTab", () => {
	test("keeps the picked weapon when the other team confirms the score", async () => {
		const [data, setData] = createStore(structuredClone(REPORTED_MATCH));
		const [reportedWeapons] = createSignal(null);

		await render(
			() => (
				<SendouQMatchContext value={data}>
					<SendouQMatchReportedWeaponsContext value={reportedWeapons}>
						<SendouTabs selectedKey={TAB_KEYS.ACTION}>
							<SendouQMatchActionTab
								ownTeamId={ALPHA_ID}
								reportedCount={4}
								viewerSide="ALPHA"
							/>
						</SendouTabs>
					</SendouQMatchReportedWeaponsContext>
				</SendouQMatchContext>
			),
			{
				user: {
					id: VIEWER_ID,
					roles: [],
					preferences: { weaponReportDefaultOpen: true },
				} as unknown as LoggedInUser,
			},
		);
		const undoReportButton = page.getByRole("button", { name: "Undo report" });
		await expect.element(undoReportButton).toBeVisible();
		await page
			.getByRole("button", { name: "Splattershot", exact: true })
			.click();
		await expect.element(submitButton()).toBeEnabled();

		setData((draft) => {
			draft.match.isLocked = true;
		});

		await expect.element(undoReportButton).not.toBeInTheDocument();
		await expect.element(submitButton()).toBeEnabled();
	});
});
