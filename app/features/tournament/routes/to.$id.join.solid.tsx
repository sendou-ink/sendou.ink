// twin-of: to.$id.join.tsx@0e5aaa796c1c
import { useLocation } from "@solidjs/router";
import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton } from "~/components/elements/Button";
import { FriendCodeInput } from "~/components/FriendCodeInput";
import { ClipboardList, DoorOpen, Users } from "~/components/icons/lucide";
import { SubmitButton } from "~/components/SubmitButton";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { useFetcher } from "~/glue/fetcher";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { invariant } from "~/utils/invariant";
import { assertUnreachable } from "~/utils/types";
import {
	tournamentRegisterPage,
	tournamentTeamPage,
	userEditProfilePage,
} from "~/utils/urls";
import type { loader } from "../loaders/to.$id.join.server";
import { validateCanJoinTeam } from "../tournament-utils";
import styles from "./to.$id.join.module.css";

export default function JoinTeamPage() {
	const { t } = useTranslation(["tournament", "common"]);
	const user = useUser();
	const tournament = useTournament();
	const data = useLoaderData<typeof loader>();
	const location = useLocation();
	const fetcher = useFetcher();

	const teamToJoin = () =>
		data.teamId ? tournament().teamById(data.teamId) : undefined;
	const teamMemberOf = () => tournament().teamMemberOfByUser(user());
	const validationStatus = () =>
		validateCanJoinTeam({
			inviteCode: data.inviteCode,
			teamToJoin: teamToJoin(),
			userId: user()?.id,
			maxTeamSize: tournament().maxMembersPerTeam,
		});

	const isAlreadyInAnotherTeam = () =>
		validationStatus() === "VALID" && Boolean(teamMemberOf());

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

	const formAction = () => `${location.pathname}${location.search}`;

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
				{isAlreadyInAnotherTeam() || validationStatus() === "TEAM_FULL" ? (
					<Alert variation="WARNING" alertClassName={styles.joinAlert}>
						{isAlreadyInAnotherTeam()
							? t("tournament:join.alreadyInTeam")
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
				{validationStatus() === "VALID" && !isAlreadyInAnotherTeam() ? (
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
				<form
					method="post"
					action={formAction()}
					class={styles.inviteContainer}
					onSubmit={(event) => {
						event.preventDefault();
						void fetcher.submit(event.currentTarget, {
							method: "post",
							action: formAction(),
						});
					}}
				>
					{validationStatus() === "VALID" && !isAlreadyInAnotherTeam() ? (
						<div class="stack md items-center">
							<SubmitButton
								isDisabled={!user()?.friendCode}
								icon={<DoorOpen />}
								state={fetcher.state()}
							>
								{t("common:actions.join")}
							</SubmitButton>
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
				</form>
			</div>
		</Show>
	);
}
