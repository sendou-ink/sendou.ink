import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { ModeImage, StageImage } from "~/components/Image";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import { UserCard } from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import styles from "./TeamWithRoster.module.css";

type RosterMember = Omit<TournamentTeamFull["members"][number], "createdAt"> & {
	noteSentiment: Tables["PrivateUserNote"]["sentiment"] | null;
	friendCode: string | null;
};

export function TeamWithRoster(props: {
	team: Pick<TournamentTeamFull, "name" | "logoUrl"> & {
		members: RosterMember[];
	};
	mapPool?: Array<Pick<Tables["MapPoolMap"], "stageId" | "mode">> | null;
	seed?: number;
	bracketLabel?: string;
	teamPageUrl?: string;
	activePlayers?: Tables["User"]["id"][];
}) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();
	const tournament = useTournament();

	return (
		<div>
			<div class={styles.teamWithRoster}>
				<div class={styles.teamWithRosterName}>
					<div class="stack horizontal sm justify-end items-end">
						<Avatar
							size="xxs"
							url={props.team.logoUrl}
							identiconInput={props.team.name}
						/>
						{props.seed ? (
							<div class={styles.teamWithRosterSeed}>
								{props.bracketLabel ? `${props.bracketLabel} ` : null}#
								{props.seed}
							</div>
						) : null}
					</div>{" "}
					{props.teamPageUrl ? (
						<a
							href={props.teamPageUrl}
							class={styles.teamWithRosterTeamName}
							data-testid="team-name"
							title={props.team.name}
						>
							{props.team.name}
						</a>
					) : (
						<span class={styles.teamWithRosterTeamName} title={props.team.name}>
							{props.team.name}
						</span>
					)}
				</div>
				<ul class={styles.teamWithRosterMembers}>
					<For each={props.team.members} keyed={(member) => member.userId}>
						{(member) => {
							const name = () => {
								if (!tournament().ctx.settings.requireInGameNames) {
									return member().username;
								}

								return member().inGameName ?? member().username;
							};

							return (
								<li class={styles.teamMemberRow}>
									{member().role === "OWNER" ? (
										<span class={`${styles.teamMemberNameRole}`}>
											{t("tournament:roster.role.captain.short")}
										</span>
									) : null}
									{member().isSub && member().role !== "OWNER" ? (
										<span
											class={`${styles.teamMemberNameRole} ${styles.teamMemberNameRoleSub}`}
										>
											{t("tournament:roster.role.sub.short")}
										</span>
									) : null}
									<TeamMember
										member={member()}
										name={name()}
										isInactive={Boolean(
											props.activePlayers &&
												!props.activePlayers.includes(member().userId),
										)}
									/>
									{member().friendCode ? (
										<div class="text-xs text-lighter">
											{tournament().isOrganizer(user()) &&
											member().isFreshAccount ? (
												<FreshAccountEmoji />
											) : null}
											SW-{member().friendCode}
										</div>
									) : null}
								</li>
							);
						}}
					</For>
				</ul>
			</div>
			{props.mapPool && props.mapPool.length > 0 ? (
				<TeamMapPool mapPool={props.mapPool} />
			) : null}
		</div>
	);
}

function TeamMember(props: {
	member: RosterMember;
	name: string;
	isInactive: boolean;
}) {
	return (
		<UserCard userId={props.member.userId}>
			<span
				class={[
					styles.teamWithRosterMember,
					{
						[styles.teamWithRosterMemberInactive]: props.isInactive,
					},
				]}
			>
				<Avatar
					user={{ ...props.member, id: props.member.userId }}
					size="xxs"
					class={
						props.isInactive
							? styles.teamWithRosterMemberAvatarInactive
							: undefined
					}
					sentiment={props.member.noteSentiment ?? undefined}
				/>
				<span
					class={[styles.teamMemberName, "truncate"]}
					data-testid="team-member-name"
				>
					{props.name}
				</span>
			</span>
		</UserCard>
	);
}

function FreshAccountEmoji() {
	const { t } = useTranslation(["tournament"]);

	return (
		<span class="text-md mr-2" title={t("tournament:roster.freshAccount")}>
			👶
		</span>
	);
}

function TeamMapPool(props: {
	mapPool: Array<Pick<Tables["MapPoolMap"], "stageId" | "mode">>;
}) {
	const sortedMapPool = () =>
		props.mapPool.toSorted(
			(a, b) =>
				modesShort.indexOf(a.mode) - modesShort.indexOf(b.mode) ||
				a.stageId - b.stageId,
		);

	return (
		<div
			class={[
				styles.teamWithRosterMapPool,
				{
					[styles.teamWithRosterMapPool3Columns]:
						props.mapPool.length % 3 === 0,
				},
			]}
		>
			<For each={sortedMapPool()} keyed={false}>
				{(map) => (
					<div>
						<StageImage
							stageId={map().stageId}
							width={85}
							testId={`team-map-pool-${map().mode}-${map().stageId}`}
						/>
						<div class={styles.teamWithRosterMapPoolModeInfo}>
							<ModeImage mode={map().mode} size={16} />
						</div>
					</div>
				)}
			</For>
		</div>
	);
}
