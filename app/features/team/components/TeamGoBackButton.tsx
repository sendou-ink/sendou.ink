import { LinkButton } from "~/components/elements/Button";
import { ChevronLeft } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { teamPage } from "~/utils/urls";
import { useTeamData } from "../team-hooks";

export function TeamGoBackButton() {
	const { t } = useTranslation(["common"]);
	const layoutData = useTeamData();

	return (
		<div class="stack">
			<LinkButton
				to={teamPage(layoutData().team.customUrl)}
				prefetch="intent"
				preventScrollReset
				icon={<ChevronLeft />}
				variant="outlined"
				size="small"
				class="mr-auto"
			>
				{t("common:actions.back")}
			</LinkButton>
		</div>
	);
}
