// twin-of: to.$id.info.tsx@270322413853

import { type Accessor, createMemo, For, Show } from "solid-js";
import { ModeImage } from "~/components/Image";
import { containerClassName } from "~/components/Main";
import { TierPill } from "~/components/TierPill";
import { VenueInfo } from "~/features/calendar/components/VenueInfo";
import * as Seasons from "~/features/mmr/core/Seasons";
import { useTournament } from "~/features/tournament/tournament-context";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { removeMarkdown } from "~/utils/strings";
import { tournamentPage } from "~/utils/urls";
import { DescriptionTrophy } from "../components/DescriptionTrophy";
import { FactCardGrid, type FactCardItem } from "../components/FactCard";
import { MarkdownSection } from "../components/MarkdownSection";
import { RegistrationActions } from "../components/RegistrationActions";
import {
	TournamentHeader,
	TournamentHeaderActions,
} from "../components/TournamentHeader";
import * as TrophyMacro from "../core/TrophyMacro";
import type { loader } from "../loaders/to.$id.info.server";
import type { TournamentLoaderData } from "../loaders/to.$id.server";
import { bracketProgressionLabel } from "../tournament-utils";
import styles from "./to.$id.info.module.css";

export const meta: MetaFunction<typeof loader> = (args) => {
	const tournamentData = (
		args.matches[1].loaderData as TournamentLoaderData | undefined
	)?.tournament;
	if (!tournamentData) return [];

	return metaTags({
		title: tournamentData.ctx.name,
		description: args.loaderData?.description
			? removeMarkdown(args.loaderData.description)
			: undefined,
		image: {
			url: tournamentData.ctx.logoUrl,
			dimensions: { width: 124, height: 124 },
		},
		location: args.location,
		url: tournamentPage(tournamentData.ctx.id),
	});
};

const DESCRIPTION_OVERRIDES = { trophy: { component: TrophyMacroTrophy } };

export const handle: SendouRouteHandle = {
	i18n: ["tournament"],
};

export default function TournamentInfoPage() {
	const tournament = useTournament();
	const data = useLoaderData<typeof loader>();
	const facts = useFacts(tournament);

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<TournamentHeader
				tournament={tournament()}
				estimatedEndsAt={data.endsAt}
			/>
			<Show when={tournament().venue}>
				{(venue) => <VenueInfo venue={venue()} class="justify-center" />}
			</Show>
			<div class="stack md">
				<FactCardGrid facts={facts()} />
				<TournamentHeaderActions
					tournament={tournament()}
					isSaved={data.isSaved}
				/>
			</div>
			<RegistrationActions tournament={tournament()} />
			{data.description ? (
				<MarkdownSection overrides={DESCRIPTION_OVERRIDES}>
					{TrophyMacro.asBlocks(data.description)}
				</MarkdownSection>
			) : null}
		</div>
	);
}

function useFacts(tournament: Accessor<Tournament>) {
	const { t } = useTranslation(["tournament"]);

	// once per change: the values are elements, created anew on every run
	return createMemo((): FactCardItem[] => {
		const current = tournament();

		const teamSizeValue =
			current.minMembersPerTeam === current.maxMembersPerTeam
				? `${current.minMembersPerTeam}`
				: `${current.minMembersPerTeam}–${current.maxMembersPerTeam}`;

		const showsEstimatedTier = !current.ctx.tier && !current.hasStarted;

		const rankedSeason = Seasons.current(current.ctx.startsAt);

		const bracketProgression = bracketProgressionLabel(
			current.ctx.settings.bracketProgression,
		);

		return [
			{
				label: t("tournament:fact.format"),
				value: `${current.minMembersPerTeam}v${current.minMembersPerTeam}`,
			},
			{
				label: t("tournament:fact.bracket"),
				value: (
					<>
						{bracketProgression.label}
						{bracketProgression.hasUnderground ? (
							<span class={styles.underground}>
								{t("tournament:fact.bracket.underground")}
							</span>
						) : null}
					</>
				),
			},
			{
				label: t("tournament:fact.modes"),
				value: (
					<div class={styles.modes}>
						<For each={current.modesIncluded}>
							{(mode) => <ModeImage mode={mode} size={20} />}
						</For>
					</div>
				),
			},
			{
				label: showsEstimatedTier
					? t("tournament:fact.tier.est")
					: t("tournament:fact.tier"),
				value: current.ctx.tier ? (
					<TierPill tier={current.ctx.tier} />
				) : showsEstimatedTier && current.ctx.tentativeTier ? (
					<TierPill tier={current.ctx.tentativeTier} isTentative />
				) : (
					"-"
				),
			},
			{
				label: t("tournament:fact.ranked"),
				value:
					current.ranked && rankedSeason
						? t("tournament:fact.ranked.yesWithSeason", {
								season: rankedSeason.nth,
							})
						: current.ranked
							? t("tournament:fact.ranked.yes")
							: t("tournament:fact.ranked.no"),
			},
			{
				label: t("tournament:fact.teamSize"),
				value: teamSizeValue,
			},
		];
	});
}

function TrophyMacroTrophy() {
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();

	const showsEstimatedTier = () =>
		!tournament().ctx.tier && !tournament().hasStarted;

	return (
		<Show when={data.trophyModel}>
			{(trophyModel) => (
				<DescriptionTrophy
					model={trophyModel()}
					tier={tournament().ctx.tier}
					tentativeTier={
						showsEstimatedTier() ? tournament().ctx.tentativeTier : null
					}
				/>
			)}
		</Show>
	);
}
