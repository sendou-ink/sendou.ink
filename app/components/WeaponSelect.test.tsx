import { renderToString } from "@solidjs/web";
import { provideRequestEvent } from "@solidjs/web/storage";
import { expect, test } from "vitest";
import type { GameLanguageCode } from "~/modules/i18n/config";
import { i18nMiddleware } from "~/modules/i18n/i18next.server";
import { WeaponSelect } from "./WeaponSelect";

type MiddlewareEvent = Parameters<typeof i18nMiddleware>[0];

const SPLATTERSHOT_ID = 40;

test("the server names the selected weapon in each visitor's own game language", async () => {
	expect(await renderedFor("de")).toContain("Kleckser");
	expect(await renderedFor("ja")).toContain("スプラシューター");
});

/** Same site language for every visitor, only the language of in-game names differs. */
async function renderedFor(gameLanguage: GameLanguageCode) {
	const event = {
		request: new Request(
			`http://localhost:5173/?lng=en&gameLng=${gameLanguage}`,
		),
		locals: {},
	} as MiddlewareEvent;
	const response = await i18nMiddleware(event, async () =>
		provideRequestEvent(
			event,
			() =>
				new Response(
					renderToString(() => <WeaponSelect value={SPLATTERSHOT_ID} />),
				),
		),
	);

	return (response as Response).text();
}
