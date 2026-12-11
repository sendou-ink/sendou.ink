// twin-of: TournamentResultsGraphic.tsx@163392c1c806
import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { TierPill } from "~/components/TierPill";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentPage } from "~/utils/urls";
import {
	GraphicContainer,
	GraphicDateSubtitle,
	GraphicFooter,
	GraphicHeader,
	GraphicPlacementCell,
	GraphicSiteUrl,
	type GraphicTeam,
	GraphicTeamRow,
	GraphicTeamsList,
	GraphicTitle,
} from "./Graphic";
import styles from "./TournamentResultsGraphic.module.css";

export interface TournamentResultsGraphicTeam extends GraphicTeam {
	placement: number;
}

export function TournamentResultsGraphic(props: {
	tournamentId: number;
	tournamentName: string;
	startTime: Date;
	logoUrl?: string;
	tier?: number;
	organization?: { name: string; avatarUrl?: string };
	teams: TournamentResultsGraphicTeam[];
	teamsCount: number;
	playersCount: number;
}) {
	return (
		<GraphicContainer>
			<TournamentGraphicHeader
				tournamentName={props.tournamentName}
				startTime={props.startTime}
				logoUrl={props.logoUrl}
				tier={props.tier}
				organization={props.organization}
			/>
			<GraphicTeamsList>
				<For each={props.teams}>
					{(team) => (
						<GraphicTeamRow
							team={team}
							highlighted={team.placement === 1}
							leading={<GraphicPlacementCell placement={team.placement} />}
						/>
					)}
				</For>
			</GraphicTeamsList>
			<TournamentGraphicFooter
				teamsCount={props.teamsCount}
				playersCount={props.playersCount}
				path={tournamentPage(props.tournamentId)}
			/>
		</GraphicContainer>
	);
}

export function TournamentGraphicHeader(props: {
	tournamentName: string;
	startTime: Date;
	logoUrl?: string;
	tier?: number;
	organization?: { name: string; avatarUrl?: string };
}) {
	return (
		<GraphicHeader
			avatarUrl={props.logoUrl}
			identiconInput={props.tournamentName}
			titleRow={
				<GraphicTitle>
					{props.tournamentName}
					{typeof props.tier === "number" ? (
						<span class={styles.tierPillContainer}>
							<TierPill tier={props.tier} withoutAnimation />
						</span>
					) : null}
				</GraphicTitle>
			}
			subtitle={<GraphicDateSubtitle date={props.startTime} />}
			trailing={
				props.organization ? (
					<>
						<span class={[styles.organizationName, "truncate"]}>
							{props.organization.name}
						</span>
						<Avatar
							url={props.organization.avatarUrl}
							identiconInput={props.organization.name}
							size="xs"
							alt=""
						/>
					</>
				) : null
			}
		/>
	);
}

export function TournamentGraphicFooter(props: {
	teamsCount: number;
	playersCount: number;
	path: string;
}) {
	const { t } = useTranslation(["calendar"]);

	return (
		<GraphicFooter>
			<div>
				{t("calendar:count.teams", { count: props.teamsCount })} ·{" "}
				{t("calendar:count.players", { count: props.playersCount })}
			</div>
			<GraphicSiteUrl path={props.path} />
		</GraphicFooter>
	);
}
