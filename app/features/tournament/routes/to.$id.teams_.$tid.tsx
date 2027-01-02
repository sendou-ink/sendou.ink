import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	For,
	Show,
	useContext,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { ModeImage, StageImage } from "~/components/Image";
import { InviteLinkInput } from "~/components/InviteLinkInput";
import { HardDriveDownload, UserPlus } from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { useUser } from "~/features/auth/core/user";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import {
	TournamentRunGraphic,
	type TournamentRunGraphicSeriesWin,
} from "~/features/img-export/components/TournamentRunGraphic";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentJoinPage } from "~/features/tournament/tournament-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import {
	useUserCardFriendCodes,
	useUserCards,
} from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { TournamentMaplistSource } from "~/modules/tournament-map-list-generator/types";
import { instantToDate } from "~/utils/dates";
import {
	SENDOU_INK_BASE_URL,
	teamPage,
	tournamentMatchPage,
	tournamentTeamPage,
} from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TeamWithRoster } from "../components/TeamWithRoster";
import type * as Standings from "../core/Standings";
import styles from "./to.$id.teams_.$tid.module.css";

export const route = defineFileRoute("/to/:id/teams/:tid", {
	preload: ({ params }) => {
		void queries.tournamentTeamPage(params.id, params.tid);
	},
});

const TeamPageContext =
	createContext<Accessor<queries.TournamentTeamPageData>>();

const useTeamPageData = () => useContext(TeamPageContext)!;

export default function TournamentTeamPage(
	props: RouteProps<"/to/:id/teams/:tid">,
) {
	const data = createMemo(() =>
		queries.tournamentTeamPage(props.params.id, props.params.tid),
	);

	useUserCards(() => [
		...data().team.members.map((member) => member.userId),
		...data().sets.flatMap((set) =>
			set.opponent.roster.map((opponent) => opponent.id),
		),
	]);
	useUserCardFriendCodes(() => data().friendCodes);

	useMetaTags(() => ({
		title: `${data().team.name} @ ${data().tournamentName}`,
		description: `${data().team.name} roster (${data()
			.team.members.map((m) => m.username)
			.join(", ")}) and sets in ${data().tournamentName}.`,
		image: data().team.logoUrl
			? {
					url: data().team.logoUrl!,
					dimensions: { width: 124, height: 124 },
				}
			: undefined,
	}));

	return (
		<TeamPageContext value={data}>
			<TeamPageContent />
		</TeamPageContext>
	);
}

function TeamPageContent() {
	const { t } = useTranslation(["tournament"]);
	const data = useTeamPageData();
	const tournament = useTournament();
	const statSquares = () => {
		const seedInfo = divisionSeedInfo(tournament(), data().tournamentTeamId);

		const record = data().record;

		return record && seedInfo ? { record, ...seedInfo } : null;
	};

	return (
		<div class="stack lg">
			<div class="stack sm">
				<TeamWithRoster
					team={data().team}
					mapPool={data().team.mapPool}
					activePlayers={data().activePlayers}
				/>
				<Show
					when={
						data().team.team && !data().team.team!.deletedAt
							? data().team.team
							: null
					}
				>
					{(team) => (
						<a href={teamPage(team().customUrl)} class="text-xxs text-center">
							{t("tournament:team.teamPage")}
						</a>
					)}
				</Show>
				<Show when={data().subInviteCode}>
					{(inviteCode) => <AddSubPopover inviteCode={inviteCode()} />}
				</Show>
			</div>
			<Show when={statSquares()}>
				{(squares) => (
					<StatSquares
						record={squares().record}
						seed={squares().seed}
						teamsCount={squares().teamsCount}
					/>
				)}
			</Show>
			<RunImageExport />
			<div class={styles.teamSets}>
				<For each={data().sets} keyed={(set) => set.tournamentMatchId}>
					{(set) => <SetInfo set={set()} team={data().team} />}
				</For>
			</div>
		</div>
	);
}

