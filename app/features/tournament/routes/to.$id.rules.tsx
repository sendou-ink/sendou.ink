import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { SendouSection } from "~/components/elements/Section";
import { containerClassName } from "~/components/Main";
import { MapPoolStages } from "~/components/MapPoolStages";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { useTournament } from "~/features/tournament/tournament-context";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as queries from "../api/tournament-queries";
import { MarkdownSection } from "../components/MarkdownSection";

export const route = defineFileRoute("/to/:id/rules", {
	preload: ({ params }) => void queries.tournamentRules(params.id),
});

export const handle: SendouRouteHandle = {
	i18n: ["tournament", "calendar", "game-misc"],
};

export default function TournamentRulesPage(
	props: RouteProps<"/to/:id/rules">,
) {
	const data = createMemo(() => queries.tournamentRules(props.params.id));

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<Show when={data().rules}>
				{(rules) => <MarkdownSection>{rules()}</MarkdownSection>}
			</Show>
			<OrganizerMapPool />
			<TeamPickRules />
		</div>
	);
}

function OrganizerMapPool() {
	const { t } = useTranslation(["calendar"]);
	const tournament = useTournament();

	const mapPool = () => new MapPool(tournament().ctx.toSetMapPool);

	return (
		<Show when={tournament().ctx.toSetMapPool.length > 0}>
			<SendouSection title={t("calendar:forms.mapPool")}>
				<MapPoolStages mapPool={mapPool()} />
			</SendouSection>
		</Show>
	);
}

function TeamPickRules() {
	const { t } = useTranslation(["tournament", "game-misc", "common"]);
	const tournament = useTournament();

	return (
		<Show when={tournament().teamPickSettings}>
			{(teamPick) => (
				<div class="text-sm text-lighter text-semi-bold stack xs">
					<div>
						{t("tournament:rules.teamPick.picks", {
							picks: teamPick()
								.modes.map(
									({ mode, count }) =>
										`${count}× ${t(`common:modes.short.${mode}`)}`,
								)
								.join(", "),
						})}
					</div>
					<div>{t(`tournament:rules.teamPick.pool.${teamPick().pool}`)}</div>
					<div>{t("tournament:rules.teamPick.mapList")}</div>
					{teamPick().modes.length > 1 ? (
						<div>
							{t("tournament:rules.teamPick.stageRepeat", {
								cap: tournament().stageRepeatCap,
							})}
						</div>
					) : null}
				</div>
			)}
		</Show>
	);
}
