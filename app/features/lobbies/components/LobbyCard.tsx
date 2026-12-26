import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { ExpandableText } from "~/components/ExpandableText";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { ModeImage } from "~/components/Image";
import { Lock, LogOut } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { useUser } from "~/features/auth/core/user";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { lobbyPage } from "~/utils/urls";
import * as mutations from "../api/lobby-mutations";
import type { LobbiesData } from "../api/lobby-queries";
import styles from "./LobbyCard.module.css";

type LobbyListItem = LobbiesData["running"][number];

export function LobbyCard(props: { lobby: LobbyListItem }) {
	const { t } = useTranslation(["lobbies"]);

	return (
		<div class={styles.card} data-testid="lobby-card">
			<div class={styles.header}>
				<Avatar
					size="xs"
					user={{ id: props.lobby.hostId, avatar: props.lobby.hostAvatar }}
					alt={props.lobby.hostUsername}
				/>
				<h3 class={styles.name}>{props.lobby.name}</h3>
				<div class={styles.headerRight}>
					{props.lobby.isPrivate ? (
						<Lock size={16} aria-label="Limited visibility" />
					) : null}
					<span class={styles.label} data-label={props.lobby.label}>
						{t(`lobbies:label.${props.lobby.label}`)}
					</span>
				</div>
			</div>
			<div class={styles.infoRow}>
				<LobbyInfoItem label={t("lobbies:card.start")}>
					<LocaleTime
						inline
						date={props.lobby.startsAt}
						options={{
							weekday: "short",
							month: "short",
							day: "numeric",
							hour: "numeric",
							minute: "numeric",
						}}
					/>
				</LobbyInfoItem>
				<LobbyInfoItem label={t("lobbies:details.modes")}>
					<For each={props.lobby.modes}>
						{(mode) => <ModeImage mode={mode} size={18} />}
					</For>
				</LobbyInfoItem>
				{props.lobby.mapPool ? (
					<LobbyInfoItem label={t("lobbies:details.mapPool")}>
						{props.lobby.mapsTournamentName ??
							t("lobbies:details.mapPoolCount", {
								count: props.lobby.mapPool.length,
							})}
					</LobbyInfoItem>
				) : null}
				{props.lobby.endedAt === null ? (
					<LobbyInfoItem label={t("lobbies:card.players")}>
						{props.lobby.playerCount}/{props.lobby.roomSize}
					</LobbyInfoItem>
				) : null}
				<LobbyInfoItem label={t("lobbies:card.host")}>
					<span class="truncate">{props.lobby.hostUsername}</span>
				</LobbyInfoItem>
				{props.lobby.weaponRandomizer !== "OFF" ? (
					<LobbyInfoItem label={t("lobbies:details.weaponRandomizer")}>
						<span data-testid="lobby-weapon-randomizer">
							{t(`lobbies:weaponRandomizer.${props.lobby.weaponRandomizer}`)}
						</span>
					</LobbyInfoItem>
				) : null}
				{props.lobby.isApplicationRequired ? (
					<LobbyInfoItem label={t("lobbies:details.joining")}>
						<span data-testid="lobby-application-required">
							{t("lobbies:details.joining.application")}
						</span>
					</LobbyInfoItem>
				) : null}
				{props.lobby.viewerStatus && props.lobby.endedAt === null ? (
					<LobbyInfoItem label={t("lobbies:card.status")}>
						<span class={styles.viewerStatus}>
							{t(`lobbies:viewerStatus.${props.lobby.viewerStatus}`)}
						</span>
					</LobbyInfoItem>
				) : props.lobby.hasViewerApplied && props.lobby.endedAt === null ? (
					<LobbyInfoItem label={t("lobbies:card.status")}>
						<span class={styles.viewerStatus}>
							{t("lobbies:viewerStatus.APPLIED")}
						</span>
					</LobbyInfoItem>
				) : null}
			</div>
			{props.lobby.description ? (
				<ExpandableText
					text={props.lobby.description}
					class={styles.description}
				/>
			) : null}
			<div class={styles.footer}>
				<LobbyCardActions lobby={props.lobby} />
			</div>
		</div>
	);
}

function LobbyInfoItem(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.infoItem}>
			<div class={styles.infoLabel}>{props.label}</div>
			<div class={styles.infoValue}>{props.children}</div>
		</div>
	);
}

function LobbyCardActions(props: { lobby: LobbyListItem }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const user = useUser();
	const signUp = useMutation(mutations.signUp);
	const leave = useMutation(mutations.leave);
	// the list shows only lobbies the viewer sees without their link
	const lobbyRef = () => ({ lobbyId: props.lobby.id, shareKey: null });

	const isOpen = () => props.lobby.endedAt === null;
	const canJoin = () =>
		isOpen() &&
		Boolean(user()?.friendCode) &&
		!props.lobby.viewerStatus &&
		!props.lobby.hasViewerApplied &&
		!props.lobby.isViewerBarred;
	// in the room leaving might forfeit a set, done from the lobby page instead
	const canLeave = () =>
		isOpen() &&
		props.lobby.viewerStatus !== null &&
		props.lobby.viewerStatus !== "IN_ROOM" &&
		props.lobby.viewerStatus !== "SPECTATING";

	return (
		<>
			<LinkButton
				to={lobbyPage(props.lobby.id)}
				size="small"
				variant={canJoin() ? "outlined" : undefined}
				testId="lobby-view-button"
			>
				{t("common:actions.view")}
			</LinkButton>
			{canJoin() ? (
				<SendouButton
					size="small"
					isPending={signUp.pending()}
					onClick={() => signUp(lobbyRef())}
					testId="lobby-join-button"
				>
					{props.lobby.isApplicationRequired
						? t("common:actions.apply")
						: t("common:actions.join")}
				</SendouButton>
			) : null}
			{canLeave() ? (
				<FormWithConfirm
					dialogHeading={t("lobbies:leave.heading")}
					submitButtonText={t("lobbies:actions.leave")}
					submitButtonVariant="destructive"
					onConfirm={() => void leave(lobbyRef())}
				>
					<SendouButton
						size="small"
						variant="outlined-destructive"
						icon={<LogOut />}
						isPending={leave.pending()}
						testId="lobby-leave-button"
					>
						{t("lobbies:actions.leave")}
					</SendouButton>
				</FormWithConfirm>
			) : null}
		</>
	);
}
