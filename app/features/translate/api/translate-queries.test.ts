import { describe, expect, test } from "vitest";
import { readQuery } from "~/utils/Test";
import { TRANSLATE } from "../translate-constants";
import { translateLanguageSearchParams } from "../translate-search-params";
import * as queries from "./translate-queries";

const LANGUAGE = "de";

const translationEntries = (
	values: Partial<Parameters<typeof queries.translationEntries>[1]> = {},
	language: string = LANGUAGE,
) =>
	readQuery(() =>
		queries.translationEntries(language, {
			...translateLanguageSearchParams.parse(new URLSearchParams()),
			status: "all",
			...values,
		}),
	);

describe("languageTranslationProgress", () => {
	test("sums the progress of the namespaces to the language's", async () => {
		const { progress, namespaces } = await readQuery(() =>
			queries.languageTranslationProgress(LANGUAGE),
		);

		expect(namespaces.reduce((sum, { total }) => sum + total, 0)).toBe(
			progress.total,
		);
	});

	test.each([
		{ why: "an unknown language", language: "xx" },
		{ why: "English, which is translated from", language: "en" },
	])("is not found for $why", async ({ language }) => {
		await expect(
			readQuery(() => queries.languageTranslationProgress(language)),
		).rejects.toMatchObject({ status: 404 });
	});
});

describe("translationEntries", () => {
	test("sends the texts a page at a time", async () => {
		const firstPage = await translationEntries();
		const secondPage = await translationEntries({ page: 2 });

		expect(firstPage.entries).toHaveLength(TRANSLATE.PAGE_SIZE);
		expect(firstPage.pagesCount).toBeGreaterThan(1);
		expect(secondPage.currentPage).toBe(2);
		expect(secondPage.entries[0]).not.toEqual(firstPage.entries[0]);
	});

	test("redirects a page past the last to the last one, keeping the filters", async () => {
		const { pagesCount } = await translationEntries({ namespace: "common" });

		const redirect = await translationEntries({
			namespace: "common",
			page: pagesCount + 1,
		}).catch((error: Response) => error);

		expect((redirect as Response).headers.get("Location")).toBe(
			translateLanguageSearchParams.href(`/translate/${LANGUAGE}`, {
				page: pagesCount,
				namespace: "common",
				status: "all",
			}),
		);
	});

	test("sends no texts for drafts, which live in the browser", async () => {
		const { entries } = await translationEntries({ status: "drafts" });

		expect(entries).toEqual([]);
	});

	test("rejects values outside of the search params' bounds", async () => {
		await expect(translationEntries({ page: 0 })).rejects.toMatchObject({
			status: 400,
		});
	});
});
