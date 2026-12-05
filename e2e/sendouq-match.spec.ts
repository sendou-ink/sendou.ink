import http from "node:http";
import type { Page } from "@playwright/test";
import { sub } from "date-fns";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import {
	e2eWebhookPort,
	expect,
	impersonate,
	runRoutine,
	test,
} from "./helpers/playwright";
import { createSendouQMatch } from "./helpers/sendouq";
import { ChatSidebar } from "./pages/layout/chat-sidebar";
import { SendouQLookingPage } from "./pages/sendouq/sendouq-looking-page";
import { SendouQMatchPage } from "./pages/sendouq/sendouq-match-page";
import { SendouQPage } from "./pages/sendouq/sendouq-page";

test.describe("SendouQ match page", () => {
	test("Score reporting: report, undo, weapon report, confirm", async ({
		page,
		factories,
	}) => {
		const {
			match: sqMatch,
			alpha,
			bravo,
		} = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await match.reportMapWinner("ALPHA");
		await match.reportMapWinner("ALPHA");
		await expect(match.locators.score).toHaveText("2-0");

		await match.undoReport();
		await expect(match.locators.score).toHaveText("1-0");

		await match.reportMapWinner("ALPHA");

		await match.reportWeapon("Splattershot");
		await expect(match.actionTab.locators.undoWeaponButton).toBeVisible();

		await match.reportMapWinner("BRAVO");
		await match.reportMapWinner("ALPHA");
		await match.reportSetEndingMap("ALPHA");
		await expect(match.locators.waitingForConfirmationText).toBeVisible();

		await impersonate(page, bravo[0].id);
		await match.goto(sqMatch.id);
		await expect(match.locators.score).toHaveText("4-1");
		await expect(match.locators.finalMark).toHaveCount(0);
		await match.confirmScore();

		await expectScoreFinal(match, "4-1");

		// the compact action-tab timeline omits per-map weapons, the result tab's shows them
		await match.goto(sqMatch.id, "result");
		await expect(match.reportedWeaponImage("Splattershot")).toBeVisible();
	});

	test("Staff score report: non-participant staff force-reports and locks match", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch } = await createSendouQMatch(factories);
		const staff = await factories.UserFactory.createStaff();

		await impersonate(page, staff.id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await match.reportSweep("ALPHA");

		await expectScoreFinal(match, "4-0");
	});

	test("Score dispute: the confirming team calls the score wrong and the reporter takes it back", async ({
		page,
		factories,
		secondUser,
	}) => {
		const {
			match: sqMatch,
			alpha,
			bravo,
		} = await createSendouQMatch(factories, { isReported: true });

		await impersonate(page, alpha[0].id);
		const reporterMatch = new SendouQMatchPage(page);
		await reporterMatch.goto(sqMatch.id);
		await expect(
			reporterMatch.locators.waitingForConfirmationText,
		).toBeVisible();

		const confirmer = await secondUser(bravo[0].id);
		const confirmerMatch = new SendouQMatchPage(confirmer.page);
		await confirmerMatch.goto(sqMatch.id);

		await test.step("Disputing tells the reporting team in the match chat and leaves the score to confirm", async () => {
			await confirmerMatch.disputeScore();

			await expect(confirmerMatch.locators.disputeSentText).toBeVisible();
			await expect(confirmerMatch.locators.confirmScoreButton).toBeVisible();
			await expect(
				new ChatSidebar(page)
					.chat()
					.message(/says the reported score is wrong/),
			).toBeVisible();
		});

		await test.step("The reporter undoing the deciding map puts the match back in play for both teams", async () => {
			await reporterMatch.undoReport();

			await expect(reporterMatch.locators.score).toHaveText("3-0");
			await expect(
				reporterMatch.actionTab.locators.reportScoreButton,
			).toBeVisible();

			await expect(confirmerMatch.locators.confirmScoreButton).toHaveCount(0);
			await expect(confirmerMatch.locators.score).toHaveText("3-0");
		});
	});

	test("Staff score confirm: confirms participant's 4-0 set-ender locks match", async ({
		page,
		factories,
	}) => {
		const {
			match: sqMatch,
			alpha,
			bravo,
		} = await createSendouQMatch(factories);
		const staff = await factories.UserFactory.createStaff();

		await impersonate(page, alpha[0].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await match.reportSweep("ALPHA");

		await impersonate(page, staff.id);
		await match.goto(sqMatch.id);
		await match.confirmScore();

		await expectScoreFinal(match, "4-0");

		// match is locked; the other team now sees the rejoin button
		await impersonate(page, bravo[0].id);
		await match.goto(sqMatch.id);
		await expect(match.locators.lookAgainButton).toBeVisible();
	});

	test("Cancel flow: request, refused, re-request, accepted locks match and sends webhook", async ({
		page,
		factories,
	}, testInfo) => {
		const {
			match: sqMatch,
			alpha,
			bravo,
		} = await createSendouQMatch(factories);

		await impersonate(page, alpha[0].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await match.requestCancel({ reason: "First cancel reason" });
		await expect(match.locators.cancelPendingText).toBeVisible();

		await impersonate(page, bravo[0].id);
		await match.goto(sqMatch.id);
		await expect(match.locators.cancelPrompt).toBeVisible();
		await match.refuseCancel();

		await impersonate(page, alpha[0].id);
		await match.goto(sqMatch.id);
		await match.requestCancel({ reason: "Requester network issues" });

		await impersonate(page, bravo[0].id);
		await match.goto(sqMatch.id);
		const webhook = await captureCancelWebhook(
			e2eWebhookPort(testInfo.parallelIndex),
			async () => {
				await match.acceptCancel({ reason: "Accepter agrees to cancel" });
			},
		);

		await expect(match.locators.canceledText).toBeVisible();

		expect(webhook.embeds).toHaveLength(1);
		const embed = webhook.embeds[0];
		expect(embed.title).toBe("SendouQ match canceled");

		const fieldValue = (name: string) =>
			embed.fields.find((field) => field.name.startsWith(name))?.value;
		expect(fieldValue("Match")).toContain(`#${sqMatch.id}`);
		expect(fieldValue("Requesting team's reason")).toBe(
			"Requester network issues",
		);
		expect(fieldValue("Accepting team's reason")).toBe(
			"Accepter agrees to cancel",
		);
		// both teams nominated the first listed player
		expect(fieldValue("Teams nominated the same players")).toBe("Yes");
		expect(fieldValue("Times nominated in canceled matches")).toMatch(
			/season: 1 • year: 1/,
		);
	});

	test("Auto-resolve: day-old match with no score reported is canceled", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch, alpha } = await createSendouQMatch(factories, {
			createdAt: sub(new Date(), { hours: 25 }),
		});

		await impersonate(page, alpha[0].id);
		await runRoutine(page, "ResolveStaleSQMatches");

		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await expect(match.locators.canceledText).toBeVisible();
	});

	test("Auto-resolve: day-old match the other team never confirmed is confirmed", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch, bravo } = await createSendouQMatch(factories, {
			isReported: true,
			createdAt: sub(new Date(), { hours: 25 }),
		});

		await impersonate(page, bravo[0].id);
		await runRoutine(page, "ResolveStaleSQMatches");

		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await expectScoreFinal(match, "4-0");
		await expect(match.locators.confirmScoreButton).toHaveCount(0);
		// the requeue window runs out a day after the match was made, so by the time
		// the routine resolves one there is nothing left to requeue with
		await expect(match.locators.lookAgainButton).toBeHidden();
	});

	test("Rejoin: trusted group one-click look again", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch, bravo } = await createSendouQMatch(factories, {
			isConcluded: true,
		});

		// any member can re-queue the group, not only the member who created it
		await impersonate(page, bravo[1].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);
		await match.lookAgain();

		await new SendouQPage(page).goto();
		await expectLookingInGroupOf(page, FULL_GROUP_SIZE);
	});

	test("Rejoin after cancel: trusted group requeues with the blamed member", async ({
		page,
		factories,
	}) => {
		const [owner, blamed, ...others] =
			await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const { match: sqMatch } = await createSendouQMatch(factories, {
			alpha: [owner, blamed, ...others],
			cancel: canceledBlaming(blamed.id),
		});

		// a premade group is a team: the blamed player requeues with the rest of them
		await impersonate(page, blamed.id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);
		await match.lookAgain();

		await new SendouQPage(page).goto();
		await expectLookingInGroupOf(page, FULL_GROUP_SIZE);

		// the group is already back in the queue, so the rest of them are pointed at
		// it rather than at a requeue that can only fail
		await impersonate(page, owner.id);
		await match.goto(sqMatch.id);
		await expect(match.locators.lookAgainButton).toBeHidden();
		await expect(match.locators.backToQueueButton).toBeVisible();
	});

	test("Rejoin vote: a yes changed to a no leaves the group, with a button to queue alone", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch, alpha } = await createSendouQMatch(factories, {
			isMatchmade: true,
			isConcluded: true,
		});

		await impersonate(page, alpha[0].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);

		await match.voteYes();
		await expect(match.locators.votedYes).toHaveCount(1);

		await match.voteNo();
		await expect(match.locators.declinedText).toBeVisible();

		await match.rejoinQueue();
		await expectLookingInGroupOf(page, 1);
	});

	test("Rejoin vote: queueing solo after voting yes shows the rest a no", async ({
		page,
		factories,
	}) => {
		test.slow();

		const { match: sqMatch, alpha } = await createSendouQMatch(factories, {
			isMatchmade: true,
			isConcluded: true,
		});

		const [owner, impatient, memberC, memberD] = alpha;

		await impersonate(page, owner.id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);
		await match.voteYes();

		await impersonate(page, impatient.id);
		await match.goto(sqMatch.id);
		await match.voteYes();

		// ...and then gives up on waiting for the rest and queues up alone instead
		const q = new SendouQPage(page);
		await q.goto();
		await q.joinSolo();

		await impersonate(page, owner.id);
		await match.goto(sqMatch.id);

		// their checkmark turned into a cross, taking the yes votes cast for a
		// group of four with it
		await expect(match.locators.votedNo).toHaveCount(1);
		await expect(match.locators.votedYes).toHaveCount(0);
		await expect(match.locators.pendingVotes).toHaveCount(3);

		// the three who stayed get their group, rather than being sent back to /q
		await voteToContinue(page, sqMatch.id, [owner, memberC, memberD]);
		await expectRequeuedInGroupOf(page, owner.id, 3);
	});

	test("Rejoin after cancel: the player both teams blamed is voted out of the requeue", async ({
		page,
		factories,
	}) => {
		const [owner, blamed, memberC, memberD] =
			await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const { match: sqMatch, bravo } = await createSendouQMatch(factories, {
			alpha: [owner, blamed, memberC, memberD],
			isMatchmade: true,
			cancel: canceledBlaming(blamed.id),
		});

		// nobody on the other team was blamed, so their requeue is a plain vote
		await impersonate(page, bravo[0].id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);
		await expect(match.locators.pendingVotes).toHaveCount(FULL_GROUP_SIZE);

		await impersonate(page, blamed.id);
		await match.goto(sqMatch.id);
		await expect(match.locators.declinedText).toBeVisible();

		await voteToContinue(page, sqMatch.id, [owner, memberC, memberD]);
		await expectRequeuedInGroupOf(page, owner.id, 3);
	});

	test("Rejoin vote: cascade wipes yes on no, revote completes and rejoins", async ({
		page,
		factories,
	}) => {
		const { match: sqMatch, alpha } = await createSendouQMatch(factories, {
			isMatchmade: true,
			isConcluded: true,
		});

		const [owner, memberB, memberC, memberD] = alpha;

		await impersonate(page, owner.id);
		const match = new SendouQMatchPage(page);
		await match.goto(sqMatch.id);
		await match.voteYes();

		await expect(match.locators.votedYes).toHaveCount(1);
		await expect(match.locators.pendingVotes).toHaveCount(3);

		await impersonate(page, memberB.id);
		await match.goto(sqMatch.id);
		await match.voteNo();

		await impersonate(page, owner.id);
		await match.goto(sqMatch.id);
		// the owner's yes was wiped by member B's no → back to pending
		await expect(match.locators.votedNo).toHaveCount(1);
		await expect(match.locators.votedYes).toHaveCount(0);
		await match.voteYes();

		// the member who voted no is left behind
		await voteToContinue(page, sqMatch.id, [memberC, memberD]);
		await expectRequeuedInGroupOf(page, owner.id, 3);
	});
});

