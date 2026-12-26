import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { EmptyState } from "~/components/EmptyState";
import { Input } from "~/components/Input";
import { CalendarClock, Search } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	BADGES_PAGE,
	navIconUrl,
	TROPHIES_PAGE,
	trophyPage,
} from "~/utils/urls";
import { ogPageImage } from "../../../utils/meta-tags";
import * as queries from "../api/trophy-queries";
import {
	Trophy,
	TrophyContextProvider,
	TrophyGrid,
} from "../components/Trophy";
import * as XpTrophy from "../core/XpTrophy";
import {
	hasUpcomingTournamentSoon,
	useProgressiveRender,
} from "../trophies-utils";
import styles from "./trophies.module.css";

export const route = defineFileRoute("/trophies", {
	preload: () => {
		void queries.trophies();
		void queries.xpTrophies();
	},
	info: { standalone: true },
});

export const handle: SendouRouteHandle = {
	i18n: "trophies",
	breadcrumb: () => ({
		imgPath: navIconUrl("trophies"),
		href: TROPHIES_PAGE,
		type: "IMAGE",
	}),
};

export default function TrophiesPage(props: { children?: JSX.Element }) {
	const { t } = useTranslation(["trophies", "common"]);
	const trophies = createMemo(() => queries.trophies());
	const xpTrophies = createMemo(() => queries.xpTrophies());

	useMetaTags(() => ({
		title: "Trophies",
		ogTitle: "Splatoon trophies for tournaments",
		image: ogPageImage("trophies"),
		description:
			"A full list of all trophies that can be won in Splatoon tournaments.",
	}));

	const [inputValue, setInputValue] = createSignal("");
	const inputValueNormalized = () => inputValue().toLowerCase();
	const filteredTrophies = createMemo(() =>
		trophies().filter((trophy) =>
			trophy.name.toLowerCase().includes(inputValueNormalized()),
		),
	);
	const filteredXpTrophies = createMemo(() =>
		xpTrophies().filter((trophy) =>
			trophy.name.toLowerCase().includes(inputValueNormalized()),
		),
	);
	const visibleCount = useProgressiveRender(
		() => filteredTrophies().length,
		inputValue,
	);

	return (
		<Main>
			<div class={styles.mainContent}>
				{props.children}
				<div class={styles.trophiesListContainer}>
					<Input
						type="search"
						icon={<Search />}
						value={inputValue()}
						onChange={(e) => setInputValue(e.currentTarget.value)}
					/>
					<TrophyGrid>
						<TrophyContextProvider>
							<For each={filteredTrophies()} keyed={(trophy) => trophy.id}>
								{(trophy, i) => (
									<a href={trophyPage(trophy().id)} title={trophy().name}>
										<Trophy
											model={trophy().model}
											tier={trophy().tier}
											tentativeTier={trophy().tentativeTier}
											preview
											deferred={i() >= visibleCount()}
											pill={
												hasUpcomingTournamentSoon(
													trophy().upcomingTournamentAt,
												) ? (
													<CalendarClock
														size={16}
														role="img"
														aria-label={t("trophies:details.upcoming")}
													/>
												) : undefined
											}
										/>
									</a>
								)}
							</For>
						</TrophyContextProvider>
					</TrophyGrid>
				</div>
				{filteredTrophies().length === 0 &&
				filteredXpTrophies().length === 0 ? (
					<EmptyState navItem="trophies">{t("common:noResults")}</EmptyState>
				) : null}
				<XpTrophiesSection
					filteredTrophies={filteredXpTrophies()}
					searchValue={inputValueNormalized()}
				/>
				<p class={styles.badgesLink}>
					{t("trophies:lookingForBadges")}{" "}
					<a href={BADGES_PAGE}>{t("trophies:viewBadges")}</a>
				</p>
			</div>
		</Main>
	);
}

function XpTrophiesSection(props: {
	filteredTrophies: queries.XpTrophiesData;
	searchValue: string;
}) {
	const { t } = useTranslation(["trophies", "common"]);

	const visibleCount = useProgressiveRender(
		() => props.filteredTrophies.length,
		() => `xp-${props.searchValue}`,
	);

	const rows = createMemo(() =>
		Object.values(
			R.groupBy(
				props.filteredTrophies.map((trophy, i) => ({ trophy, i })),
				({ trophy }) => XpTrophy.parseCode(trophy.code)?.category ?? "",
			),
		).flatMap((row) => {
			const category = XpTrophy.parseCode(row[0].trophy.code)?.category;
			return category ? [{ category, entries: row }] : [];
		}),
	);

	return (
		<Show when={props.filteredTrophies.length > 0}>
			<section class="stack md" data-testid="xp-trophies">
				<Divider>{t("trophies:xp.title")}</Divider>
				<TrophyContextProvider>
					<div class={styles.xpTrophies}>
						<For each={rows()} keyed={(row) => row.category}>
							{(row) => (
								<div class={styles.xpRow}>
									<For each={row().entries} keyed={(entry) => entry.trophy.id}>
										{(entry) => (
											<a
												href={trophyPage(entry().trophy.id)}
												aria-label={entry().trophy.name}
											>
												<Trophy
													model={entry().trophy.model}
													code={entry().trophy.code}
													preview
													deferred={entry().i >= visibleCount()}
												/>
											</a>
										)}
									</For>
								</div>
							)}
						</For>
					</div>
				</TrophyContextProvider>
			</section>
		</Show>
	);
}
