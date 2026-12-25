import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { Image, TierImage } from "~/components/Image";
import { Gauge, Users } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Pagination } from "~/components/Pagination";
import { Placement } from "~/components/Placement";
import { SpDelta } from "~/components/SpDelta";
import type {
	SeasonGroupMatch,
	SeasonTournamentResult,
} from "~/features/sendouq-match/SQMatchRepository.server";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	navIconUrl,
	sendouQMatchPage,
	smallImageUrl,
	tournamentTeamPage,
} from "~/utils/urls";
import type { UserSeasonResultsData } from "../api/user-season-queries";
import * as queries from "../api/user-season-queries";
import {
	SEASON_RESULT_SOURCES,
	type SeasonResultSource,
} from "../user-page-constants";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userSeasonResultsSearchParams } from "../user-page-search-params";
import styles from "./u.$identifier.seasons._index.module.css";

export const route = defineFileRoute("/u/:identifier/seasons", {
	preload: ({ params, location }) => {
		void queries.userSeasonResults(
			params.identifier,
			userSeasonResultsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["user"],
};

export default function UserSeasonResultsPage(
	props: RouteProps<"/u/:identifier/seasons">,
) {
	const { t } = useTranslation(["user"]);
	const searchParams = useLocationSearchParams(userSeasonResultsSearchParams);
	const [source, setSource] = useSearchParam(
		userSeasonResultsSearchParams,
		"source",
	);
	let section: HTMLElement | undefined;

	// null for a user without seasons
	const loadedResults = createMemo(() =>
		queries.userSeasonResults(props.params.identifier, searchParams()),
	);

	return (
		<Show when={loadedResults()}>
			{(results) => (
				<section ref={section} class="stack md">
					<div class="stack horizontal md items-center justify-between flex-wrap">
						<h2 class={styles.subHeading}>{t("user:seasons.history")}</h2>
						<SendouChipRadioGroup>
							{SEASON_RESULT_SOURCES.map((value) => (
								<SendouChipRadio
									name="source"
									value={value}
									checked={source() === value}
									onChange={(newValue) =>
										setSource(newValue as SeasonResultSource)
									}
								>
									{t(`user:seasons.source.${value}`)}
								</SendouChipRadio>
							))}
						</SendouChipRadioGroup>
					</div>
					{results().days.length === 0 ? (
						<EmptyState navItem="sendouq">{t("user:seasons.noQ")}</EmptyState>
					) : (
						<Results results={results()} scrollTarget={() => section} />
					)}
				</section>
			)}
		</Show>
	);
}

type SeasonResultsDay = UserSeasonResultsData["days"][number];
type SeasonResult = SeasonResultsDay["results"][number];

const groupMatchResult = (result: SeasonResult) =>
	result.type === "GROUP_MATCH" ? result : null;

const tournamentResult = (result: SeasonResult) =>
	result.type === "GROUP_MATCH" ? null : result.tournamentResult;

function Results(props: {
	results: UserSeasonResultsData;
	scrollTarget: () => HTMLElement | undefined;
}) {
	const layoutData = useUserPageLayoutData();

	const pagination = useSearchParamPagination({
		definition: userSeasonResultsSearchParams,
		currentPage: () => props.results.currentPage,
		pagesCount: () => props.results.pagesCount,
		scrollTarget: props.scrollTarget,
	});

	return (
		<div class="stack lg">
			<div class={styles.days}>
				<For each={props.results.days} keyed={(day) => day.summary.date}>
					{(day) => (
						<div class="stack sm">
							<DayHeader summary={day().summary} />
							<For each={day().results} keyed={(result) => result.id}>
								{(result) => (
									<Show
										when={groupMatchResult(result())}
										fallback={
											<TournamentResult result={tournamentResult(result())!} />
										}
									>
										{(groupMatch) => (
											<GroupMatchResult
												match={groupMatch().groupMatch}
												createdAt={groupMatch().createdAt}
												userId={layoutData().user.id}
											/>
										)}
									</Show>
								)}
							</For>
						</div>
					)}
				</For>
			</div>
			{props.results.pagesCount > 1 ? (
				<Pagination
					currentPage={pagination.currentPage()}
					pagesCount={pagination.pagesCount()}
					nextPage={pagination.nextPage}
					previousPage={pagination.previousPage}
					setPage={pagination.setPage}
				/>
			) : null}
		</div>
	);
}

function DayHeader(props: { summary: SeasonResultsDay["summary"] }) {
	const { t } = useTranslation(["user"]);

	return (
		<div class={styles.dayHeader}>
			<LocaleTime
				date={new Date(props.summary.date)}
				options={{
					weekday: "long",
					month: "short",
					day: "numeric",
					timeZone: "UTC",
				}}
				class="text-sm font-semi-bold"
			/>
			<span class="stack horizontal xs items-center text-xs text-lighter">
				{props.summary.setsCount > 0 ? (
					<DayHeaderCount
						icon="sendouq"
						label={t("user:seasons.summary.count.sets", {
							count: props.summary.setsCount,
						})}
					>
						{props.summary.setWins}–{props.summary.setLosses}
					</DayHeaderCount>
				) : null}
				{props.summary.tournamentsCount > 0 ? (
					<>
						{props.summary.setsCount > 0 ? <span>·</span> : null}
						<DayHeaderCount
							icon="medal"
							label={t("user:seasons.summary.count.tournaments", {
								count: props.summary.tournamentsCount,
							})}
						>
							{props.summary.tournamentsCount}
						</DayHeaderCount>
					</>
				) : null}
				{typeof props.summary.spDiff === "number" ? (
					<>
						<span>·</span>
						<SpDelta diff={props.summary.spDiff} />
					</>
				) : null}
			</span>
			<span class={styles.dayHeaderLine} />
		</div>
	);
}

function DayHeaderCount(props: {
	icon: "sendouq" | "medal";
	label: string;
	children: JSX.Element;
}) {
	return (
		<span class="stack horizontal xxs items-center" title={props.label}>
			<Image path={navIconUrl(props.icon)} alt={props.label} size={16} />
			{props.children}
		</span>
	);
}

function groupMatchOutcome(match: SeasonGroupMatch, userId: number) {
	const isAlpha = match.groupAlphaMembers.some((m) => m.id === userId);
	const [alphaScore, bravoScore] = match.score;
	if (alphaScore === bravoScore) return null;

	return alphaScore > bravoScore === isAlpha ? "W" : "L";
}

function GroupMatchResult(props: {
	match: SeasonGroupMatch;
	createdAt: number;
	userId: number;
}) {
	const { t } = useTranslation(["user"]);

	const isAlpha = () =>
		props.match.groupAlphaMembers.some((m) => m.id === props.userId);
	const scores = () =>
		isAlpha()
			? props.match.score
			: [props.match.score[1], props.match.score[0]];
	const tiers = () =>
		isAlpha()
			? [props.match.alphaTier, props.match.bravoTier]
			: [props.match.bravoTier, props.match.alphaTier];
	const outcome = () => groupMatchOutcome(props.match, props.userId);

	return (
		<a href={sendouQMatchPage(props.match.id)} class={styles.result}>
			<div class={styles.outcome} data-outcome={outcome() ?? undefined}>
				{outcome()
					? t(
							outcome() === "W"
								? "user:seasons.win.short"
								: "user:seasons.loss.short",
						)
					: "–"}
			</div>
			<div class={styles.resultInfo}>
				<span class={[styles.resultTitle, "text-sm font-semi-bold"]}>
					SendouQ · {scores()[0]}–{scores()[1]} ·{" "}
					<span class="whitespace-nowrap">
						<LocaleTime
							date={props.createdAt}
							options={{ hour: "numeric", minute: "numeric" }}
							inline
						/>
					</span>
				</span>
				{tiers()[0] && tiers()[1] ? (
					<span
						class={[
							styles.resultSubtitle,
							"stack horizontal xs items-center text-xs text-lighter",
						]}
					>
						<GroupTier tier={tiers()[0]!} />
						{t("user:seasons.vs")}
						<GroupTier tier={tiers()[1]!} />
					</span>
				) : null}
			</div>
			<div class={styles.players}>
				<MatchMembers
					members={
						isAlpha()
							? props.match.groupAlphaMembers
							: props.match.groupBravoMembers
					}
				/>
				<span class="text-xs text-lighter">{t("user:seasons.vs")}</span>
				<MatchMembers
					members={
						isAlpha()
							? props.match.groupBravoMembers
							: props.match.groupAlphaMembers
					}
				/>
			</div>
			<div class={styles.sp}>
				{typeof props.match.spDiff === "number" ? (
					<SpDelta diff={props.match.spDiff} />
				) : null}
			</div>
		</a>
	);
}

function GroupTier(props: {
	tier: NonNullable<SeasonGroupMatch["alphaTier"]>;
}) {
	return (
		<span class={styles.tierTile}>
			<TierImage tier={props.tier} width={28} />
		</span>
	);
}

function MatchMembers(props: {
	members: Array<SeasonTournamentResult["teamMembers"][number]>;
}) {
	return (
		<div class={styles.members}>
			<For each={props.members} keyed={(member) => member.id}>
				{(member) => (
					<Avatar user={member()} size="xxsm" alt={member().username} />
				)}
			</For>
		</div>
	);
}

function TournamentResult(props: { result: SeasonTournamentResult }) {
	const { t } = useTranslation(["user"]);

	const setWins = () => props.result.setResults.filter((r) => r === "W").length;
	const setLosses = () =>
		props.result.setResults.filter((r) => r === "L").length;

	return (
		<a
			href={tournamentTeamPage(props.result)}
			class={styles.result}
			data-testid="seasons-tournament-result"
		>
			<div class={styles.outcome} data-outcome="tournament">
				<Placement placement={props.result.placement} size={28} />
			</div>
			<div class={styles.resultInfo}>
				<span
					class={[
						styles.resultTitle,
						"stack horizontal sm items-center text-sm font-semi-bold",
					]}
				>
					<img
						src={smallImageUrl(props.result.logoUrl)}
						width={24}
						height={24}
						alt=""
						class="rounded-full"
					/>
					{props.result.tournamentName}
				</span>
				<span class={[styles.resultSubtitle, "text-xs text-lighter"]}>
					<Trans
						t={t as (key: string) => string}
						i18nKey="user:seasons.placementOfTeams"
						values={{ count: props.result.participantCount }}
						components={[
							() => (
								<Placement
									placement={props.result.placement}
									textOnly
									showAsSuperscript={false}
								/>
							),
						]}
					/>{" "}
					· {setWins()}–{setLosses()}
				</span>
			</div>
			<div class={styles.players}>
				<MatchMembers members={props.result.teamMembers} />
			</div>
			<div class={[styles.sp, "stack xxs items-end"]}>
				{props.result.spDiff ? (
					<span class="stack horizontal xxs items-center">
						<SpDelta diff={props.result.spDiff} />
					</span>
				) : null}
				{props.result.teamSp !== null ? (
					<span class="stack horizontal xxs items-center text-xs text-lighter">
						<Users size={14} />
						{props.result.teamSpDiff !== null ? (
							<SpDelta diff={props.result.teamSpDiff} />
						) : (
							<>
								<Gauge size={14} />
								{R.round(props.result.teamSp, 2)}SP
							</>
						)}
					</span>
				) : null}
			</div>
		</a>
	);
}