function StatSquares(props: {
	record: Standings.TeamRecord;
	seed: number;
	teamsCount: number;
}) {
	const { t } = useTranslation(["tournament"]);
	const data = useTeamPageData();

	const setsTotal = () => props.record.setWins + props.record.setLosses;
	const mapsTotal = () => props.record.mapWins + props.record.mapLosses;

	return (
		<div class={styles.teamStats}>
			<div class={styles.teamStat}>
				<div class={styles.teamStatTitle}>{t("tournament:team.setWins")}</div>
				<div class={styles.teamStatMain}>
					{props.record.setWins} / {setsTotal()}
				</div>
				<div class={styles.teamStatSub}>
					{winPercentage(props.record.setWins, setsTotal())}%
				</div>
			</div>

			<div class={styles.teamStat}>
				<div class={styles.teamStatTitle}>{t("tournament:team.mapWins")}</div>
				<div class={styles.teamStatMain}>
					{props.record.mapWins} / {mapsTotal()}
				</div>
				<div class={styles.teamStatSub}>
					{winPercentage(props.record.mapWins, mapsTotal())}%
				</div>
			</div>

			<div class={styles.teamStat}>
				<div class={styles.teamStatTitle}>{t("tournament:team.seed")}</div>
				<div class={styles.teamStatMain}>{props.seed}</div>
				<div class={styles.teamStatSub}>
					{t("tournament:team.seed.footer", { count: props.teamsCount })}
				</div>
			</div>

			<div class={styles.teamStat}>
				<div class={styles.teamStatTitle}>{t("tournament:team.placement")}</div>
				<div class={styles.teamStatMain}>
					{data().placement ? (
						<Placement placement={data().placement!} textOnly />
					) : (
						"-"
					)}
					{data().undergroundPlacement ? (
						<>
							{" "}
							/ <Placement placement={data().undergroundPlacement!} textOnly />
						</>
					) : null}
				</div>
				{data().undergroundPlacement ? (
					<div class={styles.teamStatSub}>
						{t("tournament:team.placement.footer")}
					</div>
				) : null}
				{data().division ? (
					<div class={styles.teamStatSub}>{data().division}</div>
				) : null}
			</div>
		</div>
	);
}

function AddSubPopover(props: { inviteCode: string }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const data = useTeamPageData();

	const subsAvailableToAdd = () =>
		tournament().maxMembersPerTeam - data().team.members.length;

	const inviteLink = () =>
		`${SENDOU_INK_BASE_URL}${tournamentJoinPage({
			tournamentId: tournament().ctx.id,
			inviteCode: props.inviteCode,
		})}`;

	return (
		<SendouPopover
			popoverClassName="text-xs"
			trigger={
				<SendouButton
					class="mx-auto"
					variant="outlined"
					size="small"
					icon={<UserPlus />}
					data-testid="add-sub-button"
				>
					{t("tournament:actions.addSub")}
				</SendouButton>
			}
		>
			{t("tournament:actions.sub.prompt", { count: subsAvailableToAdd() })}
			{subsAvailableToAdd() > 0 ? (
				<>
					<Divider class="my-2" />
					<InviteLinkInput link={inviteLink()} />
				</>
			) : null}
		</SendouPopover>
	);
}

function winPercentage(won: number, total: number) {
	return total === 0 ? 0 : Math.round((won / total) * 100);
}

