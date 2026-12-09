import { describe, expect, test } from "vitest";
import { ART_TABS } from "./art-search-params";
import { artPage, userArtPage } from "./art-urls";

describe("artPage()", () => {
	test("a tag link opens the showcase tab, the one the tag filters", () => {
		const params = new URLSearchParams(artPage("cat").split("?")[1]);

		expect(params.get("tag")).toBe("cat");
		expect(params.get("tab")).toBe(ART_TABS.SHOWCASE);
	});
});

describe("userArtPage()", () => {
	test("joins source and bigArtId params with a single query string", () => {
		const url = userArtPage({ id: 123 }, "MADE-BY", 456);

		const params = new URLSearchParams(url.split("?")[1]);
		expect(params.get("source")).toBe("MADE-BY");
		expect(params.get("big")).toBe("456");
	});
});
