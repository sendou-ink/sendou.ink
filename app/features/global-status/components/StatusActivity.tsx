import { useNavigate } from "@solidjs/router";
import { Show } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { Image } from "~/components/Image";
import { Clock, Gamepad2, Hourglass } from "~/components/icons/lucide";
import {
	ActivityBadge,
	ActivityButton,
} from "~/components/layout/ActivityButton";
import {
	ActivityPanel,
	ActivityPanelHeader,
} from "~/components/layout/ActivityPanel";
import type { BracketsPageState } from "~/features/tournament-bracket/routes/to.$id.brackets";
import { useStartsInText } from "~/features/tournament-stations/tournament-stations-hooks";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl, smallImageUrl } from "~/utils/urls";
import { useGlobalStatus } from "../GlobalStatusProvider";
import type { GlobalStatus, GlobalStatusState } from "../global-status-types";
import styles from "./StatusActivity.module.css";

const STATE_NAV_ICON: Record<GlobalStatusState, string> = {
	SQ_PREPARING: "sendouq",
	SQ_QUEUED: "sendouq",
	SQ_EXPIRED: "sendouq",
	SQ_READY_CHECK: "sendouq",
	SQ_MATCH: "sendouq",
	TO_CHECKIN: "medal",
	TO_MATCH: "medal",
	TO_WAITING_FOR_MATCH: "medal",
	TO_WAITING_FOR_CAST: "medal",
	TO_WAITING_FOR_STATION: "medal",
	TO_WAITING_FOR_BRACKET: "medal",
	LOBBY_WAITING: "lobbies",
	LOBBY_READY_CHECK: "lobbies",
	LOBBY_IN_ROOM: "lobbies",
	LOBBY_MATCH: "lobbies",
};

const ALERT_BADGE_STATES: GlobalStatusState[] = [
	"SQ_EXPIRED",
	"SQ_READY_CHECK",
	"TO_CHECKIN",
	"LOBBY_READY_CHECK",
];

/** States where the ball is in someone else's court, shown with an hourglass over the icon. */
const WAITING_STATES: GlobalStatusState[] = [
	"SQ_PREPARING",
	"TO_WAITING_FOR_MATCH",
	"TO_WAITING_FOR_CAST",
	"TO_WAITING_FOR_STATION",
	"TO_WAITING_FOR_BRACKET",
	"LOBBY_WAITING",
];

/** The user's ongoing SendouQ or tournament activity in the header. */
export function StatusActivity() {
	const { t } = useTranslation(["common"]);
	const { status } = useGlobalStatus();

	return (
		<Show when={status()}>
			{(current) => (
				<ActivityButton
					label={t(`common:globalStatus.${current().state}`)}
					icon={<StatusIcon status={current()} size={20} />}
					corner={<StatusBadge status={current()} />}
				>
					<StatusPanel status={current()} />
				</ActivityButton>
			)}
		</Show>
	);
}

