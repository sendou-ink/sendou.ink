// twin-of: TeamGoBackButton.tsx@d7a356696fee
import { LinkButton } from "~/components/elements/Button";
import { ChevronLeft } from "~/components/icons/lucide";
import type { TeamLoaderData } from "~/features/team/loaders/t.$customUrl.server";
import { useMatches } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { invariant } from "~/utils/invariant";
import { teamPage } from "~/utils/urls";

export function TeamGoBackButton() {
	const { t } = useTranslation(["common"]);
	const matches = useMatches();

	const layoutData = () => {
		const parentRoute = matches()[1];
		invariant(parentRoute);
		return parentRoute.loaderData as TeamLoaderData;
	};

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
