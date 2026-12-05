import { expect, setTimezoneCookie, test } from "./helpers/playwright";
import { ArticlePage } from "./pages/articles/article-page";
import { ArticlesPage } from "./pages/articles/articles-page";
import { ErrorPage } from "./pages/layout/error-page";

// the articles are the markdown files of content/articles, no setup needed

const RIPTIDE_SLUG = "results-from-riptide-2025";
const RIPTIDE_TITLE = "Results from Riptide 2025";
const RIPTIDE_DATE = "9/13/2025";
const SEASON_8_RECAP_TITLE = "SendouQ Season 8 Finale Recap";
const GUIDEBOOK_SLUG = "competitive-guidebook-part-1";
const WEST_OF_UTC_TIMEZONE = "Pacific/Honolulu";

test.describe("Articles", () => {
	/** `/a` lists the 100 newest articles, the newest first, each with who wrote it and when. */
	test.describe("Listing", () => {
		test("lists articles with their authors and date, opening one leads to its page", async ({
			page,
		}) => {
			const articles = new ArticlesPage(page);
			await articles.goto();

			await expect(articles.article(SEASON_8_RECAP_TITLE)).toContainText(
				"by Ckk, Fern, & Samino",
			);
			await expect(articles.article(SEASON_8_RECAP_TITLE)).toContainText(
				"9/4/2025",
			);

			const article = await articles.openArticle(RIPTIDE_TITLE);

			await expect(page).toHaveURL(`/a/${RIPTIDE_SLUG}`);
			await expect(article.heading(RIPTIDE_TITLE)).toBeVisible();
			await expect(article.locators.byline).toHaveText(
				`by YELLOW • ${RIPTIDE_DATE}`,
			);
			await expect(
				article.text("largest North American Splatoon LAN in history"),
			).toBeVisible();
		});
	});

	/**
	 * An article's page shows its title, authors and date above the markdown text. Authors with a
	 * sendou.ink link lead to their user page.
	 */
	test.describe("Reading", () => {
		test("links authors to their sendou.ink user page", async ({ page }) => {
			const article = new ArticlePage(page);
			await article.goto(GUIDEBOOK_SLUG);

			await expect(article.locators.byline).toContainText("by Samino & Radha");
			await expect(article.authorLink("Samino")).toHaveAttribute(
				"href",
				"/u/samino",
			);
			await expect(article.authorLink("Radha")).toHaveAttribute(
				"href",
				"/u/wiper",
			);
		});

		test("an unknown slug is not found", async ({ page }) => {
			const errorPage = new ErrorPage(page);
			await errorPage.goto("/a/no-such-article");

			await expect(errorPage.locators.notFoundHeading).toBeVisible();
		});
	});

	/** An article's date is a calendar day, shown as the same day in every time zone. */
	test.describe("Dates", () => {
		test.use({ timezoneId: WEST_OF_UTC_TIMEZONE });

		test("shows the article's day west of UTC too", async ({ page }) => {
			await setTimezoneCookie(page, WEST_OF_UTC_TIMEZONE);

			const articles = new ArticlesPage(page);
			await articles.goto();
			await expect(articles.article(RIPTIDE_TITLE)).toContainText(RIPTIDE_DATE);

			const article = await articles.openArticle(RIPTIDE_TITLE);
			await expect(article.locators.byline).toContainText(RIPTIDE_DATE);
		});
	});
});
