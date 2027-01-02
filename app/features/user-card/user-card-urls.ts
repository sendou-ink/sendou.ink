import { settingsSearchParams } from "~/features/settings/settings-search-params";
import { SETTINGS_PAGE } from "~/utils/urls";

/** `returnTo` is where saving goes, without it the editor stays open. */
export const userCardEditPage = (args?: { returnTo?: string }) =>
	settingsSearchParams.href(SETTINGS_PAGE, {
		tab: "user-card",
		returnTo: args?.returnTo ?? null,
	});
