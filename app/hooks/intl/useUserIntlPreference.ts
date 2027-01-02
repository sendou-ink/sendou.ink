import { createMemo } from "solid-js";
import type { UserPreferences } from "~/db/tables-json";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { localTimeZone } from "~/utils/dates";
import { useHydrated } from "../useHydrated";
import { useServerIntl } from "./ServerIntl";

/**
 * Language, hour cycle and time zone for formatting dates. Prefers a browser language sharing the site language's
 * base tag (`en-GB` over `en`). Until hydration the browser's languages and time zone are the ones it reported to
 * the server, so the server render and the hydration render format the same as the browser does afterwards.
 * `isLoaded` is `false` while the time zone is unknown (a device's first visit, before hydration); gate
 * locale-dependent output on it. Every field is an accessor.
 */
export function useUserIntlPreference() {
	const { i18n } = useTranslation();
	const user = useUser();
	const hydrated = useHydrated();
	const serverIntl = useServerIntl();

	const language = () => {
		const browserLanguages = hydrated()
			? navigator.languages
			: (serverIntl()?.acceptedLanguages ?? []);

		return (
			browserLanguages.find((lang) => compareLanguages(lang, i18n.language)) ??
			i18n.language
		);
	};

	// memoized: with the polyfill reading the browser's zone is slow
	const timeZone = createMemo(() =>
		hydrated() ? localTimeZone() : (serverIntl()?.timezone ?? "UTC"),
	);

	return {
		language,
		hourCycle: () => resolveHourCycle(user()?.preferences?.clockFormat),
		/** UTC while unknown, so the server and the hydrating browser group dates the same */
		timeZone,
		isLoaded: () => hydrated() || Boolean(serverIntl()?.timezone),
	};
}

function resolveHourCycle(
	clockFormat: UserPreferences["clockFormat"],
): "h12" | "h23" | undefined {
	if (clockFormat === "12h") return "h12";
	if (clockFormat === "24h") return "h23";
	return undefined;
}

function compareLanguages(a: string, b: string) {
	const baseA = a.split("-")[0];
	const baseB = b.split("-")[0];

	return baseA.toUpperCase() === baseB.toUpperCase();
}
