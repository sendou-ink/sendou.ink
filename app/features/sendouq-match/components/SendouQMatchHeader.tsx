import { LinkButton } from "~/components/elements/Button";
import { Scale } from "~/components/icons/lucide";
import { MatchPageHeader } from "~/components/match-page/MatchPageHeader";
import * as Seasons from "~/features/mmr/core/Seasons";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { SENDOUQ_RULES_PAGE } from "~/utils/urls";
import { useSendouQMatch } from "../q-match-hooks";

export function SendouQMatchHeader() {
	const { t } = useTranslation(["q"]);
	const data = useSendouQMatch();

	const season = () =>
		Seasons.currentOrPrevious(databaseTimestampToDate(data.match.createdAt))
			?.nth;

	return (
		<MatchPageHeader
			subtitle={t("q:match.subtitle", { nth: season() })}
			topRight={
				<LinkButton
					to={SENDOUQ_RULES_PAGE}
					variant="outlined"
					size="small"
					icon={<Scale />}
				>
					{t("q:front.nav.rules.title")}
				</LinkButton>
			}
		>
			{t("q:match.header", { number: data.match.id })}
		</MatchPageHeader>
	);
}
