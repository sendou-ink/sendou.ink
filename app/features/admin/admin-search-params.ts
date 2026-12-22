import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { isValidFriendCode } from "~/utils/schema";
import { ADMIN_TABS } from "./admin-constants";
import * as ModLogPeriod from "./core/ModLogPeriod";

/** The decoded values of {@link adminSearchParams}, for a query taking them. */
export const adminSearchParamsSchema = v.object({
	tab: v.picklist(ADMIN_TABS),
	modLogMonth: v.nullable(
		v.pipe(v.string(), v.regex(ModLogPeriod.MONTH_REGEXP)),
	),
	modLogPage: v.pipe(v.number(), v.integer(), v.minValue(1)),
	friendCode: v.nullable(v.pipe(v.string(), v.check(isValidFriendCode))),
	chatCustomImage: v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
});

const valueSchemas = adminSearchParamsSchema.entries;

export const adminSearchParams = SearchParams.define({
	/** The page's tab: the helpdesk inbox, a moderation list or one of the staff tools. Each reads only its own data. */
	tab: SP.param(valueSchemas.tab, {
		default: "HELPDESK",
		loader: true,
		resets: ["modLogPage"],
	}),
	/** The mod log's month as `YYYY-MM`, `null` = the last 30 days. */
	modLogMonth: SP.param(valueSchemas.modLogMonth, {
		loader: true,
		resets: ["modLogPage"],
	}),
	/** The mod log's page, apart from the helpdesk inbox's `page` on the same URL. */
	modLogPage: SP.page(),
	friendCode: SP.param(valueSchemas.friendCode, { loader: true }),
	/** Id of a custom chat sticker or emote looked up to remove it. */
	chatCustomImage: SP.param(valueSchemas.chatCustomImage, { loader: true }),
});
