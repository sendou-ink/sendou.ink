// twin-of: LobbyApplications.tsx@9a8fc1d415a4
import { For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Check, X } from "~/components/icons/lucide";
import { WeaponPool } from "~/components/match-page/WeaponPool";
import { Table } from "~/components/Table";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLobbyView } from "../lobbies-hooks";
import { lobbyActionSchema } from "../lobbies-schemas";
import styles from "./LobbyApplications.module.css";
import { LobbyPlayer } from "./LobbyPlayer";

/** The host's pending applications to the lobby, each accepted (signing the applicant up) or declined. */
export function LobbyApplications() {
	const { t } = useTranslation(["lobbies", "common"]);
	const { data } = useLobbyView();

	return (
		<Show when={data.lobby.applications.length > 0}>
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
							each={data.lobby.applications}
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
											<ActionButton
												schema={lobbyActionSchema}
												action="APPROVE_APPLICATION"
												fields={{ userId: application().id }}
												size="small"
												icon={<Check />}
												testId={`lobby-accept-application-${application().id}`}
											>
												{t("common:actions.accept")}
											</ActionButton>
											<ActionButton
												schema={lobbyActionSchema}
												action="DENY_APPLICATION"
												fields={{ userId: application().id }}
												size="small"
												variant="outlined-destructive"
												icon={<X />}
												testId={`lobby-decline-application-${application().id}`}
											>
												{t("common:actions.decline")}
											</ActionButton>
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
