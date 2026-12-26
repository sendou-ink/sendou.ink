import { sub } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import type { Tables } from "~/db/tables";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import * as LFGPost from "~/features/lfg/core/LFGPost";
import { LFG } from "~/features/lfg/lfg-constants";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import type { Factories } from "./helpers/factories";
import {
	expect,
	expectIsHydrated,
	holdScripts,
	impersonate,
	navigate,
	setTimezoneCookie,
	test,
} from "./helpers/playwright";
import { AnythingAdder } from "./pages/layout/anything-adder";
import { LFGPage } from "./pages/lfg/lfg-page";
import { NewLFGPostPage } from "./pages/lfg/new-lfg-post-page";

const TEAM_NAME = "Alliance Rogue";
const TENTATEK_SPLATTERSHOT_ID = 41;

test.describe("LFG", () => {
	test.describe("Posting", () => {
		test("adds a post from the add new menu", async ({ page }) => {
			await impersonate(page, NZAP_TEST_ID);
			await navigate({ page, url: "/" });

			await new AnythingAdder(page).add("lfgPost");

			const newPost = new NewLFGPostPage(page);
			await newPost.form.fill("postText", "looking for a cool team");
			await newPost.save();

			const lfg = new LFGPage(page);
			await expect(lfg.locators.addFilterButton).toBeVisible();
			await expect(lfg.post("looking for a cool team")).toBeVisible();
		});

		test("a post shows the languages picked for it", async ({ page }) => {
			await impersonate(page, NZAP_TEST_ID);

			const newPost = new NewLFGPostPage(page);
			await newPost.goto();

			await newPost.form.fill("postText", "looking for Japanese/Korean team");
			await newPost.checkLanguage("日本語");
			await newPost.checkLanguage("한국어");
			await newPost.save();

			await expect(
				new LFGPage(page).languagePill(
					"JA / KO",
					"looking for Japanese/Korean team",
				),
			).toBeVisible();
		});

		/** Chrome reports some time zones by a name older than the one listed, here Asia/Calcutta. */
		for (const timezoneId of ["America/New_York", "Asia/Kolkata"]) {
			test(`preselects the time zone of a browser in ${timezoneId} on a device's first visit`, async ({
				openContext,
			}) => {
				const context = await openContext({ timezoneId });
				const page = await context.newPage();
				await impersonate(page, NZAP_TEST_ID);
				// the server doesn't know the viewer's time zone yet
				await context.clearCookies({ name: "timezone" });

				const newPost = new NewLFGPostPage(page);
				await newPost.goto();

				await expect(newPost.locators.timezoneSelect).toHaveValue(timezoneId);
			});
		}

		test("choices made before the page has hydrated are saved", async ({
			page,
		}) => {
			await impersonate(page, NZAP_TEST_ID);

			const releaseScripts = await holdScripts(page);
			const newPost = new NewLFGPostPage(page);
			await newPost.gotoWithoutHydrating();
			await newPost.form.select("type", "Looking for a personal coach");
			await newPost.checkLanguage("日本語");
			await newPost.checkLanguage("한국어");
			await newPost.form.fill("postText", "picked while loading");

			releaseScripts();
			await expectIsHydrated(page);
			await newPost.save();

			const lfg = new LFGPage(page);
			await expect(
				lfg.languagePill("JA / KO", "picked while loading"),
			).toBeVisible();
			await expect(
				lfg.typeHeading("Looking for a personal coach"),
			).toBeVisible();
		});

		/** A post of a team type is made for the author's main team, shown with its members. */
		test("a team post shows the team and its members", async ({
			page,
			factories,
		}) => {
			await factories.TeamFactory.create({
				name: TEAM_NAME,
				memberUserIds: [NZAP_TEST_ID, ADMIN_ID],
			});

			await impersonate(page, NZAP_TEST_ID);
			const newPost = new NewLFGPostPage(page);
			await newPost.goto();
			await newPost.form.select("type", "Looking for players (Alliance Rogue)");
			await newPost.form.fill("postText", "need a fourth player");
			await newPost.save();

			const lfg = new LFGPage(page);
			await expect(
				lfg.postCardText("need a fourth player", TEAM_NAME),
			).toBeVisible();
			await expect(
				lfg.postCardText("need a fourth player", "Sendou"),
			).toBeVisible();
		});

		/** The author picks which teammates the post shows, the ones on the roster picked to begin with. The author is always shown. */
		test("a team post shows only the teammates picked for it", async ({
			page,
			factories,
		}) => {
			const benchwarmer = await factories.UserFactory.create({
				defaultName: "Benchwarmer",
			});
			await factories.TeamFactory.create(
				{
					name: TEAM_NAME,
					memberUserIds: [NZAP_TEST_ID, ADMIN_ID, benchwarmer.id],
				},
				{ roles: { [benchwarmer.id]: "SUB" } },
			);

			await impersonate(page, NZAP_TEST_ID);
			const newPost = new NewLFGPostPage(page);
			await newPost.goto();
			await newPost.form.select("type", "Looking for players (Alliance Rogue)");
			await expect(newPost.teammate("N-ZAP")).toBeChecked();
			await expect(newPost.teammate("N-ZAP")).toBeDisabled();
			await expect(newPost.teammate("Sendou")).toBeChecked();
			await expect(newPost.teammate("Benchwarmer (Sub)")).not.toBeChecked();

			await newPost.teammate("Sendou").uncheck();
			await newPost.form.fill("postText", "just the two of us");
			await newPost.save();

			const lfg = new LFGPage(page);
			await expect(
				lfg.postCardText("just the two of us", "N-ZAP"),
			).toBeVisible();
			await expect(
				lfg.postCardText("just the two of us", "Sendou"),
			).toHaveCount(0);
			await expect(
				lfg.postCardText("just the two of us", "Benchwarmer"),
			).toHaveCount(0);
		});

		/** A user keeps one post per type, and the team types are only offered to a member of a team. */
		test("offers only the types the user can still post", async ({
			page,
			factories,
		}) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "looking for a team",
			});

			await impersonate(page, NZAP_TEST_ID);
			const newPost = new NewLFGPostPage(page);
			await newPost.goto();

			await expect(newPost.locators.typeOptions).toHaveText([
				"Looking for a personal coach",
				"Offering coaching",
			]);
		});

		test("a user with a post of every type can't add more", async ({
			page,
			factories,
		}) => {
			const team = await factories.TeamFactory.create({
				memberUserIds: [NZAP_TEST_ID],
			});
			for (const type of LFG.types) {
				await createPost(factories, {
					authorId: NZAP_TEST_ID,
					text: `post of type ${type}`,
					type,
					teamId: LFGPost.isTeamType(type) ? team.id : null,
				});
			}

			await impersonate(page, NZAP_TEST_ID);
			const newPost = new NewLFGPostPage(page);
			await newPost.goto();

			await expect(newPost.locators.noMorePostsText).toBeVisible();
		});
	});

	test("a post's image export opened before the page has hydrated stays open", async ({
		page,
		factories,
	}) => {
		await createPost(factories, {
			authorId: NZAP_TEST_ID,
			text: "looking for a team",
		});
		await impersonate(page, NZAP_TEST_ID);

		const releaseScripts = await holdScripts(page);
		const lfg = new LFGPage(page);
		await lfg.gotoWithoutHydrating();
		await lfg.openImageExport("looking for a team");
		await expect(lfg.locators.imageExportDialog).toBeVisible();

		releaseScripts();
		await expectIsHydrated(page);
		await expect(lfg.locators.downloadImageButton).toBeVisible();
	});

	test.describe("Editing", () => {
		test("edits post languages", async ({ page, factories }) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "test post for language editing",
				languages: ["da"],
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await expect(
				lfg.languagePill("DA", "test post for language editing"),
			).toBeVisible();

			const editPost = await lfg.editPost("test post for language editing");
			await editPost.uncheckLanguage("Dansk");
			await editPost.checkLanguage("Español");
			await editPost.save();

			await expect(
				lfg.languagePill("ES", "test post for language editing"),
			).toBeVisible();
			await expect(
				lfg.languagePill("DA", "test post for language editing"),
			).toHaveCount(0);
		});

		test("the type of a post can't be changed", async ({ page, factories }) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "looking for a team",
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			const editPost = await lfg.editPost("looking for a team");

			await expect(editPost.locators.typeSelect).toBeDisabled();
		});
	});

	/** A post not bumped for 30 days expires, and a plus member can limit theirs to a plus tier: either way it is hidden from others, while its author keeps seeing it. */
	test.describe("Visibility", () => {
		test("an expired post is only shown to its author", async ({
			page,
			factories,
		}) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "is anyone still out there",
				bumpedDaysAgo: 31,
			});
			const lfg = new LFGPage(page);

			await test.step("N-ZAP still sees their expired post", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await lfg.goto();

				await expect(lfg.post("is anyone still out there")).toBeVisible();
			});

			await test.step("Sendou doesn't", async () => {
				await impersonate(page);
				await lfg.goto();

				await expect(lfg.post("is anyone still out there")).toHaveCount(0);
			});
		});

		test("a post limited to a plus tier is hidden from those outside it", async ({
			page,
			factories,
		}) => {
			await factories.UserFactory.grant(ADMIN_ID, { plusTier: 1 });
			await factories.UserFactory.grant(NZAP_TEST_ID, { plusTier: 2 });
			const lfg = new LFGPage(page);

			await test.step("Sendou, a +1 member, limits their post to +1", async () => {
				await impersonate(page);
				const newPost = new NewLFGPostPage(page);
				await newPost.goto();
				await newPost.form.fill("postText", "only for +1");
				await newPost.form.select("plusTierVisibility", "+1");
				await newPost.save();

				await expect(lfg.post("only for +1")).toBeVisible();
			});

			await test.step("N-ZAP, a +2 member, doesn't see it", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await lfg.goto();

				await expect(lfg.post("only for +1")).toHaveCount(0);
			});
		});
	});

	/** From a week before their post expires on, the author is asked whether they are still looking, and bumping the post answers it. */
	test.describe("Bumping", () => {
		test("bumping a post about to expire clears the reminder", async ({
			page,
			factories,
		}) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "still looking for a team",
				bumpedDaysAgo: 28,
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await expect(lfg.locators.expiryAlert).toBeVisible();

			await lfg.bumpPost();

			await expect(lfg.locators.expiryAlert).toBeHidden();
		});
	});

	test.describe("Filtering", () => {
		test("filters posts by type", async ({ page, factories }) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "free agent wants a team",
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "coaching for free",
				type: "COACH_FOR_TEAM",
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await lfg.filterByType("Offering coaching");

			await expect(lfg.post("coaching for free")).toBeVisible();
			await expect(lfg.post("free agent wants a team")).toHaveCount(0);
		});

		test("filters posts by language", async ({ page, factories }) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "Japanese speaking team",
				languages: ["ja"],
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "Spanish speaking team",
				languages: ["es"],
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await lfg.filterByLanguage("ja");

			await expect(lfg.post("Japanese speaking team")).toBeVisible();
			await expect(lfg.post("Spanish speaking team")).toHaveCount(0);
		});

		/** The weapon filter matches posts whose author plays the weapon or another kit of it. */
		test("filters posts by weapon, matching other kits of it", async ({
			page,
			factories,
		}) => {
			await factories.UserFactory.grant(NZAP_TEST_ID, {
				matchProfile: {
					weaponPool: [{ id: TENTATEK_SPLATTERSHOT_ID, isFavorite: false }],
				},
			});
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "Tentatek main looking for a team",
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "weaponless player looking for a team",
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await lfg.filterByWeapon("Splattershot");

			await expect(lfg.post("Tentatek main looking for a team")).toBeVisible();
			await expect(
				lfg.post("weaponless player looking for a team"),
			).toHaveCount(0);
		});

		/** The plus tier filter matches posts whose author is in the plus tier or a better one. */
		test("filters posts by plus tier", async ({ page, factories }) => {
			await factories.UserFactory.grant(NZAP_TEST_ID, { plusTier: 2 });
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "+2 player looking for a team",
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "player outside plus looking for a team",
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await lfg.filterByPlusTier("+2 or above");

			await expect(lfg.post("+2 player looking for a team")).toBeVisible();
			await expect(
				lfg.post("player outside plus looking for a team"),
			).toHaveCount(0);
		});

		/** The timezone filter compares the local clock of the post's timezone to the viewer's. */
		test("filters posts by hour difference to the viewer's timezone", async ({
			page,
			factories,
		}) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "player in Berlin",
				timezone: "Europe/Berlin",
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "player in Tokyo",
				timezone: "Asia/Tokyo",
			});

			await setTimezoneCookie(page, "Europe/Helsinki");
			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await lfg.filterByTimezoneHourDifference(3);

			await expect(lfg.post("player in Berlin")).toBeVisible();
			await expect(lfg.post("player in Tokyo")).toHaveCount(0);
		});
	});

	test.describe("Deleting", () => {
		test("deletes an own post, leaving those of others", async ({
			page,
			factories,
		}) => {
			await createPost(factories, {
				authorId: NZAP_TEST_ID,
				text: "found a team already",
			});
			await createPost(factories, {
				authorId: ADMIN_ID,
				text: "still looking for a team",
			});

			await impersonate(page, NZAP_TEST_ID);
			const lfg = new LFGPage(page);
			await lfg.goto();
			await expect(lfg.post("found a team already")).toBeVisible();

			await lfg.deletePost("found a team already");

			await expect(lfg.post("found a team already")).toHaveCount(0);
			await expect(lfg.post("still looking for a team")).toBeVisible();
		});
	});
});

/** A post on the board, looking for a team unless another type is given. */
function createPost(
	factories: Factories,
	{
		languages,
		bumpedDaysAgo,
		...post
	}: {
		authorId: number;
		text: string;
		type?: Tables["LFGPost"]["type"];
		teamId?: number | null;
		timezone?: string;
		languages?: UnifiedLanguageCode[];
		/** Posts expire 30 days after their last bump. */
		bumpedDaysAgo?: number;
	},
) {
	return factories.LFGPostFactory.create(
		{
			type: "PLAYER_FOR_TEAM",
			...post,
			languages: languages ? JSON.stringify(languages) : null,
		},
		{
			updatedAt:
				bumpedDaysAgo !== undefined
					? sub(new Date(), { days: bumpedDaysAgo })
					: undefined,
		},
	);
}
