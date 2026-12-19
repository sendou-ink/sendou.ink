import clsx from "clsx";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { ListLink } from "~/components/ListItem";
import { LocaleTime } from "~/components/LocaleTime";
import { scrimsSearchParams } from "~/features/scrims/scrims-search-params";
import { useHydrated } from "~/hooks/useHydrated";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import type { SerializeFrom } from "~/utils/remix";
import {
	LOBBIES_ICON_URL,
	lobbyPage,
	SCRIMS_ICON_URL,
	scrimsPage,
	tournamentSubsPage,
} from "~/utils/urls";
import type { loader } from "../loaders/q.looking.server";
import { dismissedOtherActivitiesPersisted } from "../q-persisted";
import styles from "./OtherActivities.module.css";

type OtherActivitiesData = SerializeFrom<typeof loader>["otherActivities"];

/** Compact links to lobbies, scrims and tournament LFGs the player could join instead of (or while) queueing. */
export function OtherActivities({
	activities,
	now,
	onDismiss,
}: {
	activities: OtherActivitiesData;
	/** Database timestamp the activities were loaded at, deciding which have started. */
	now: number;
	onDismiss: () => void;
}) {
	const { t } = useTranslation(["q", "common"]);

	const startTime = (startsAt: number) =>
		startsAt <= now ? (
			<span className={clsx(styles.time, styles.now)}>
				{t("q:looking.otherActivities.now")}
			</span>
		) : (
			<LocaleTime
				inline
				className={styles.time}
				date={startsAt}
				options={{ hour: "numeric", minute: "2-digit" }}
			/>
		);

	return (
		<nav
			className={styles.container}
			aria-label={t("q:looking.otherActivities.label")}
			data-testid="other-activities"
		>
			{activities.lobbies.map((lobby) => (
				<ListLink
					key={`lobby-${lobby.id}`}
					to={lobbyPage(lobby.id)}
					imageUrl={LOBBIES_ICON_URL}
					subtitle={t("q:looking.otherActivities.lobby", {
						playerCount: lobby.playerCount,
						roomSize: lobby.roomSize,
					})}
					badge={startTime(lobby.startsAt)}
				>
					{lobby.name}
				</ListLink>
			))}
			{activities.scrims.map((scrim) => (
				<ListLink
					key={`scrim-${scrim.id}`}
					to={scrimsSearchParams.href(scrimsPage(), {
						pendingRequestPostId: scrim.id,
					})}
					imageUrl={
						scrim.team ? (scrim.team.avatarUrl ?? SCRIMS_ICON_URL) : undefined
					}
					user={scrim.team ? undefined : scrim.owner}
					subtitle={t("q:looking.otherActivities.scrim")}
					badge={startTime(scrim.startsAt)}
				>
					{scrim.team?.name ??
						t("q:looking.otherActivities.pickup", {
							username: scrim.owner.username,
						})}
				</ListLink>
			))}
			{activities.tournaments.map((tournament) => (
				<ListLink
					key={`tournament-${tournament.id}`}
					to={tournamentSubsPage(tournament.id)}
					imageUrl={tournament.logoUrl}
					subtitle={t("q:looking.otherActivities.tournament", {
						count: tournament.lookingPlayerCount,
					})}
					badge={startTime(tournament.startsAt)}
				>
					{tournament.name}
				</ListLink>
			))}
			<SendouButton
				variant="minimal"
				size="miniscule"
				shape="circle"
				icon={<X />}
				className={styles.closeButton}
				aria-label={t("common:actions.close")}
				onClick={onDismiss}
				testId="other-activities-close"
			/>
		</nav>
	);
}

/**
 * Whether the other activities box shows: closing it hides it in this browser until an activity not listed at the
 * time of closing comes up. Hidden until hydrated, as the closed state lives in local storage.
 */
export function useOtherActivitiesVisibility(activities: OtherActivitiesData) {
	const isHydrated = useHydrated();
	const [dismissedKeys, setDismissedKeys] = usePersistedState(
		dismissedOtherActivitiesPersisted,
	);

	const keys = activityKeys(activities);

	return {
		isShown: isHydrated && keys.some((key) => !dismissedKeys.includes(key)),
		dismiss: () => setDismissedKeys(keys),
	};
}

function activityKeys(activities: OtherActivitiesData) {
	return [
		...activities.lobbies.map((lobby) => `lobby-${lobby.id}`),
		...activities.scrims.map((scrim) => `scrim-${scrim.id}`),
		...activities.tournaments.map(
			(tournament) => `tournament-${tournament.id}`,
		),
	];
}
