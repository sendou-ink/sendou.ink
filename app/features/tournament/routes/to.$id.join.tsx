import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FriendCodeInput } from "~/components/FriendCodeInput";
import { ClipboardList, DoorOpen, Users } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { invariant } from "~/utils/invariant";
import { assertUnreachable } from "~/utils/types";
import {
	tournamentRegisterPage,
	tournamentTeamPage,
	userEditProfilePage,
} from "~/utils/urls";
import * as mutations from "../api/tournament-mutations";
import * as queries from "../api/tournament-queries";
import { tournamentJoinSearchParams } from "../tournament-search-params";
import { validateCanJoinTeam } from "../tournament-utils";
import styles from "./to.$id.join.module.css";

export const route = defineFileRoute("/to/:id/join", {
	preload: ({ location }) => {
		void queries.tournamentJoinTeam(
			tournamentJoinSearchParams.parse(new URLSearchParams(location.search))
				.code,
		);
	},
});

export default function JoinTeamPage() {
	const { t } = useTranslation(["tournament", "common"]);
	const user = useUser();
	const tournament = useTournament();
	const searchParams = useLocationSearchParams(tournamentJoinSearchParams);
	const data = createMemo(() =>
		queries.tournamentJoinTeam(searchParams().code),
	);
	const joinTeam = useMutation(mutations.joinTeam);

	const teamToJoin = () => {
		const teamId = data().teamId;
		return teamId ? tournament().teamById(teamId) : undefined;
	};
	const teamMemberOf = () => tournament().teamMemberOfByUser(user());
	const validationStatus = () =>
		validateCanJoinTeam({
			inviteCode: searchParams().code,
			teamToJoin: teamToJoin(),
			userId: user()?.id,
			maxTeamSize: tournament().maxMembersPerTeam,
		});

	const isAlreadyInAnotherTeam = () =>
		validationStatus() === "VALID" && Boolean(teamMemberOf());
	const isJoiningClosed = () =>
		validationStatus() === "VALID" &&
		!isAlreadyInAnotherTeam() &&
		!tournament().playersCanJoinTeams;
	const canJoin = () =>
		validationStatus() === "VALID" &&
		!isAlreadyInAnotherTeam() &&
		!isJoiningClosed();

	const textPrompt = () => {
		const status = validationStatus();
		switch (status) {
			case "MISSING_CODE":
			case "SHORT_CODE":
			case "NO_TEAM_MATCHING_CODE":
			case "TEAM_FULL":
			case "ALREADY_JOINED":
			case "NOT_LOGGED_IN":
				return t(`tournament:join.error.${status}`);
			case "VALID": {
				const team = teamToJoin();
				invariant(team);

				return t("tournament:join.VALID", {
					teamName: team.name,
					eventName: tournament().ctx.name,
				});
			}
			default: {
				assertUnreachable(status);
			}
		}
	};

	return (
		<Show
			when={
				!(
					tournament().ctx.settings.requireInGameNames &&
					user() &&
					!user()!.inGameName
				)
			}
			fallback={
				<Alert
					variation="WARNING"
					alertClassName={styles.joinAlert}
					action={
						<LinkButton to={userEditProfilePage(user()!)} size="small">
							{t("tournament:ign.editProfile")}
						</LinkButton>
					}
				>
					{t("tournament:ign.required")}
				</Alert>
			}
		>
			<div class="stack md items-center">
				{isAlreadyInAnotherTeam() ||
				isJoiningClosed() ||
				validationStatus() === "TEAM_FULL" ? (
					<Alert variation="WARNING" alertClassName={styles.joinAlert}>
						{isAlreadyInAnotherTeam()
							? t("tournament:join.alreadyInTeam")
							: isJoiningClosed()
								? t("tournament:join.closed")
								: textPrompt()}
					</Alert>
				) : (
					<div class="text-center font-semi-bold">{textPrompt()}</div>
				)}
				{isAlreadyInAnotherTeam() ? (
					<LinkButton
						to={tournamentRegisterPage(tournament().ctx.id)}
						size="small"
						variant="outlined"
						icon={<ClipboardList />}
					>
						{t("tournament:join.viewRegistration")}
					</LinkButton>
				) : teamMemberOf() ? (
					<LinkButton
						to={tournamentTeamPage({
							tournamentId: tournament().ctx.id,
							tournamentTeamId: teamMemberOf()!.id,
						})}
						size="small"
						variant="outlined"
						icon={<Users />}
					>
						{t("tournament:join.viewTeam")}
					</LinkButton>
				) : null}
				{canJoin() ? (
					<div class="text-lighter text-center font-semi-bold text-sm">
						<FriendCodeInput friendCode={user()?.friendCode} />
						{user()?.inGameName ? (
							<div class="font-bold">
								{t("tournament:join.ign", {
									inGameName: user()!.inGameName!,
								})}
							</div>
						) : null}
					</div>
				) : null}
				<div class={styles.inviteContainer}>
					{canJoin() ? (
						<div class="stack md items-center">
							<SendouButton
								isDisabled={!user()?.friendCode}
								icon={<DoorOpen />}
								isPending={joinTeam.pending()}
								testId="join-team-button"
								onClick={() =>
									void joinTeam({
										tournamentId: tournament().ctx.id,
										inviteCode: searchParams().code!,
									})
								}
							>
								{t("common:actions.join")}
							</SendouButton>
							{!user()?.friendCode ? (
								<div class="text-warning">
									{t("tournament:join.noFriendCode")}
								</div>
							) : (
								<div class="text-lighter text-xs text-center">
									{t("tournament:join.friendSuggestion")}
								</div>
							)}
						</div>
					) : null}
				</div>
			</div>
		</Show>
	);
}
