// twin-of: badges.tsx@f39a85432702
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { createMemo, createSignal, For } from "solid-js";
import { Badge } from "~/components/Badge";
import { Divider } from "~/components/Divider";
import { EmptyState } from "~/components/EmptyState";
import { Input } from "~/components/Input";
import { Search } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BADGES_DOC_LINK,
	BADGES_PAGE,
	badgePage,
	navIconUrl,
} from "~/utils/urls";
import { metaTags } from "../../../utils/remix";
import * as BadgeListing from "../core/BadgeListing";
import type { loader } from "../loaders/badges.server";
import styles from "./badges.module.css";

export const handle: SendouRouteHandle = {
	i18n: "badges",
	breadcrumb: () => ({
		imgPath: navIconUrl("badges"),
		href: BADGES_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Badges",
		ogTitle: "Splatoon badges (tournament prizes list)",
		location: args.location,
		description:
			"Full list of Splatoon tournament prize badges. Check out every badge along with its owners.",
	});
};

export default function BadgesPageLayout(props: { children?: JSX.Element }) {
	const { t } = useTranslation(["badges", "common"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const [inputValue, setInputValue] = createSignal("");

	const badges = createMemo(() =>
		BadgeListing.split(data.badges, {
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
