// twin-of: trophies.tsx@de45dee79000
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { Input } from "~/components/Input";
import { CalendarClock, Search } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BADGES_PAGE,
	navIconUrl,
	TROPHIES_PAGE,
	trophyPage,
} from "~/utils/urls";
import { metaTags, ogPageImage } from "../../../utils/remix";
import {
	Trophy,
	TrophyContextProvider,
	TrophyGrid,
} from "../components/Trophy";
import * as XpTrophy from "../core/XpTrophy";
import type { loader } from "../loaders/trophies.server";
import {
	hasUpcomingTournamentSoon,
	useProgressiveRender,
} from "../trophies-utils";
import styles from "./trophies.module.css";

export const handle: SendouRouteHandle = {
	i18n: "trophies",
	breadcrumb: () => ({
		imgPath: navIconUrl("trophies"),
		href: TROPHIES_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Trophies",
		ogTitle: "Splatoon trophies for tournaments",
		image: ogPageImage("trophies"),
		location: args.location,
		description:
			"A full list of all trophies that can be won in Splatoon tournaments.",
	});
};

export default function TrophiesPage(props: { children?: JSX.Element }) {
	const { t } = useTranslation(["trophies"]);
	const data = useLoaderData<typeof loader>();

	const [inputValue, setInputValue] = createSignal("");
	const inputValueNormalized = () => inputValue().toLowerCase();
	const filteredTrophies = createMemo(() =>
		data.trophies.filter((trophy) =>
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
									<a href={trophyPage(trophy().id)}>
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
				<XpTrophiesSection searchValue={inputValueNormalized()} />
				<p class={styles.badgesLink}>
					{t("trophies:lookingForBadges")}{" "}
					<a href={BADGES_PAGE}>{t("trophies:viewBadges")}</a>
				</p>
			</div>
		</Main>
	);
}

function XpTrophiesSection(props: { searchValue: string }) {
	const { t } = useTranslation(["trophies", "common"]);
	const data = useLoaderData<typeof loader>();

	const filteredTrophies = createMemo(() =>
		data.xpTrophies.filter((trophy) =>
			trophy.name.toLowerCase().includes(props.searchValue),
		),
	);
	const visibleCount = useProgressiveRender(
		() => filteredTrophies().length,
		() => `xp-${props.searchValue}`,
	);

	const rows = createMemo(() =>
		Object.values(
			R.groupBy(
				filteredTrophies().map((trophy, i) => ({ trophy, i })),
				({ trophy }) => XpTrophy.parseCode(trophy.code)?.category ?? "",
			),
		).flatMap((row) => {
			const category = XpTrophy.parseCode(row[0].trophy.code)?.category;
			return category ? [{ category, entries: row }] : [];
		}),
	);

	return (
		<Show when={filteredTrophies().length > 0}>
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