function RunImageExport() {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const data = useTeamPageData();
	const tournament = useTournament();
	const [comps, setComps] = createSignal<queries.TournamentTeamCompsData>();
	let compsRequested = false;

	const isOwnTeam = () =>
		data().team.members.some((member) => member.userId === user()?.id);

	const handleOpen = () => {
		if (compsRequested) return;
		compsRequested = true;

		queries
			.tournamentTeamComps(
				String(tournament().ctx.id),
				String(data().tournamentTeamId),
			)
			.then(setComps, () => {
				compsRequested = false;
			});
	};

	const graphicProps = createMemo(() => {
		const placement = data().placement!;
		const compByMatchId = new Map(
			comps()?.opponentComps.map((opponentComp) => [
				opponentComp.tournamentMatchId,
				opponentComp.comp,
			]),
		);

		const seriesWins = seriesWinsForGraphic({
			placement,
			previousWins: comps()?.previousSeriesWins,
			currentWin: {
				name: tournament().ctx.name,
				startTime: instantToDate(tournament().ctx.startsAt),
			},
		});

		const activePlayers = data().activePlayers ?? [];
		const ownPlayers =
			activePlayers.length > 0
				? data().team.members.filter((member) =>
						activePlayers.includes(member.userId),
					)
				: data().team.members;

		const graphicTeam = {
			placement,
			name: data().team.name,
			logoUrl: data().team.logoUrl ?? undefined,
			players: ownPlayers.map((player) => ({
				name: player.username,
				countryCode: player.country ?? undefined,
			})),
			weapons: comps()?.ownComp ?? [],
		};

		const matches = data().sets.map((set) => {
			const { bracketName, roundNameWithoutMatchIdentifier } =
				set.matchContextNames;
			const opponentTeam = tournament().teamById(set.opponent.id);

			return {
				opponent: {
					name: set.opponent.name,
					logoUrl: opponentTeam?.logoUrl ?? undefined,
					seed: opponentTeam?.seed,
					players: set.opponent.roster.map((rosterUser) => ({
						name: rosterUser.username,
						countryCode: rosterUser.country ?? undefined,
					})),
					weapons: compByMatchId.get(set.tournamentMatchId) ?? [],
				},
				ownScore: set.score[0],
				opponentScore: set.score[1],
				roundName: roundNameWithoutMatchIdentifier ?? "",
				bracketName: bracketName ?? "",
			};
		});

		return { seriesWins, graphicTeam, matches };
	});

	return (
		<Show when={isOwnTeam() && typeof data().placement === "number"}>
			<ImageExportDialog
				trigger={
					<SendouButton
						size="small"
						variant="outlined"
						icon={<HardDriveDownload />}
						onClick={handleOpen}
						class="mx-auto"
					>
						{t("common:imageExport.export")}
					</SendouButton>
				}
				heading={t("common:imageExport.export")}
				filename={`tournament-${tournament().ctx.id}-run`}
			>
				{comps() ? (
					<TournamentRunGraphic
						tournamentId={tournament().ctx.id}
						tournamentTeamId={data().tournamentTeamId}
						tournamentName={tournament().ctx.name}
						startTime={instantToDate(tournament().ctx.startsAt)}
						logoUrl={tournament().ctx.logoUrl ?? undefined}
						tier={tournament().ctx.tier ?? undefined}
						organization={
							tournament().ctx.organization
								? {
										name: tournament().ctx.organization!.name,
										avatarUrl:
											tournament().ctx.organization!.logoUrl ?? undefined,
									}
								: undefined
						}
						team={graphicProps().graphicTeam}
						seed={tournament().teamById(data().tournamentTeamId)?.seed}
						matches={graphicProps().matches}
						teamsCount={tournament().ctx.teams.length}
						playersCount={data().participatedUsersCount}
						seriesWins={graphicProps().seriesWins}
					/>
				) : null}
			</ImageExportDialog>
		</Show>
	);
}

