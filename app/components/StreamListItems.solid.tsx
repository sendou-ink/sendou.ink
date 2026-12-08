// twin-of: StreamListItems.tsx@14e95e17558d
import type { JSX } from "@solidjs/web";
import { createSignal, For } from "solid-js";
import { Bookmark, BookmarkCheck } from "~/components/icons/lucide";
import type { SidebarStream } from "~/features/core/streams/streams.server";
import { useFetcher } from "~/glue/fetcher";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useRelativeDayFormat } from "~/hooks/intl/useRelativeDayFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { navIconUrl, tournamentInfoPage } from "~/utils/urls";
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
	const fetcher = useFetcher();
	const [submittedAction, setSubmittedAction] = createSignal<string | null>(
		null,
	);

	const optimisticSaved = () =>
		submittedAction() === "SAVE_TOURNAMENT"
			? true
			: submittedAction() === "UNSAVE_TOURNAMENT"
				? false
				: props.isSaved;

	const onSubmit = (
		event: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		event.preventDefault();
		const form = event.currentTarget;
		setSubmittedAction(String(new FormData(form).get("_action")));
		void fetcher
			.submit(form, {
				method: "post",
				action: tournamentInfoPage(props.tournamentId),
			})
			.finally(() => setSubmittedAction(null));
	};

	return (
		<form
			method="post"
			action={tournamentInfoPage(props.tournamentId)}
			onSubmit={onSubmit}
			// natively, so the click doesn't reach the router's link handling of the surrounding link
			ref={(form) =>
				form.addEventListener("click", (event) => event.stopPropagation())
			}
		>
			<input
				type="hidden"
				// biome-ignore lint/plugin: bare icon button that also posts revalidateRoot for the root loader
				name="_action"
				value={optimisticSaved() ? "UNSAVE_TOURNAMENT" : "SAVE_TOURNAMENT"}
			/>
			<input type="hidden" name="revalidateRoot" value="true" />
			<button type="submit" class={styles.saveIconButton} title="Save">
				{optimisticSaved() ? (
					<BookmarkCheck size={14} />
				) : (
					<Bookmark size={14} />
				)}
			</button>
		</form>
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
