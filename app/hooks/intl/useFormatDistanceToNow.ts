import type { LanguageCode } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	formatDistanceToNow as formatDistanceToNowUtil,
	type PointInTime,
} from "~/utils/dates";

/**
 * `formatDistanceToNow` bound to the site language. Unlike `useDateTimeFormat` it ignores the "always use browser
 * language" preference, as the text goes inside translated sentences. Call the returned function in JSX or a memo so
 * it follows the language.
 */
export function useFormatDistanceToNow() {
	const { i18n } = useTranslation();

	return (time: PointInTime, options: { addSuffix?: boolean } = {}) =>
		formatDistanceToNowUtil(time, {
			...options,
			language: i18n.language as LanguageCode,
		});
}