function StatusPanel(props: { status: GlobalStatus }) {
	const { t } = useTranslation(["common"]);
	const navigate = useNavigate();

	// the link carries the match to scroll to as navigation state, which `LinkButton` has no prop for
	const navigateWithScrollTarget = (event: MouseEvent) => {
		const scrollToMatchId = props.status.scrollToMatchId;
		if (
			!scrollToMatchId ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		event.preventDefault();
		navigate(props.status.url, {
			state: { scrollToMatchId } satisfies BracketsPageState,
			scroll: false,
		});
	};

	return (
		<ActivityPanel>
			<ActivityPanelHeader
				icon={<StatusIcon status={props.status} size={24} />}
				title={t(`common:globalStatus.${props.status.state}`)}
				subtitle={<StatusSubtitle status={props.status} />}
				end={
					<span class={styles.headerBadge}>
						<StatusBadge status={props.status} />
					</span>
				}
			/>
			<StatusMatchStation status={props.status} />
			<LinkButton
				to={props.status.url}
				onClick={navigateWithScrollTarget}
				preventScrollReset={typeof props.status.scrollToMatchId === "number"}
				prefetch="intent"
				size="small"
				class="mt-2"
			>
				{props.status.state === "TO_CHECKIN"
					? t("common:globalStatus.goCheckIn")
					: t("common:globalStatus.goToPage")}
			</LinkButton>
		</ActivityPanel>
	);
}

/** Where (LAN station) and when (estimated start) the tournament match is played. */
function StatusMatchStation(props: { status: GlobalStatus }) {
	const { t } = useTranslation(["common"]);
	const startsIn = useStartsInText(() => props.status.eta);

	return (
		<Show when={props.status.station || startsIn()}>
			<div class={styles.matchStation} data-testid="status-match-station">
				<Show when={props.status.station}>
					{(station) => (
						<div class={styles.matchStationRow}>
							<Gamepad2 aria-hidden="true" />
							<span>
								<span class="font-bold">{station().name}</span>
								{station().locationNote ? (
									<span class="text-lighter"> · {station().locationNote}</span>
								) : null}
							</span>
						</div>
					)}
				</Show>
				{startsIn() ? (
					<div class={styles.matchStationRow}>
						<Clock aria-hidden="true" />
						{t("common:globalStatus.startsIn", { time: startsIn() })}
					</div>
				) : null}
			</div>
		</Show>
	);
}

function StatusSubtitle(props: { status: GlobalStatus }) {
	const { t } = useTranslation(["common"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const text = () => {
		const status = props.status;
		const group = status.groupSize
			? t("common:globalStatus.subtitle.group", status.groupSize)
			: null;

		const parts: Array<string | null | undefined> = (() => {
			switch (status.state) {
				case "SQ_PREPARING":
					return [group, t("common:globalStatus.subtitle.inviteTeammates")];
				case "SQ_QUEUED":
					return [
						group,
						status.count
							? t("common:globalStatus.subtitle.likes", {
									count: status.count,
								})
							: null,
					];
				case "SQ_EXPIRED":
					return [
						t("common:globalStatus.subtitle.hidden"),
						t("common:globalStatus.subtitle.refresh"),
					];
				case "SQ_READY_CHECK":
					return [t("common:globalStatus.subtitle.confirmReady")];
				case "SQ_MATCH":
					return [
						status.sqMatchId
							? t("common:chat.room.match", { id: status.sqMatchId })
							: null,
						status.gameNumber
							? t("common:globalStatus.subtitle.game", {
									number: status.gameNumber,
								})
							: null,
					];
				case "TO_CHECKIN":
					return [
						status.tournamentName,
						status.checkInClosesAt
							? t("common:globalStatus.subtitle.checkInCloses", {
									distance: formatDistanceToNow(
										new Date(status.checkInClosesAt),
										{ addSuffix: true },
									),
								})
							: null,
					];
				case "TO_WAITING_FOR_CAST":
					return [
						status.tournamentName,
						t("common:globalStatus.subtitle.heldForStream"),
					];
				case "TO_WAITING_FOR_BRACKET":
					return [
						status.tournamentName,
						status.bracketName,
						// past its start time it waits on the organizer starting it by hand
						status.bracketStartsAt && status.bracketStartsAt > Date.now()
							? t("common:globalStatus.subtitle.bracketStarts", {
									distance: formatDistanceToNow(
										new Date(status.bracketStartsAt),
										{ addSuffix: true },
									),
								})
							: null,
					];
				case "TO_MATCH":
				case "TO_WAITING_FOR_MATCH":
				case "TO_WAITING_FOR_STATION":
					return [status.tournamentName, status.roundName];
				case "LOBBY_WAITING":
				case "LOBBY_READY_CHECK":
				case "LOBBY_IN_ROOM":
				case "LOBBY_MATCH":
					return [];
			}
		})();

		return parts.filter(Boolean).join(" · ") || null;
	};

	return <>{text()}</>;
}

function StatusIcon(props: { status: GlobalStatus; size: number }) {
	const icon = () =>
		props.status.logoUrl ? (
			<img
				src={smallImageUrl(props.status.logoUrl)}
				width={props.size}
				height={props.size}
				alt=""
				class={styles.logo}
			/>
		) : (
			<Image
				path={navIconUrl(STATE_NAV_ICON[props.status.state])}
				size={props.size}
				alt=""
				containerClassName={styles.iconContainer}
			/>
		);

	return (
		<Show when={WAITING_STATES.includes(props.status.state)} fallback={icon()}>
			<span class={styles.waiting}>
				{icon()}
				<span class={styles.waitingMark}>
					<Hourglass />
				</span>
			</span>
		</Show>
	);
}

function StatusBadge(props: { status: GlobalStatus }) {
	return (
		<Show
			when={!ALERT_BADGE_STATES.includes(props.status.state)}
			fallback={<ActivityBadge kind="alert" />}
		>
			<Show when={props.status.count}>
				<ActivityBadge
					kind={props.status.countNeedsAction ? "countAction" : "count"}
				>
					{props.status.count}
				</ActivityBadge>
			</Show>
		</Show>
	);
}
