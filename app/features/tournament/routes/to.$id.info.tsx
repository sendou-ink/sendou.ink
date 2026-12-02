import clsx from "clsx";
import { useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import { useLoaderData } from "react-router";
import { ModeImage } from "~/components/Image";
import { containerClassName } from "~/components/Main";
import { TierPill } from "~/components/TierPill";
import { VenueInfo } from "~/features/calendar/components/VenueInfo";
import * as Seasons from "~/features/mmr/core/Seasons";
import { useTournament } from "~/features/tournament/tournament-context";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { removeMarkdown } from "~/utils/strings";
import { tournamentPage } from "~/utils/urls";
import { action } from "../actions/to.$id.info.server";
import { DescriptionTrophy } from "../components/DescriptionTrophy";
import { FactCardGrid, type FactCardItem } from "../components/FactCard";
import { MarkdownSection } from "../components/MarkdownSection";
import { RegistrationActions } from "../components/RegistrationActions";
import {
	TournamentHeader,
	TournamentHeaderActions,
} from "../components/TournamentHeader";
import * as TrophyMacro from "../core/TrophyMacro";
import { loader } from "../loaders/to.$id.info.server";
import type { TournamentLoaderData } from "../loaders/to.$id.server";
import { bracketProgressionLabel } from "../tournament-utils";
import styles from "./to.$id.info.module.css";

export { action, loader };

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
		<div className={clsx("stack lg", containerClassName("normal"))}>
			<TournamentHeader tournament={tournament} estimatedEndsAt={data.endsAt} />
			{tournament.venue ? (
				<VenueInfo venue={tournament.venue} className="justify-center" />
			) : null}
			<div className="stack md">
				<FactCardGrid facts={facts} />
				<TournamentHeaderActions
					tournament={tournament}
					isSaved={data.isSaved}
				/>
			</div>
			<RegistrationActions tournament={tournament} />
			{data.description ? (
				<MarkdownSection overrides={DESCRIPTION_OVERRIDES}>
					{TrophyMacro.asBlocks(data.description)}
				</MarkdownSection>
			) : null}
		</div>
	);
}

function useFacts(
	tournament: ReturnType<typeof useTournament>,
): FactCardItem[] {
	const { t } = useTranslation(["tournament"]);

	const teamSizeValue =
		tournament.minMembersPerTeam === tournament.maxMembersPerTeam
			? `${tournament.minMembersPerTeam}`
			: `${tournament.minMembersPerTeam}–${tournament.maxMembersPerTeam}`;

	const showsEstimatedTier = !tournament.ctx.tier && !tournament.hasStarted;

	const rankedSeason = Seasons.current(tournament.ctx.startsAt);

	const bracketProgression = bracketProgressionLabel(
		tournament.ctx.settings.bracketProgression,
	);

	return [
		{
			label: t("tournament:fact.format"),
			value: `${tournament.minMembersPerTeam}v${tournament.minMembersPerTeam}`,
		},
		{
			label: t("tournament:fact.bracket"),
			value: (
				<>
					{bracketProgression.label}
					{bracketProgression.hasUnderground ? (
						<span className={styles.underground}>
							{t("tournament:fact.bracket.underground")}
						</span>
					) : null}
				</>
			),
		},
		{
			label: t("tournament:fact.modes"),
			value: (
				<div className={styles.modes}>
					{tournament.modesIncluded.map((mode) => (
						<ModeImage key={mode} mode={mode} size={20} />
					))}
				</div>
			),
		},
		{
			label: showsEstimatedTier
				? t("tournament:fact.tier.est")
				: t("tournament:fact.tier"),
			value: tournament.ctx.tier ? (
				<TierPill tier={tournament.ctx.tier} />
			) : showsEstimatedTier && tournament.ctx.tentativeTier ? (
				<TierPill tier={tournament.ctx.tentativeTier} isTentative />
			) : (
				"-"
			),
		},
		{
			label: t("tournament:fact.ranked"),
			value:
				tournament.ranked && rankedSeason
					? t("tournament:fact.ranked.yesWithSeason", {
							season: rankedSeason.nth,
						})
					: tournament.ranked
						? t("tournament:fact.ranked.yes")
						: t("tournament:fact.ranked.no"),
		},
		{
			label: t("tournament:fact.teamSize"),
			value: teamSizeValue,
		},
	];
}

function TrophyMacroTrophy() {
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();

	if (!data.trophyModel) return null;

	const showsEstimatedTier = !tournament.ctx.tier && !tournament.hasStarted;

	return (
		<DescriptionTrophy
			model={data.trophyModel}
			tier={tournament.ctx.tier}
			tentativeTier={showsEstimatedTier ? tournament.ctx.tentativeTier : null}
		/>
	);
}
