import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { Bookmark, BookmarkCheck } from "~/components/icons/lucide";
import type { SidebarStream } from "~/features/core/streams/streams.server";
import * as tournamentMutations from "~/features/tournament/api/tournament-mutations";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useRelativeDayFormat } from "~/hooks/intl/useRelativeDayFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { navIconUrl } from "~/utils/urls";
import { Image } from "./Image";
import { ListLink } from "./ListItem";
import styles from "./StreamListItems.module.css";
import { TierPill } from "./TierPill";

export function StreamListItems(props: {
	streams: SidebarStream[];
	isLoggedIn?: boolean;
	savedTournamentIds?: number[];
}) {
	const { t } = useTranslation(["front"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const { formatRelativeDate, isLoaded: isRelativeDateLoaded } =
		useRelativeDayFormat();
	const isHydrated = useHydrated();

	return (
		<For each={props.streams} keyed={(stream) => stream.id}>
			{(stream, i) => {
				const startsAtDate = () => databaseTimestampToDate(stream().startsAt);
				const isUpcoming = () => startsAtDate().getTime() > Date.now();
				const showUpcomingDivider = () => {
					const prevStream = props.streams.at(i() - 1);
					const prevIsLive =
						prevStream &&
						databaseTimestampToDate(prevStream.startsAt).getTime() <=
							Date.now();

					return isUpcoming() && prevIsLive;
				};
				const tournamentId = () =>
					stream().id.startsWith("upcoming-")
						? Number(stream().id.replace("upcoming-", ""))
						: null;

				return (
					<>
						{showUpcomingDivider() ? (
							<div class={styles.upcomingDivider}>
								{t("front:sideNav.streams.upcoming")}
							</div>
						) : null}
						<ListLink
							to={stream().url}
							imageUrl={stream().imageUrl}
							overlayIconUrl={stream().overlayIconUrl}
							subtitle={
								stream().peakXp ? (
									<span class={styles.xpSubtitle}>
										<Image
											path={navIconUrl("xsearch")}
											alt=""
											class={styles.xpIcon}
										/>
										{stream().peakXp}
									</span>
								) : stream().subtitle ? (
									stream().subtitle
								) : isUpcoming() && isRelativeDateLoaded() ? (
									formatRelativeDate(stream().startsAt)
								) : isUpcoming() || !isHydrated() ? (
									<span class="invisible">Placeholder</span>
								) : (
									formatDistanceToNow(startsAtDate(), {
										addSuffix: true,
									})
								)
							}
							badge={
								!isUpcoming() ? (
									"LIVE"
								) : (
									<div class={styles.badgeRow}>
										{props.isLoggedIn && tournamentId() !== null ? (
											<SaveTournamentStreamButton
												tournamentId={tournamentId()!}
												isSaved={
													props.savedTournamentIds?.includes(tournamentId()!) ??
													false
												}
											/>
										) : null}
										{streamTierBadge(stream())}
									</div>
								)
							}
							badgeVariant={!isUpcoming() ? "warning" : undefined}
						>
							{stream().name}
						</ListLink>
					</>
				);
			}}
		</For>
	);
}

function SaveTournamentStreamButton(props: {
	tournamentId: number;
	isSaved: boolean;
}) {
	const save = useMutation(tournamentMutations.saveTournament);
	const unsave = useMutation(tournamentMutations.unsaveTournament);

	const displayedSaved = () =>
		save.pending() ? true : unsave.pending() ? false : props.isSaved;

	const toggle = () => {
		if (save.pending() || unsave.pending()) return;

		void (displayedSaved() ? unsave : save)(props.tournamentId);
	};

	return (
		<button
			type="button"
			class={styles.saveIconButton}
			title="Save"
			// natively, so the click doesn't reach the router's link handling of the surrounding link
			ref={(button) =>
				button.addEventListener("click", (event) => {
					event.preventDefault();
					event.stopPropagation();
					toggle();
				})
			}
		>
			{displayedSaved() ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
		</button>
	);
}

function streamTierBadge(stream: SidebarStream): JSX.Element {
	const tier = stream.tier ?? stream.tentativeTier;
	if (!tier) return undefined;

	return (
		<div class={styles.tierBadge}>
			<TierPill
				tier={tier}
				isTentative={!stream.tier && !!stream.tentativeTier}
			/>
		</div>
	);
}
