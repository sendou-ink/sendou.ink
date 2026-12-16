import * as v from "valibot";
import { FRIEND_CODE_REGEXP } from "~/features/sendouq/q-constants";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { ADMIN_TABS } from "./admin-constants";
import * as ModLogPeriod from "./core/ModLogPeriod";

export const adminSearchParams = SearchParams.define({
	/** The page's tab: the helpdesk inbox, a moderation list or one of the staff tools. */
	// read by the loader only to leave the helpdesk inbox's URL alone on the other tabs, see the route's `shouldRevalidate`
	tab: SP.param(v.picklist(ADMIN_TABS), {
		default: "HELPDESK",
		loader: false,
		resets: ["modLogPage"],
	}),
	/** The mod log's month as `YYYY-MM`, `null` = the last 30 days. */
	modLogMonth: SP.param(
		v.nullable(v.pipe(v.string(), v.regex(ModLogPeriod.MONTH_REGEXP))),
		{ loader: true, resets: ["modLogPage"] },
	),
	/** The mod log's page, apart from the helpdesk inbox's `page` on the same URL. */
	modLogPage: SP.page(),
	friendCode: SP.param(
		v.nullable(v.pipe(v.string(), v.regex(FRIEND_CODE_REGEXP))),
		{
			loader: true,
		},
	),
	/** Id of a custom chat sticker or emote looked up to remove it. */
	chatCustomImage: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
		{ loader: true },
	),
});