/** Both teams give their account of the cancellation, each naming `blamedUserId` as its cause. */
function canceledBlaming(blamedUserId: number) {
	return {
		requested: {
			reason: "Our fourth never came back to the room",
			nominatedUserIds: [blamedUserId],
		},
		accepted: {
			reason: "We waited for them for 15 minutes",
			nominatedUserIds: [blamedUserId],
		},
	};
}

/** The banner shows the score as final only once the match is locked, a reported score waiting to be confirmed reads the same otherwise. */
async function expectScoreFinal(match: SendouQMatchPage, score: string) {
	await expect(match.locators.finalMark).toBeVisible();
	await expect(match.locators.score).toHaveText(score);
}

async function voteToContinue(
	page: Page,
	matchId: number,
	voters: Array<{ id: number }>,
) {
	const match = new SendouQMatchPage(page);

	for (const voter of voters) {
		await impersonate(page, voter.id);
		await match.goto(matchId);
		await match.voteYes();
	}
}

/** The vote having passed, the group that came out of it is in the queue the next time a member looks. */
async function expectRequeuedInGroupOf(
	page: Page,
	memberId: number,
	groupSize: number,
) {
	await impersonate(page, memberId);
	await new SendouQPage(page).goto();
	await expectLookingInGroupOf(page, groupSize);
}

async function expectLookingInGroupOf(page: Page, groupSize: number) {
	await expect(page).toHaveURL(SENDOUQ_LOOKING_PAGE);
	await expect(new SendouQLookingPage(page).ownGroupCard.members).toHaveCount(
		groupSize,
	);
}

interface WebhookPayload {
	embeds: Array<{
		title: string;
		fields: Array<{ name: string; value: string }>;
	}>;
}

/** Listens on the worker's webhook port for the Discord webhook the `run` callback triggers. */
async function captureCancelWebhook(port: number, run: () => Promise<void>) {
	const payloads: WebhookPayload[] = [];
	const server = http.createServer((req, res) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			payloads.push(JSON.parse(body));
			res.statusCode = 204;
			res.end();
		});
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, resolve);
	});

	try {
		await run();
		await expect
			.poll(() => payloads.length, { timeout: 10_000 })
			.toBeGreaterThan(0);
	} finally {
		await new Promise((resolve) => {
			server.close(resolve);
		});
	}

	return payloads[0];
}
