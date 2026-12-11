// twin-of: TrophyDisplay.tsx@2e6b1dcd3656
import { createSignal, For, onSettled, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { DotPagination } from "~/components/DotPagination";
import { WeaponImage } from "~/components/Image";
import { DivisionImage } from "~/features/top-search/components/DivisionImage";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import { UserCard } from "~/features/user-card/components/UserCard";
import { ParticipationPill } from "~/features/user-page/components/ParticipationPill";
import { useFetcher } from "~/glue/fetcher";
import { usePagination } from "~/hooks/usePagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { trophyPlacementsPage, trophyWinsPage } from "~/utils/urls";
import * as XpTrophy from "../core/XpTrophy";
import type { TrophyPlacementsLoaderData } from "../routes/trophies.$id.placements.$userId";
import type { TrophyWinsLoaderData } from "../routes/trophies.$id.wins.$userId";
import { SMALL_TROPHIES_PER_DISPLAY_PAGE } from "../trophies-constants";
import { useProgressiveRender } from "../trophies-utils";
import { TournamentSummaryRow } from "./TournamentSummaryRow";
import { Trophy, TrophyContextProvider, TrophyGrid } from "./Trophy";
import styles from "./TrophyDisplay.module.css";
import { TrophyShowcaseModal } from "./TrophyShowcase";
import { XPlacementSummaryRow } from "./XPlacementSummaryRow";

type TrophyItem = {
	id: number;
	name: string;
	model: string;
	tier?: number | null;
	tentativeTier?: number | null;
	code?: string | null;
	count?: number | null;
	/** Division an X Power trophy was won in. */
	division?: XRankPlacementRegion | null;
};

export interface TrophyDisplayProps {
	trophies: Array<TrophyItem>;
	/** Whose wins the trophy modal lists, left out for trophies that aren't owned (e.g. the ones the user created). */
	ownerUserId?: number;
	class?: string;
}

export function TrophyDisplay(props: TrophyDisplayProps) {
	const { t } = useTranslation(["common"]);
	const [openTrophy, setOpenTrophy] = createSignal<TrophyItem | null>(null);

	const {
		itemsToDisplay,
		everythingVisible,
		currentPage,
		pagesCount,
		setPage,
	} = usePagination({
		items: () => props.trophies,
		pageSize: () => SMALL_TROPHIES_PER_DISPLAY_PAGE,
		scrollToTop: false,
	});

	const visibleCount = useProgressiveRender(
		() => itemsToDisplay().length,
		() => String(currentPage()),
	);

	return (
		<Show when={props.trophies.length > 0}>
			<TrophyContextProvider>
				<div data-testid="trophy-display" class={[props.class, styles.root]}>
					<TrophyGrid columns={3}>
						<For each={itemsToDisplay()} keyed={(trophy) => trophy.id}>
							{(trophy, i) => (
								<button
									type="button"
									onClick={() => setOpenTrophy(trophy())}
									aria-label={trophy().name}
								>
									<Trophy
										model={trophy().model}
										code={trophy().code}
										tier={trophy().tier ?? null}
										tentativeTier={trophy().tentativeTier}
										paused={!!openTrophy()}
										staticOnSoftwareRendering
										disableCameraControls
										fps={30}
										deferred={i() >= visibleCount()}
										pill={
											trophy().division ? (
												<DivisionImage
													region={trophy().division!}
													size={16}
													alt={t(`common:divisions.${trophy().division!}`)}
												/>
											) : (trophy().count ?? 0) > 1 ? (
												`×${trophy().count}`
											) : undefined
										}
									/>
								</button>
							)}
						</For>
					</TrophyGrid>
					{!everythingVisible() ? (
						<DotPagination
							pagesCount={pagesCount()}
							currentPage={currentPage()}
							setPage={setPage}
							ariaLabelPrefix="Trophies"
							data-testid="trophy-pagination-button"
						/>
					) : null}
				</div>
				<Show when={openTrophy()} keyed>
					{(trophy) => (
						<TrophyModal
							trophy={trophy}
							ownerUserId={props.ownerUserId}
							onClose={() => setOpenTrophy(null)}
						/>
					)}
				</Show>
			</TrophyContextProvider>
		</Show>
	);
}

function TrophyModal(props: {
	trophy: TrophyItem;
	ownerUserId?: number;
	onClose: () => void;
}) {
	const { t } = useTranslation(["trophies", "common"]);
	const fetcher = useFetcher<TrophyWinsLoaderData>();
	const placementsFetcher = useFetcher<TrophyPlacementsLoaderData>();
	const placements = () => placementsFetcher.data()?.placements;

	const xpVariant = () => XpTrophy.parseCode(props.trophy.code);

	onSettled(() => {
		const ownerUserId = props.ownerUserId;
		if (ownerUserId === undefined) return;

		if (XpTrophy.parseCode(props.trophy.code)) {
			void placementsFetcher.load(
				trophyPlacementsPage({
					trophyId: props.trophy.id,
					userId: ownerUserId,
				}),
			);
		} else {
			void fetcher.load(
				trophyWinsPage({ trophyId: props.trophy.id, userId: ownerUserId }),
			);
		}
	});

	return (
		<TrophyShowcaseModal trophy={props.trophy} onClose={props.onClose}>
			<Show when={xpVariant()}>
				{(variant) => (
					<div>
						<Divider />
						<p class={styles.specialDescription}>
							{t("trophies:special.xp.categoryDescription", {
								value: variant().milestone,
								category: t(
									`common:weapon.category.${XpTrophy.categoryKey(variant().category)}`,
								),
							})}
						</p>
					</div>
				)}
			</Show>
			<Show when={placements()?.length ? placements() : undefined}>
				{(loadedPlacements) => (
					<div class="stack xs">
						<Divider />
						<div class={styles.placements}>
							<For
								each={loadedPlacements()}
								keyed={(placement) => placement.id}
							>
								{(placement) => (
									<XPlacementSummaryRow placement={placement()} />
								)}
							</For>
						</div>
					</div>
				)}
			</Show>
			<Show when={fetcher.data()}>
				{(data) => (
					<For each={data().wins} keyed={(win) => win.tournamentId}>
						{(win) => (
							<div>
								<Divider />
								<TrophyWinDetails win={win()} userCards={data().userCards} />
							</div>
						)}
					</For>
				)}
			</Show>
		</TrophyShowcaseModal>
	);
}

function TrophyWinDetails(props: {
	win: TrophyWinsLoaderData["wins"][number];
	userCards: TrophyWinsLoaderData["userCards"];
}) {
	return (
		<div class={styles.win}>
			<TournamentSummaryRow tournament={props.win} class={styles.winHeader} />
			<div class={styles.winDetails}>
				{props.win.members.length > 0 ? (
					<div class={styles.winMembers}>
						<For each={props.win.members} keyed={(member) => member.id}>
							{(member) => (
								<div class={styles.winMember}>
									<UserCard data={props.userCards[member().id]}>
										<span class={styles.winMemberUser}>
											<Avatar size="xxxs" user={member()} />
											<span class="truncate">{member().username}</span>
										</span>
									</UserCard>
									<span class={styles.winMemberWeapons}>
										<For each={member().weapons}>
											{(weaponSplId) => (
												<WeaponImage
													weaponSplId={weaponSplId}
													variant="badge"
													width={24}
													height={24}
												/>
											)}
										</For>
									</span>
									<ParticipationPill setResults={member().setResults} />
								</div>
							)}
						</For>
					</div>
				) : null}
			</div>
		</div>
	);
}
