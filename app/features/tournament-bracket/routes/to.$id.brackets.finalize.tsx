import { type RouteProps, useLocation } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Loading,
	lazy,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Badge } from "~/components/Badge";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouSwitch } from "~/components/elements/Switch";
import { FormMessage } from "~/components/FormMessage";
import { Placement } from "~/components/Placement";
import { useTournament } from "~/features/tournament/tournament-context";
import type {
	TournamentBadgeReceivers,
	TournamentTrophyReceiver,
} from "~/features/tournament-bracket/tournament-bracket-schemas";
import {
	validateBadgeReceivers,
	validateTrophyReceiver,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { ParticipationPill } from "~/features/user-page/components/ParticipationPill";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { invariant } from "~/utils/invariant";
import * as tournamentBracketQueries from "../api/tournament-bracket-queries";
import {
	type TournamentFinalizeData,
	tournamentFinalize,
} from "../api/tournament-bracket-queries";
import { useBracketsPage } from "../brackets-page-context";
import styles from "./to.$id.brackets.finalize.module.css";

export const route = defineFileRoute("/to/:id/brackets/finalize", {
	preload: ({ params }) =>
		void tournamentBracketQueries.tournamentFinalize(params.id),
});

const Trophy = lazy(() => import("~/features/trophies/components/Trophy"), {
	export: "Trophy",
});

export default function TournamentFinalizePage(
	props: RouteProps<"/to/:id/brackets/finalize">,
) {
	const data = createMemo(() => tournamentFinalize(props.params.id));
	const { t } = useTranslation(["tournament"]);
	const location = useLocation();
	const tournament = useTournament();
	const winnerStandings = () =>
		data().standings.filter((standing) =>
			data().winnerTournamentTeamIds.includes(standing.tournamentTeamId),
		);
	const trophyDefaultUserIds = () =>
		data().trophy
			? R.unique(
					winnerStandings().flatMap((standing) =>
						tournament().minMembersPerTeam === standing.members.length
							? standing.members.map((m) => m.userId)
							: [],
					),
				)
			: [];

	const [isAssignBadgesLaterSelected, setIsAssignBadgesLaterSelected] =
		createSignal(false);
	const [badgeReceivers, setBadgeReceivers] =
		createSignal<TournamentBadgeReceivers>([]);
	const [trophyReceiverUserIds, setTrophyReceiverUserIds] = createSeededSignal<
		Array<number>
	>(() => trophyDefaultUserIds());

	const bracketUrl = () => location.pathname.replace(/\/finalize$/, "");

	const tournamentHasBadges = () => data().badges.length > 0;
	const tournamentHasTrophy = () => Boolean(data().trophy);

	const trophyReceiver = (): TournamentTrophyReceiver | null => {
		const trophy = data().trophy;

		return trophy && winnerStandings().length > 0
			? { trophyId: trophy.id, userIds: trophyReceiverUserIds() }
			: null;
	};

	const badgesError = () =>
		!isAssignBadgesLaterSelected() && !tournamentHasTrophy()
			? validateBadgeReceivers({
					badgeReceivers: badgeReceivers(),
					badges: data().badges,
				})
			: null;

	const trophyError = () =>
		tournamentHasTrophy()
			? validateTrophyReceiver({
					trophyReceiver: trophyReceiver(),
					trophy: data().trophy ?? null,
					firstPlaceTeams: winnerStandings().map((standing) => ({
						memberUserIds: standing.members.map((member) => member.userId),
					})),
				})
			: null;

	const error = () => badgesError() ?? trophyError();

	return (
		<Show when={data()}>
			<SendouDialog
				isOpen
				onCloseTo={bracketUrl()}
				heading={t("tournament:actions.finalize")}
			>
				<FinalizeForm
					error={error()}
					isAssigningBadges={
						!isAssignBadgesLaterSelected() &&
						tournamentHasBadges() &&
						!tournamentHasTrophy()
					}
					trophyReceiver={trophyReceiver()}
					badgeReceivers={
						!trophyReceiver() &&
						tournamentHasBadges() &&
						!isAssignBadgesLaterSelected()
							? badgeReceivers()
							: null
					}
				>
					{tournamentHasTrophy() &&
					data().trophy &&
					winnerStandings().length > 0 ? (
						<NewTrophyReceiversSelector
							trophy={data().trophy!}
							winnerStandings={winnerStandings()}
							trophyReceiverUserIds={trophyReceiverUserIds()}
							setTrophyReceiverUserIds={setTrophyReceiverUserIds}
						/>
					) : tournamentHasBadges() ? (
						<>
							<SendouSwitch
								isSelected={isAssignBadgesLaterSelected()}
								onChange={setIsAssignBadgesLaterSelected}
								data-testid="assign-badges-later-switch"
							>
								{t("tournament:actions.finalize.assignBadgesLater")}
							</SendouSwitch>
							{!isAssignBadgesLaterSelected() ? (
								<NewBadgeReceiversSelector
									badges={data().badges}
									standings={data().standings}
									badgeReceivers={badgeReceivers()}
									setBadgeReceivers={setBadgeReceivers}
								/>
							) : null}
						</>
					) : null}
				</FinalizeForm>
			</SendouDialog>
		</Show>
	);
}

function FinalizeForm(props: {
	children: JSX.Element;
	error:
		| ReturnType<typeof validateBadgeReceivers>
		| ReturnType<typeof validateTrophyReceiver>;
	isAssigningBadges: boolean;
	trophyReceiver: TournamentTrophyReceiver | null;
	badgeReceivers: TournamentBadgeReceivers | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const { finalizeTournament } = useBracketsPage();

	return (
		<div class="stack md">
			<div class="stack md">{props.children}</div>
			<div class="stack horizontal md justify-center mt-2">
				<SendouButton
					testId="confirm-button"
					isDisabled={Boolean(props.error)}
					isPending={finalizeTournament.pending()}
					onClick={() =>
						void finalizeTournament({
							tournamentId: tournament().ctx.id,
							trophyReceiver: props.trophyReceiver,
							badgeReceivers: props.badgeReceivers,
						})
					}
				>
					{t(
						props.isAssigningBadges
							? "tournament:actions.finalize.action.withBadges"
							: "tournament:actions.finalize.action",
					)}
				</SendouButton>
			</div>
			{props.error ? (
				<FormMessage type="error" class="text-center">
					{t(`tournament:actions.finalize.error.${props.error}`)}
				</FormMessage>
			) : (
				<FormMessage type="info" class="text-center">
					{t("tournament:actions.finalize.info")}
				</FormMessage>
			)}
		</div>
	);
}

function NewBadgeReceiversSelector(props: {
	badges: TournamentFinalizeData["badges"];
	standings: TournamentFinalizeData["standings"];
	badgeReceivers: TournamentBadgeReceivers;
	setBadgeReceivers: (owners: TournamentBadgeReceivers) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const id = createUniqueId();

	const handleTeamSelected =
		(badgeId: number) => (e: Event & { currentTarget: HTMLSelectElement }) => {
			const newReceivers = props.badgeReceivers.filter(
				(receiver) => receiver.badgeId !== badgeId,
			);

			if (e.currentTarget.value !== "") {
				const newOwnerTournamentTeamId = Number(e.currentTarget.value);
				const newOwnerStanding = props.standings.find(
					(standing) => standing.tournamentTeamId === newOwnerTournamentTeamId,
				);
				invariant(newOwnerStanding);

				const defaultSelected =
					tournament().minMembersPerTeam === newOwnerStanding.members.length;

				newReceivers.push({
					badgeId,
					tournamentTeamId: newOwnerTournamentTeamId,
					userIds: defaultSelected
						? newOwnerStanding.members.map((m) => m.userId)
						: [],
				});
			}

			props.setBadgeReceivers(newReceivers);
		};

	const handleReceiverSelected =
		({ badgeId, userId }: { badgeId: number; userId: number }) =>
		(isSelected: boolean) => {
			const newReceivers = props.badgeReceivers.map((receiver) => {
				if (receiver.badgeId !== badgeId) return receiver;

				const newUserIds = isSelected
					? [...receiver.userIds, userId]
					: receiver.userIds.filter(
							(receiverUserId) => receiverUserId !== userId,
						);

				return {
					...receiver,
					userIds: newUserIds,
				};
			});

			props.setBadgeReceivers(newReceivers);
		};

	return (
		<div class="stack lg">
			<For each={props.badges} keyed={(badge) => badge.id}>
				{(badge) => {
					const receiver = () =>
						props.badgeReceivers.find((owner) => owner.badgeId === badge().id);
					const standingToReceive = () =>
						props.standings.find(
							(standing) =>
								standing.tournamentTeamId === receiver()?.tournamentTeamId,
						);
					const selectedValue = () =>
						String(receiver()?.tournamentTeamId ?? "");

					return (
						<div class="stack md">
							<h2 class="stack sm horizontal items-center text-sm">
								<div class="finalize__badge-container">
									<Badge badge={badge()} size={32} isAnimated />
								</div>{" "}
								{badge().displayName}
							</h2>
							<div>
								<label for={`${id}-${badge().id}`}>
									{t("tournament:finalize.receivingTeam.label")}
								</label>
								<select
									id={`${id}-${badge().id}`}
									value={selectedValue()}
									onChange={(e) => handleTeamSelected(badge().id)(e)}
								>
									<option value="" selected={selectedValue() === ""}>
										{t("tournament:finalize.receivingTeam.placeholder")}
									</option>
									<For each={props.standings} keyed={(s) => s.name}>
										{(standing) => (
											<option
												value={standing().tournamentTeamId}
												selected={
													selectedValue() ===
													String(standing().tournamentTeamId)
												}
											>
												<Placement placement={standing().placement} plain />){" "}
												{standing().name}
											</option>
										)}
									</For>
								</select>
							</div>
							<For
								each={standingToReceive()?.members ?? []}
								keyed={(member) => member.userId}
							>
								{(member, i) => (
									<div class="stack sm">
										<div class="stack horizontal items-center">
											<SendouSwitch
												isSelected={receiver()?.userIds.includes(
													member().userId,
												)}
												onChange={(isSelected) =>
													handleReceiverSelected({
														badgeId: badge().id,
														userId: member().userId,
													})(isSelected)
												}
											/>
											<Avatar
												user={{ ...member(), id: member().userId }}
												size="xxs"
												class="mr-2"
											/>
											{member().username}
										</div>
										<div class="stack horizontal sm items-end">
											<ParticipationPill setResults={member().setResults} />
										</div>
										{i() !== (standingToReceive()?.members.length ?? 0) - 1 ? (
											<Divider class="mt-3" />
										) : null}
									</div>
								)}
							</For>
						</div>
					);
				}}
			</For>
		</div>
	);
}

function NewTrophyReceiversSelector(props: {
	trophy: NonNullable<TournamentFinalizeData["trophy"]>;
	winnerStandings: TournamentFinalizeData["standings"];
	trophyReceiverUserIds: Array<number>;
	setTrophyReceiverUserIds: (userIds: Array<number>) => void;
}) {
	const handleReceiverSelected = (userId: number) => (isSelected: boolean) => {
		if (isSelected) {
			props.setTrophyReceiverUserIds([...props.trophyReceiverUserIds, userId]);
		} else {
			props.setTrophyReceiverUserIds(
				props.trophyReceiverUserIds.filter((id) => id !== userId),
			);
		}
	};

	return (
		<div class="stack md">
			<Loading
				fallback={<div class={styles.trophyPlaceholder} aria-busy="true" />}
			>
				<Trophy model={props.trophy.model} />
			</Loading>
			<For
				each={props.winnerStandings}
				keyed={(standing) => standing.tournamentTeamId}
			>
				{(standing) => (
					<>
						<Divider />
						{props.winnerStandings.length > 1 ? (
							<h2 class="text-sm">{standing().name}</h2>
						) : null}
						<For each={standing().members} keyed={(member) => member.userId}>
							{(member, i) => (
								<div class="stack sm">
									<div class="stack horizontal items-center">
										<SendouSwitch
											isSelected={props.trophyReceiverUserIds.includes(
												member().userId,
											)}
											onChange={(isSelected) =>
												handleReceiverSelected(member().userId)(isSelected)
											}
										/>
										<Avatar
											user={{ ...member(), id: member().userId }}
											size="xxs"
											class="mr-2"
										/>
										{member().username}
									</div>
									<div class="stack horizontal sm items-end">
										<ParticipationPill setResults={member().setResults} />
									</div>
									{i() !== standing().members.length - 1 ? (
										<Divider class="mt-3" />
									) : null}
								</div>
							)}
						</For>
					</>
				)}
			</For>
		</div>
	);
}
