import { createSignal, For, Show } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { WeaponImage } from "~/components/Image";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useLobbyView } from "../lobbies-hooks";
import { LobbyHeadToHeadGrid } from "./LobbyHeadToHeadGrid";
import styles from "./LobbyLeaderboardTab.module.css";
import { LobbyParticipantTable } from "./LobbyParticipants";
import { LobbyPlayerTable } from "./LobbyPlayerTable";

const WEAPONS_SHOWN = 4;

const VIEWS = ["TABLE", "HEAD_TO_HEAD"] as const;
type View = (typeof VIEWS)[number];

export function LobbyLeaderboardTab() {
	const { t } = useTranslation(["lobbies"]);
	const { data, weapons, waitlist } = useLobbyView();
	const [view, setView] = createSignal<View>("TABLE");

	const userOf = (userId: number) =>
		data().lobby.participants.find(
			(participant) => participant.id === userId,
		) ??
		data()
			.sets.flatMap((set) => set.participants)
			.find((participant) => participant.id === userId);

	const rows = () =>
		weapons().leaderboard.flatMap((row) => {
			const user = userOf(row.userId);
			return user ? [{ ...row, user }] : [];
		});

	const playedRows = () =>
		rows().filter((row) => row.setWins + row.setLosses > 0);

	return (
		<SendouTabPanel id={TAB_KEYS.LEADERBOARD}>
			<div class={styles.root}>
				<div class={styles.rankings}>
					{playedRows().length > 0 ? (
						<SendouChipRadioGroup aria-label="Rankings view">
							{VIEWS.map((value) => (
								<SendouChipRadio
									name="lobby-rankings-view"
									value={value}
									checked={view() === value}
									onChange={() => setView(value)}
								>
									{value === "TABLE"
										? t("lobbies:leaderboard.table")
										: t("lobbies:leaderboard.headToHead")}
								</SendouChipRadio>
							))}
						</SendouChipRadioGroup>
					) : null}
					<Show
						when={view() === "HEAD_TO_HEAD" && playedRows().length > 0}
						fallback={
							<LobbyPlayerTable
								rows={rows()}
								isNumbered
								placementOf={(row) => row.placement}
								rowTestId="lobby-leaderboard-row"
								columns={[
									{
										header: t("lobbies:leaderboard.sets"),
										isNumeric: true,
										cell: (row) => (
											<>
												{row().setWins}-{row().setLosses}
											</>
										),
									},
									{
										header: t("lobbies:leaderboard.maps"),
										isNumeric: true,
										cell: (row) => (
											<>
												{row().mapWins}-{row().mapLosses}
												{row().mapWinPercentage !== null ? (
													<span class="text-lighter">
														{" "}
														({row().mapWinPercentage}%)
													</span>
												) : null}
											</>
										),
									},
									{
										header: t("lobbies:leaderboard.weapons"),
										cell: (row) => (
											<span class={styles.weapons}>
												<For each={row().weaponSplIds.slice(0, WEAPONS_SHOWN)}>
													{(weaponSplId) => (
														<WeaponImage
															weaponSplId={weaponSplId}
															variant="badge"
															size={24}
														/>
													)}
												</For>
											</span>
										),
									},
								]}
							/>
						}
					>
						<LobbyHeadToHeadGrid
							players={playedRows().map((row) => row.user)}
						/>
					</Show>
				</div>
				<LobbyParticipantTable
					title={t("lobbies:participants.waitlist")}
					participants={waitlist()}
					isNumbered
				/>
				<LobbyLeftUserTable />
			</div>
		</SendouTabPanel>
	);
}

/** For the host, players who left the lobby and so still have its chat, to kick them out of it. */
function LobbyLeftUserTable() {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();
	const isHost = useHasPermission(() => data().lobby, "MANAGE");

	return (
		<Show when={isHost() && data().lobby.endedAt === null}>
			<LobbyPlayerTable
				title={t("lobbies:leaderboard.left")}
				rows={data().lobby.leftUsers.map((user) => ({ user }))}
				rowTestId="lobby-left-user"
				columns={[]}
			/>
		</Show>
	);
}
