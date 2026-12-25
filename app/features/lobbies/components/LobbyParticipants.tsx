import { Show } from "solid-js";
import { WeaponPool } from "~/components/match-page/WeaponPool";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { LobbyData } from "../api/lobby-queries";
import * as LobbyState from "../core/LobbyState";
import type { LobbyParticipantStatus } from "../lobbies-constants";
import { useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyParticipants.module.css";
import { LobbyPlayerTable } from "./LobbyPlayerTable";

type Participant = LobbyData["lobby"]["participants"][number];

/** Everyone in the lobby before the room forms: who checked in, who signed up and the waitlist. */
export function LobbyParticipants() {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	const withStatus = (status: LobbyParticipantStatus) =>
		data().lobby.participants.filter(
			(participant) => participant.status === status,
		);

	return (
		<div class={styles.root}>
			<div class={styles.summary}>
				{t("lobbies:participants.count", {
					count: LobbyState.signedUpCount(data().lobby.participants),
					cap: data().lobby.roomSize,
				})}
			</div>
			<LobbyParticipantTable
				title={t("lobbies:participants.checkedIn")}
				participants={withStatus("CHECKED_IN")}
			/>
			<LobbyParticipantTable
				title={t("lobbies:participants.signedUp")}
				participants={withStatus("REGISTERED")}
			/>
			<LobbyParticipantTable
				title={t("lobbies:participants.waitlist")}
				participants={withStatus("WAITLISTED")}
				isNumbered
			/>
		</div>
	);
}

/** Participants of the lobby a row each, with their weapon pool. */
export function LobbyParticipantTable(props: {
	title: string;
	participants: Participant[];
	isNumbered?: boolean;
}) {
	const { t } = useTranslation(["lobbies"]);

	return (
		<LobbyPlayerTable
			title={props.title}
			rows={props.participants.map((participant) => ({ user: participant }))}
			isNumbered={props.isNumbered}
			rowTestId="lobby-participant"
			columns={[
				{
					header: t("lobbies:leaderboard.weapons"),
					cell: (row) => (
						<Show when={row().user.weaponPool.length > 0}>
							<WeaponPool weapons={row().user.weaponPool} size={24} />
						</Show>
					),
				},
			]}
		/>
	);
}
