import type { Page } from "@playwright/test";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { LFGPage } from "../pages/lfg/lfg-page";
import type { Factories } from "./factories";

/** Opens N-ZAP's user card as whoever the page is logged in as, from an LFG post made for it: the plainest page showing another user's card. */
export async function openNzapUserCard(page: Page, factories: Factories) {
	await factories.LFGPostFactory.create({ authorId: NZAP_TEST_ID });

	const lfg = new LFGPage(page);
	await lfg.goto();

	return lfg.openUserCard("N-ZAP");
}
