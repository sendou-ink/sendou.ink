// twin-of: BadgeDisplay.tsx@0665a71d7acc
import { createMemo, createSignal, For, Show } from "solid-js";
import { Badge } from "~/components/Badge";
import { DotPagination } from "~/components/DotPagination";
import { SendouButton } from "~/components/elements/Button";
import { Trash } from "~/components/icons/lucide";
import type { Tables } from "~/db/tables";
import { BADGE } from "~/features/badges/badges-constants";
import { usePagination } from "~/hooks/usePagination";
import type { Unpacked } from "~/utils/types";
import styles from "./BadgeDisplay.module.css";
import { BadgeExplanation } from "./BadgeExplanation";

export interface BadgeDisplayProps {
	badges: Array<Omit<Tables["Badge"], "authorId"> & { count?: number }>;
	onChange?: (badgeIds: number[]) => void;
	showText?: boolean;
	/** Fit inside tight containers (e.g. a popover) instead of the fixed 20rem box */
	compact?: boolean;
}

export function BadgeDisplay(props: BadgeDisplayProps) {
	// props can change without a remount e.g. navigating between organization pages
	const shownBadges = createMemo(() => props.badges, {
		equals: (a, b) => badgeIdsKey(a) === badgeIdsKey(b),
	});
	const [badges, setBadges] = createSignal(() => shownBadges());

	const bigBadge = () => badges()[0];
	const smallBadges = createMemo(() => badges().slice(1));

	const isPaginated = () => !props.onChange;

	const pagination = usePagination({
		items: smallBadges,
		pageSize: () =>
			isPaginated() ? BADGE.SMALL_BADGES_PER_DISPLAY_PAGE : 1000,
		scrollToTop: false,
	});

	const setBadgeFirst = (badge: Unpacked<BadgeDisplayProps["badges"]>) => {
		const current = badges();
		const newBadges = current.map((b, i) => {
			if (i === 0) return badge;
			if (b.id === badge.id) return current[0];

			return b;
		});

		setBadges(newBadges);
		props.onChange?.(newBadges.map((b) => b.id));
	};

	return (
		<Show when={bigBadge()}>
			{(shownBigBadge) => (
				<div data-testid="badge-display">
					{isPaginated() && (props.showText ?? true) ? (
						<div class={styles.badgeExplanation}>
							<BadgeExplanation badge={shownBigBadge()} />
						</div>
					) : null}
					<div
						class={[
							styles.badges,
							{
								[styles.badgesCompact]: props.compact,
								"justify-center": smallBadges().length === 0,
							},
						]}
					>
						<Badge badge={shownBigBadge()} size={125} isAnimated />
						{smallBadges().length > 0 ? (
							<div class={styles.smallBadges}>
								<For each={pagination.itemsToDisplay()}>
									{(badge) => (
										<div class={styles.smallBadgeContainer}>
											<Badge
												badge={badge}
												onClick={() => setBadgeFirst(badge)}
												size={48}
												isAnimated
											/>
											{badge.count && badge.count > 1 ? (
												<div class={styles.smallBadgeCount}>×{badge.count}</div>
											) : null}
										</div>
									)}
								</For>
							</div>
						) : null}
					</div>
					{!isPaginated() ? (
						<div class={styles.badgeExplanation}>
							<BadgeExplanation badge={shownBigBadge()} />
							<SendouButton
								icon={<Trash />}
								variant="minimal-destructive"
								onClick={() =>
									props.onChange?.(
										badges()
											.filter((b) => b.id !== shownBigBadge().id)
											.map((b) => b.id),
									)
								}
							/>
						</div>
					) : null}
					{!pagination.everythingVisible() ? (
						<DotPagination
							pagesCount={pagination.pagesCount()}
							currentPage={pagination.currentPage()}
							setPage={pagination.setPage}
							ariaLabelPrefix="Badges"
							data-testid="badge-pagination-button"
							class={styles.pagination}
						/>
					) : null}
				</div>
			)}
		</Show>
	);
}

function badgeIdsKey(badges: BadgeDisplayProps["badges"]) {
	return badges.map((badge) => badge.id).join(",");
}
