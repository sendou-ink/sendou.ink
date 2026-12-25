import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For } from "solid-js";
import { Badge } from "~/components/Badge";
import { Divider } from "~/components/Divider";
import { EmptyState } from "~/components/EmptyState";
import { Input } from "~/components/Input";
import { Search } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BADGES_DOC_LINK,
	BADGES_PAGE,
	badgePage,
	navIconUrl,
} from "~/utils/urls";
import * as queries from "../api/badge-queries";
import * as BadgeListing from "../core/BadgeListing";
import styles from "./badges.module.css";

export const route = defineFileRoute("/badges", {
	preload: () => void queries.badges(),
	info: { standalone: true },
});

export const handle: SendouRouteHandle = {
	i18n: "badges",
	breadcrumb: () => ({
		imgPath: navIconUrl("badges"),
		href: BADGES_PAGE,
		type: "IMAGE",
	}),
};

export default function BadgesPageLayout(props: { children?: JSX.Element }) {
	const { t } = useTranslation(["badges", "common"]);
	const allBadges = createMemo(() => queries.badges());
	const user = useUser();
	const [inputValue, setInputValue] = createSignal("");

	useMetaTags(() => ({
		title: "Badges",
		ogTitle: "Splatoon badges (tournament prizes list)",
		description:
			"Full list of Splatoon tournament prize badges. Check out every badge along with its owners.",
	}));

	const badges = createMemo(() =>
		BadgeListing.split(allBadges(), {
			viewerId: user()?.id,
			search: inputValue(),
		}),
	);
	const ownBadges = () => badges().managed;
	const otherBadges = () => badges().other;

	return (
		<Main>
			<div class={styles.container} data-theme="dark">
				{props.children}
				<Input
					type="search"
					class={styles.searchInput}
					icon={<Search />}
					aria-label={t("common:actions.search")}
					value={inputValue()}
					onChange={(e) => setInputValue(e.currentTarget.value)}
				/>
				{ownBadges().length > 0 ? (
					<div class="w-full" data-testid="managed-badges">
						<Divider smallText>{t("badges:own.divider")}</Divider>
						<div class={styles.smallBadges}>
							<For each={ownBadges()}>
								{(badge) => (
									<a href={badgePage(badge.id)}>
										<Badge badge={badge} size={64} isAnimated={false} />
									</a>
								)}
							</For>
						</div>
					</div>
				) : null}
				{ownBadges().length > 0 || otherBadges().length > 0 ? (
					<div class="w-full" data-testid="other-badges">
						<div class={styles.smallBadges}>
							{ownBadges().length > 0 ? (
								<Divider smallText>{t("badges:other.divider")}</Divider>
							) : null}
							<For each={otherBadges()}>
								{(badge) => (
									<a href={badgePage(badge.id)}>
										<Badge badge={badge} size={64} isAnimated={false} />
									</a>
								)}
							</For>
						</div>
					</div>
				) : (
					<EmptyState navItem="badges">{t("badges:noBadgesFound")}</EmptyState>
				)}
			</div>
			<div class={styles.generalInfoTexts}>
				<p>
					<a href={BADGES_DOC_LINK} target="_blank" rel="noopener noreferrer">
						{t("forYourEvent")}
					</a>
				</p>
			</div>
		</Main>
	);
}
