// twin-of: BadgeExplanation.tsx@3f0211d3701b
import type { Tables } from "~/db/tables";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { assertUnreachable } from "~/utils/types";
import * as BadgeOrigin from "../core/BadgeOrigin";

/** What the badge was awarded for, e.g. "Awarded for winning In The Zone 30 (×2)". */
export function BadgeExplanation(props: {
	badge: Pick<Tables["Badge"], "displayName" | "code"> & { count?: number };
}) {
	const { t } = useTranslation("badges");

	const explanation = () => {
		const awardedFor = BadgeOrigin.awardedFor(props.badge);
		switch (awardedFor) {
			case "PATRON":
				return t("patreon");
			case "PATRON_PLUS":
				return t("patreon+");
			case "XP":
				return t("xp", { xpText: props.badge.displayName });
			case "TOURNAMENT":
				return t("tournament", {
					count: props.badge.count ?? 1,
					tournament: props.badge.displayName,
				}).replace("&#39;", "'");
			default:
				assertUnreachable(awardedFor);
		}
	};

	return <>{explanation()}</>;
}