function SetInfo(props: {
	set: queries.TournamentTeamPageData["sets"][number];
	team: TournamentTeamFull;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const sourceToText = (source: TournamentMaplistSource, mapIndex: number) => {
		switch (source) {
			case "BOTH":
				return t("tournament:pickInfo.both");
			case "DEFAULT":
				return t("tournament:pickInfo.default");
			case "RANDOM":
				return t("tournament:pickInfo.random");
			case "COUNTERPICK": {
				if (mapIndex > 0) {
					const previousMap = props.set.maps[mapIndex - 1];
					const counterpickerName =
						previousMap.result === "win"
							? props.set.opponent.name
							: props.team.name;
					return t("tournament:pickInfo.team.counterpick", {
						team: counterpickerName,
					});
				}
				return t("tournament:pickInfo.counterpick");
			}
			case "TO":
				return null;
			default: {
				const teamName =
					source === props.set.opponent.id
						? props.set.opponent.name
						: props.team.name;

				return t("tournament:pickInfo.team.specific", { team: teamName });
			}
		}
	};

	return (
		<div class={styles.teamSet}>
			<div class={styles.teamSetTopContainer}>
				<div class={styles.teamSetScore}>{props.set.score.join("-")}</div>
				<a
					href={tournamentMatchPage({
						matchId: props.set.tournamentMatchId,
						tournamentId: tournament().ctx.id,
					})}
					class={styles.teamSetRoundName}
				>
					{props.set.matchContextNames.roundNameWithoutMatchIdentifier}{" "}
					{tournament().ctx.settings.bracketProgression.length > 1 ? (
						<>- {props.set.matchContextNames.bracketName}</>
					) : null}
				</a>
			</div>
			<div class={styles.overlapDivider}>
				<div class="stack horizontal sm">
					<For each={props.set.maps} keyed={false}>
						{(map, i) => (
							<SendouPopover
								trigger={
									<SendouButton variant="minimal">
										<ModeImage
											mode={map().modeShort}
											size={20}
											containerClassName={
												map().result === "loss"
													? `${styles.teamSetMode} ${styles.teamSetModeLoss}`
													: styles.teamSetMode
											}
										/>
									</SendouButton>
								}
								placement="top"
							>
								<div class={styles.teamSetStageContainer}>
									<StageImage
										stageId={map().stageId}
										width={125}
										class="rounded-sm"
									/>
									{sourceToText(map().source, i)}
								</div>
							</SendouPopover>
						)}
					</For>
				</div>
			</div>
			<div class={styles.teamSetOpponent}>
				<div class={styles.teamSetOpponentVs}>{t("tournament:team.vs")}</div>
				<a
					href={tournamentTeamPage({
						tournamentTeamId: props.set.opponent.id,
						tournamentId: tournament().ctx.id,
					})}
					class={styles.teamSetOpponentTeam}
				>
					{props.set.opponent.name}
				</a>
				<div class={styles.teamSetOpponentMembers}>
					<For each={props.set.opponent.roster} keyed={(user) => user.id}>
						{(user) => <OpponentMember user={user()} />}
					</For>
				</div>
			</div>
		</div>
	);
}

function OpponentMember(props: {
	user: queries.TournamentTeamPageData["sets"][number]["opponent"]["roster"][number];
}) {
	const cardData = useUserCardData(() => props.user.id);

	return (
		<UserCard userId={props.user.id}>
			<span class={styles.teamSetOpponentMember}>
				<Avatar
					user={props.user}
					size="xxs"
					sentiment={cardData()?.privateNote?.sentiment}
				/>
				{props.user.username}
			</span>
		</UserCard>
	);
}

/** The current win is part of the count, but only shown when the team has no earlier title. */
function seriesWinsForGraphic({
	placement,
	previousWins,
	currentWin,
}: {
	placement?: number;
	previousWins?: Array<{ name: string; startTime: Temporal.Instant }> | null;
	currentWin: TournamentRunGraphicSeriesWin;
}) {
	if (placement !== 1 || !previousWins) return;

	const previousWinsWithDates = previousWins.map((win) => ({
		name: win.name,
		startTime: instantToDate(win.startTime),
	}));

	return {
		totalCount: previousWinsWithDates.length + 1,
		first: previousWinsWithDates[0] ?? currentWin,
		latest:
			previousWinsWithDates.length > 1
				? previousWinsWithDates.at(-1)
				: undefined,
	};
}

/** Seeds count within the team's division (starting bracket), as on the teams list and in the bracket, the placement square names the division. */
function divisionSeedInfo(tournament: Tournament, tournamentTeamId: number) {
	const team = tournament.teamById(tournamentTeamId);
	if (!team) return null;

	const startingBracketIdx = team.startingBracketIdx ?? 0;

	return {
		seed: team.seed,
		teamsCount: tournament.ctx.teams.filter(
			(candidate) => (candidate.startingBracketIdx ?? 0) === startingBracketIdx,
		).length,
	};
}
