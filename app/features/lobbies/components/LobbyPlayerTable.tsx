import type { JSX } from "@solidjs/web";
import { type Accessor, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Crown, LogOut, Pause } from "~/components/icons/lucide";
import { Table } from "~/components/Table";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { CommonUser } from "~/utils/kysely.server";
import { useLobbyView } from "../lobbies-hooks";
import { LobbyPlayer } from "./LobbyPlayer";
import { LobbyPlayerMenu } from "./LobbyPlayerMenu";
import styles from "./LobbyPlayerTable.module.css";

export interface LobbyPlayerTableColumn<T> {
	header: string;
	isNumeric?: boolean;
	/** Called once per row: reading `row` in the JSX keeps the cell's elements when the row updates. */
	cell: (row: Accessor<T>) => JSX.Element;
}

/** The lobby's players a row each: their place, the host's actions for them, the player and the given columns. */
export function LobbyPlayerTable<
	T extends { user: Pick<CommonUser, "id" | "avatar" | "username"> },
>(props: {
	title?: string;
	rows: T[];
	columns: LobbyPlayerTableColumn<T>[];
	isNumbered?: boolean;
	/** Number shown for the row when numbered, its position by default */
	placementOf?: (row: T) => number;
	rowTestId: string;
}) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();
	const isHost = useHasPermission(() => data().lobby, "MANAGE");

	return (
		<Show when={props.rows.length > 0}>
			<section class={styles.root}>
				{props.title ? <h3 class={styles.title}>{props.title}</h3> : null}
				<Table>
					<thead>
						<tr>
							{props.isNumbered ? <th>#</th> : null}
							{isHost() ? <th /> : null}
							<th>{t("lobbies:leaderboard.player")}</th>
							<For each={props.columns} keyed={(column) => column.header}>
								{(column) => (
									<th class={column().isNumeric ? styles.number : undefined}>
										{column().header}
									</th>
								)}
							</For>
						</tr>
					</thead>
					<tbody>
						<For each={props.rows} keyed={(row) => row.user.id}>
							{(row, i) => (
								<tr data-testid={props.rowTestId}>
									{props.isNumbered ? (
										<td class={styles.number}>
											{props.placementOf?.(row()) ?? i() + 1}
										</td>
									) : null}
									{isHost() ? (
										<td class={styles.menu}>
											<LobbyPlayerMenu userId={row().user.id} />
										</td>
									) : null}
									<td class={styles.playerCell}>
										<span class={styles.player}>
											<LobbyPlayer user={row().user} />
											<HostIndicator userId={row().user.id} />
											<SittingOutIndicator userId={row().user.id} />
											<LeftIndicator userId={row().user.id} />
										</span>
									</td>
									<For each={props.columns} keyed={(column) => column.header}>
										{(column) => (
											<td
												class={[
													styles.column,
													{ [styles.number]: column().isNumeric },
												]}
											>
												{column().cell(row)}
											</td>
										)}
									</For>
								</tr>
							)}
						</For>
					</tbody>
				</Table>
			</section>
		</Show>
	);
}

function HostIndicator(props: { userId: number }) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	return (
		<Show when={props.userId === data().lobby.hostUserId}>
			<SendouPopover
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						icon={<Crown class="text-theme" />}
						aria-label="Host"
					/>
				}
			>
				<span class="text-xs">{t("lobbies:leaderboard.host")}</span>
			</SendouPopover>
		</Show>
	);
}

function LeftIndicator(props: { userId: number }) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	const hasLeft = () =>
		data().lobby.participants.every(
			(participant) => participant.id !== props.userId,
		);

	return (
		<Show when={hasLeft() && data().lobby.endedAt === null}>
			<SendouPopover
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						icon={<LogOut />}
						aria-label="Left the lobby"
					/>
				}
			>
				<span class="text-xs" data-testid="lobby-left-popover">
					{t("lobbies:leaderboard.left")}
				</span>
			</SendouPopover>
		</Show>
	);
}

function SittingOutIndicator(props: { userId: number }) {
	const { t } = useTranslation(["lobbies"]);
	const { data } = useLobbyView();

	const isSittingOut = () =>
		data().lobby.participants.some(
			(participant) =>
				participant.id === props.userId && participant.isSittingOut,
		);

	return (
		<Show when={isSittingOut()}>
			<SendouPopover
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						icon={<Pause />}
						aria-label="Sitting out"
						testId={`lobby-sitting-out-${props.userId}`}
					/>
				}
			>
				<span class="text-xs">{t("lobbies:sittingOut")}</span>
			</SendouPopover>
		</Show>
	);
}
