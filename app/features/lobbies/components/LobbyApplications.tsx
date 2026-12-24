import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, X } from "~/components/icons/lucide";
import { WeaponPool } from "~/components/match-page/WeaponPool";
import { Table } from "~/components/Table";
import { useKeyedMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/lobby-mutations";
import { useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyApplications.module.css";
import { LobbyPlayer } from "./LobbyPlayer";

/** The host's pending applications to the lobby, each accepted (signing the applicant up) or declined. */
export function LobbyApplications() {
	const { t } = useTranslation(["lobbies", "common"]);
	const { data, lobbyRef } = useLobbyView();
	const approveApplication = useKeyedMutation(mutations.approveApplication);
	const denyApplication = useKeyedMutation(mutations.denyApplication);

	return (
		<Show when={data().lobby.applications.length > 0}>
			<section class={styles.root} data-testid="lobby-applications">
				<h3 class={styles.title}>{t("lobbies:applications.title")}</h3>
				<Table>
					<thead>
						<tr>
							<th>{t("lobbies:leaderboard.player")}</th>
							<th>{t("lobbies:leaderboard.weapons")}</th>
							<th />
						</tr>
					</thead>
					<tbody>
						<For
							each={data().lobby.applications}
							keyed={(application) => application.id}
						>
							{(application) => (
								<tr data-testid="lobby-application">
									<td class={styles.playerCell}>
										<LobbyPlayer user={application()} />
									</td>
									<td class={styles.weapons}>
										{application().weaponPool.length > 0 ? (
											<WeaponPool
												weapons={application().weaponPool}
												size={24}
											/>
										) : null}
									</td>
									<td>
										<div class={styles.buttons}>
											<SendouButton
												size="small"
												icon={<Check />}
												onClick={() =>
													approveApplication(application().id, {
														...lobbyRef(),
														userId: application().id,
													})
												}
												isPending={approveApplication.isPendingFor(
													application().id,
												)}
												testId={`lobby-accept-application-${application().id}`}
											>
												{t("common:actions.accept")}
											</SendouButton>
											<SendouButton
												size="small"
												variant="outlined-destructive"
												icon={<X />}
												onClick={() =>
													denyApplication(application().id, {
														...lobbyRef(),
														userId: application().id,
													})
												}
												isPending={denyApplication.isPendingFor(
													application().id,
												)}
												testId={`lobby-decline-application-${application().id}`}
											>
												{t("common:actions.decline")}
											</SendouButton>
										</div>
									</td>
								</tr>
							)}
						</For>
					</tbody>
				</Table>
			</section>
		</Show>
	);
}
