import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, navigate, test } from "./helpers/playwright";
import { AnythingAdder } from "./pages/layout/anything-adder";
import { LFGPage } from "./pages/lfg/lfg-page";
import { NewLFGPostPage } from "./pages/lfg/new-lfg-post-page";

test.describe("LFG", () => {
	test("adds a new lfg post", async ({ page }) => {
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

	test("creates post with custom languages", async ({ page }) => {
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

	test("edits post languages", async ({ page, factories }) => {
		const postText = "test post for language editing";
		await createPost(factories, {
			authorId: NZAP_TEST_ID,
			text: postText,
			languages: ["da"],
		});

		await impersonate(page, NZAP_TEST_ID);
		const lfg = new LFGPage(page);
		await lfg.goto();
		await expect(lfg.languagePill("DA", postText)).toBeVisible();

		const editPost = await lfg.editPost(postText);
		await editPost.uncheckLanguage("Dansk");
		await editPost.checkLanguage("Español");
		await editPost.save();

		await expect(lfg.languagePill("ES", postText)).toBeVisible();
		await expect(lfg.languagePill("DA", postText)).toHaveCount(0);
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
		await expect(lfg.post("Japanese speaking team")).toBeVisible();
		await expect(lfg.post("Spanish speaking team")).toBeVisible();

		await lfg.addLanguageFilter();
		await lfg.selectFilterLanguage("ja");

		await expect(lfg.post("Spanish speaking team")).toHaveCount(0);
		await expect(lfg.post("Japanese speaking team")).toBeVisible();

		await lfg.selectFilterLanguage("es");

		await expect(lfg.post("Spanish speaking team")).toBeVisible();
		await expect(lfg.post("Japanese speaking team")).toHaveCount(0);
	});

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

function createPost(
	factories: Factories,
	{
		languages,
		...post
	}: { authorId: number; text: string; languages?: UnifiedLanguageCode[] },
) {
	return factories.LFGPostFactory.create({
		...post,
		type: "PLAYER_FOR_TEAM",
		languages: languages ? JSON.stringify(languages) : null,
	});
}
