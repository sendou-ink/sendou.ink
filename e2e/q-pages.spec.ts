import { ADMIN_ID } from "~/features/admin/admin-constants";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { sendouQMatchPage } from "~/utils/urls";
import {
	expect,
	expectNoErrorPage,
	impersonate,
	isNotVisible,
	test,
} from "./helpers/playwright";
import { createSendouQMatch } from "./helpers/sendouq";
import { createNamedUsers } from "./helpers/sidebar";
import { QInfoPage } from "./pages/sendouq/q-info-page";
import { QRulesPage } from "./pages/sendouq/q-rules-page";
import { QStreamsPage } from "./pages/sendouq/q-streams-page";
import { TiersPage } from "./pages/sendouq/tiers-page";

const STREAMER_TWITCH = "q_streamer";
const STREAM_VIEWER_COUNT = 777;

test.describe("SendouQ pages", () => {
	test("streams page shows the empty state, then a seeded live match", async ({
		page,
		factories,
	}) => {
		const streamsPage = new QStreamsPage(page);
		await streamsPage.goto();
		await expectNoErrorPage(page);
		await expect(streamsPage.locators.noStreamsText).toBeVisible();

		const [streamer] = await createNamedUsers(factories, ["QStreamer"], {
			twitch: STREAMER_TWITCH,
		});
		const { match } = await createSendouQMatch(factories, {
			alpha: [streamer],
		});
		await factories.LiveStreamFactory.replaceAll([
			{
				userId: streamer.id,
				account: STREAMER_TWITCH,
				viewerCount: STREAM_VIEWER_COUNT,
			},
		]);

		await streamsPage.goto();

		await expect(streamsPage.streamer("QStreamer")).toBeVisible();
		await expect(streamsPage.matchLink(match.id)).toHaveAttribute(
			"href",
			sendouQMatchPage(match.id),
		);
		await expect(streamsPage.platformLink("Twitch")).toHaveAttribute(
			"href",
			LiveStream.url({ platform: "TWITCH", account: STREAMER_TWITCH }),
		);
		await expect(streamsPage.viewerCount(STREAM_VIEWER_COUNT)).toBeVisible();
	});

	test("streams tell a viewer avoiding Splattercolor Screen whether it is banned in the match", async ({
		page,
		factories,
	}) => {
		const [streamer] = await createNamedUsers(factories, ["QStreamer"], {
			twitch: STREAMER_TWITCH,
		});
		await factories.UserFactory.grant(streamer.id, {
			noScreen: "ENABLED",
		});
		await createSendouQMatch(factories, { alpha: [streamer] });
		await factories.LiveStreamFactory.replaceAll([
			{ userId: streamer.id, account: STREAMER_TWITCH },
		]);

		const streamsPage = new QStreamsPage(page);
		await streamsPage.goto();

		// only told to those who avoid it themselves
		await expect(streamsPage.streamer("QStreamer")).toBeVisible();
		await isNotVisible(streamsPage.locators.screenBannedMarks);

		await factories.UserFactory.grant(ADMIN_ID, { noScreen: "ENABLED" });
		await impersonate(page, ADMIN_ID);
		await streamsPage.goto();

		await expect(streamsPage.locators.screenBannedMarks).toBeVisible();
	});

	test("rules, info and tiers pages render their content", async ({ page }) => {
		const rulesPage = new QRulesPage(page);
		await rulesPage.goto();
		await expectNoErrorPage(page);
		await expect(rulesPage.locators.heading).toBeVisible();

		const infoPage = new QInfoPage(page);
		await infoPage.goto();
		await expectNoErrorPage(page);
		await expect(infoPage.locators.generalInfoHeading).toBeVisible();

		const tiersPage = new TiersPage(page);
		await tiersPage.goto();
		await expectNoErrorPage(page);
		await expect(tiersPage.tierImage("LEVIATHAN")).toBeVisible();
		await expect(tiersPage.tierImage("IRON")).toBeVisible();
	});
});
