import * as R from "remeda";
import { createMemo, createSignal, For, Loading, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { LocaleTime } from "~/components/LocaleTime";
import { ParticipationPill } from "~/features/user-page/components/ParticipationPill";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { smallImageUrl } from "~/utils/urls";
import * as mutations from "../api/trophy-mutations";
import * as queries from "../api/trophy-queries";
import styles from "./TrophyBackfill.module.css";

type BackfillTrophy = queries.ManageableTrophies["backfillTrophies"][number];
type BackfillTournament = queries.BackfillableTournament;

type Awards = Record<number, number[]>;

export function TrophyBackfill(props: {
	trophies: queries.ManageableTrophies["backfillTrophies"];
	series: queries.ManageableTrophies["backfillSeries"];
}) {
	const { t } = useTranslation(["trophies", "common"]);
	const [trophyId, setTrophyId] = createSignal<number | null>(null);
	const [seriesId, setSeriesId] = createSignal<number | null>(null);

	const backfillableTrophies = createMemo(() =>
		props.trophies.filter((trophy) =>
			props.series.some(
				(oneSeries) => oneSeries.organizationId === trophy.organizationId,
			),
		),
	);
	const selectedTrophy = () =>
		backfillableTrophies().find((trophy) => trophy.id === trophyId());
	const trophySeries = () => {
		const trophy = selectedTrophy();
		return trophy
			? props.series.filter(
					(oneSeries) => oneSeries.organizationId === trophy.organizationId,
				)
			: [];
	};

	const handleTrophyChange = (newTrophyId: number) => {
		setTrophyId(newTrophyId);
		setSeriesId(null);
	};

	return (
		<Show
			when={backfillableTrophies().length > 0}
			fallback={<Alert>{t("trophies:new.backfill.noTrophies")}</Alert>}
		>
			<div class="stack md">
				<p class="text-sm">{t("trophies:new.backfill.explanation")}</p>
				<Alert variation="WARNING">{t("trophies:new.backfill.warning")}</Alert>
				<SendouSelect
					label={t("trophies:new.backfill.trophyLabel")}
					items={backfillableTrophies()}
					search={{ placeholder: t("trophies:new.update.searchPlaceholder") }}
					selectedKey={trophyId()}
					onSelectionChange={(key) => handleTrophyChange(key as number)}
					data-testid="backfill-trophy-select"
				>
					{(trophy) => (
						<SendouSelectItem id={trophy.id} textValue={trophy.name}>
							{trophy.name}
						</SendouSelectItem>
					)}
				</SendouSelect>
				{/* a new trophy remounts the series select */}
				<For
					each={selectedTrophy() ? [selectedTrophy()!] : []}
					keyed={(trophy) => trophy.id}
				>
					{() => (
						<SendouSelect
							label={t("trophies:new.backfill.seriesLabel")}
							items={trophySeries()}
							selectedKey={seriesId()}
							onSelectionChange={(key) => setSeriesId(key as number)}
							data-testid="backfill-series-select"
						>
							{(oneSeries) => (
								<SendouSelectItem id={oneSeries.id} textValue={oneSeries.name}>
									{oneSeries.name}
								</SendouSelectItem>
							)}
						</SendouSelect>
					)}
				</For>
				{/* a new series starts over from its loading state */}
				<For each={selectedTrophy() && seriesId() ? [seriesId()!] : []}>
					{(pickedSeriesId) => (
						<Loading
							fallback={
								<div class="text-lighter text-sm">
									{t("common:actions.loading")}
								</div>
							}
						>
							<BackfillTournaments
								trophy={selectedTrophy()!}
								seriesId={pickedSeriesId}
							/>
						</Loading>
					)}
				</For>
			</div>
		</Show>
	);
}

function BackfillTournaments(props: {
	trophy: BackfillTrophy;
	seriesId: number;
}) {
	const { t } = useTranslation(["trophies"]);
	const tournaments = createMemo(() =>
		queries.backfillableTournaments({
			trophyId: props.trophy.id,
			seriesId: props.seriesId,
		}),
	);
	// created here, as the list remounts once the tournaments awarded for have left it
	const backfillTrophy = useMutation(mutations.backfillTrophy);

	return (
		<Show
			when={tournaments().length > 0}
			fallback={<Alert>{t("trophies:new.backfill.noTournaments")}</Alert>}
		>
			<For
				each={[tournaments()]}
				keyed={(list) =>
					list.map((tournament) => tournament.tournamentId).join()
				}
			>
				{(list) => (
					<BackfillTournamentList
						trophy={props.trophy}
						seriesId={props.seriesId}
						tournaments={list()}
						backfillTrophy={backfillTrophy}
					/>
				)}
			</For>
		</Show>
	);
}

function BackfillTournamentList(props: {
	trophy: BackfillTrophy;
	seriesId: number;
	tournaments: BackfillTournament[];
	backfillTrophy: Mutation<
		Parameters<typeof mutations.backfillTrophy>,
		unknown
	>;
}) {
	const { t } = useTranslation(["trophies", "common"]);
	const [awards, setAwards] = createSignal<Awards>({});

	const selectedAwards = createMemo(() =>
		Object.entries(awards()).map(([tournamentId, userIds]) => ({
			tournamentId: Number(tournamentId),
			userIds,
		})),
	);
	const playerCount = () =>
		selectedAwards().reduce((sum, award) => sum + award.userIds.length, 0);
	const hasTournamentWithoutPlayers = () =>
		selectedAwards().some((award) => award.userIds.length === 0);

	const allWinners = (tournament: BackfillTournament) =>
		tournament.winners.map((winner) => winner.id);

	const toggleTournament = (tournament: BackfillTournament) => {
		setAwards((current) =>
			current[tournament.tournamentId]
				? R.omit(current, [tournament.tournamentId])
				: { ...current, [tournament.tournamentId]: allWinners(tournament) },
		);
	};

	const toggleWinner = (tournamentId: number, userId: number) => {
		setAwards((current) => {
			const userIds = current[tournamentId] ?? [];
			return {
				...current,
				[tournamentId]: userIds.includes(userId)
					? userIds.filter((id) => id !== userId)
					: [...userIds, userId],
			};
		});
	};

	const selectAll = () => {
		setAwards(
			Object.fromEntries(
				props.tournaments.map((tournament) => [
					tournament.tournamentId,
					allWinners(tournament),
				]),
			),
		);
	};

	return (
		<div class="stack md">
			<SendouButton
				variant="minimal"
				size="small"
				class="self-start"
				onClick={selectAll}
			>
				{t("common:actions.selectAll")}
			</SendouButton>
			<ul class={styles.tournamentList}>
				<For
					each={props.tournaments}
					keyed={(tournament) => tournament.tournamentId}
				>
					{(tournament) => {
						const receiverIds = () => awards()[tournament().tournamentId];

						return (
							<li class={styles.tournament} data-testid="backfill-tournament">
								<div class={styles.tournamentHeader}>
									<SendouSwitch
										isSelected={Boolean(receiverIds())}
										onChange={() => toggleTournament(tournament())}
										aria-label={tournament().name}
									/>
									<img
										src={smallImageUrl(tournament().logoUrl)}
										alt=""
										width={32}
										height={32}
										class={styles.logo}
										loading="lazy"
									/>
									<div class="stack">
										<span class={styles.tournamentName}>
											{tournament().name}
										</span>
										<span class="text-xs text-lighter">
											{tournament().startTime ? (
												<>
													<LocaleTime
														date={tournament().startTime!}
														options={{
															day: "numeric",
															month: "short",
															year: "numeric",
														}}
														inline
													/>
													{" • "}
												</>
											) : null}
											{tournament().teamName}
										</span>
									</div>
								</div>
								<ul class={styles.winners}>
									<For
										each={tournament().winners}
										keyed={(winner) => winner.id}
									>
										{(winner) => (
											<li class={styles.winner}>
												<SendouSwitch
													size="small"
													isSelected={
														receiverIds()?.includes(winner().id) ?? false
													}
													isDisabled={!receiverIds()}
													onChange={() =>
														toggleWinner(tournament().tournamentId, winner().id)
													}
													aria-label={winner().username}
												/>
												<Avatar user={winner()} size="xxs" />
												<span class={[styles.winnerName, "truncate"]}>
													{winner().username}
												</span>
												<ParticipationPill setResults={winner().setResults} />
											</li>
										)}
									</For>
								</ul>
							</li>
						);
					}}
				</For>
			</ul>
			<div class={styles.footer}>
				<span class="text-sm text-lighter">
					{t("trophies:new.backfill.selected", {
						count: selectedAwards().length,
						playerCount: playerCount(),
					})}
				</span>
				<FormWithConfirm
					dialogHeading={t("trophies:new.backfill.confirm.heading", {
						trophyName: props.trophy.name,
						count: selectedAwards().length,
						playerCount: playerCount(),
					})}
					description={t("trophies:new.backfill.confirm.description")}
					submitButtonText={t("trophies:new.backfill.submit")}
					onConfirm={() =>
						void props.backfillTrophy({
							trophyId: props.trophy.id,
							seriesId: props.seriesId,
							awards: selectedAwards(),
						})
					}
				>
					<SendouButton
						isDisabled={
							selectedAwards().length === 0 || hasTournamentWithoutPlayers()
						}
						isPending={props.backfillTrophy.pending()}
						testId="backfill-submit-button"
					>
						{t("trophies:new.backfill.submit")}
					</SendouButton>
				</FormWithConfirm>
			</div>
			{hasTournamentWithoutPlayers() ? (
				<FormMessage type="error">
					{t("trophies:new.backfill.noPlayersSelected")}
				</FormMessage>
			) : null}
		</div>
	);
}
