import { createSignal, createStore } from "solid-js";
import { describe, expect, test, vi } from "vitest";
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

const mocks = vi.hoisted(() => ({
	reportScore: () => Promise.resolve(),
}));
vi.mock("../api/q-match-mutations", async (importOriginal) => ({
	...(await importOriginal<typeof import("../api/q-match-mutations")>()),
	reportScore: () => mocks.reportScore(),
}));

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

	test("keeps the picked weapon when someone else reports a map", async () => {
		const unreported = structuredClone(REPORTED_MATCH);
		for (const map of unreported.match.mapList) map.winnerGroupId = null;
		const [data, setData] = createStore(unreported);
		const [reportedCount, setReportedCount] = createSignal(0);

		await render(
			() => (
				<SendouQMatchContext value={data}>
					<SendouQMatchReportedWeaponsContext value={() => null}>
						<SendouTabs selectedKey={TAB_KEYS.ACTION}>
							<SendouQMatchActionTab
								currentMap={{ stageId: 1, mode: "SZ" }}
								ownTeamId={ALPHA_ID}
								reportedCount={reportedCount()}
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
		await page
			.getByRole("button", { name: "Splattershot", exact: true })
			.click();
		await expect.element(submitButton()).toBeEnabled();

		setData((draft) => {
			draft.match.mapList[0]!.winnerGroupId = BRAVO_ID;
		});
		setReportedCount(1);

		await expect
			.element(page.getByRole("button", { name: "Undo report" }))
			.toBeEnabled();
		await expect.element(submitButton()).toBeEnabled();
	});

	test("a map change waits before the next report only when someone else made it", async () => {
		const answer = Promise.withResolvers<void>();
		mocks.reportScore = () => answer.promise;
		const unreported = structuredClone(REPORTED_MATCH);
		for (const map of unreported.match.mapList) map.winnerGroupId = null;
		const [reportedCount, setReportedCount] = createSignal(0);

		await render(
			() => (
				<SendouQMatchContext value={unreported}>
					<SendouQMatchReportedWeaponsContext value={() => null}>
						<SendouTabs selectedKey={TAB_KEYS.ACTION}>
							<SendouQMatchActionTab
								currentMap={{ stageId: 1, mode: "SZ" }}
								ownTeamId={ALPHA_ID}
								reportedCount={reportedCount()}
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
					preferences: {},
				} as unknown as LoggedInUser,
			},
		);
		const reportButton = page.getByTestId("report-score-button");
		const winner = page.getByRole("radio", { name: "Group Alpha" });

		await page.getByTestId("winner-radio-1").click();
		await reportButton.click();
		await expect.element(winner).toBeDisabled();
		// the call ends before the count it moved the match to arrives
		answer.resolve();
		await expect.element(winner).toBeEnabled();
		setReportedCount(1);

		await expect.element(winner).not.toBeChecked();
		// not polled for, the wait would pass on its own
		expect(reportButton.element().textContent).toBe("Submit");

		setReportedCount(2);

		await expect.element(reportButton).toHaveTextContent(/^Submit \(\d+\)$/);
	});
});
