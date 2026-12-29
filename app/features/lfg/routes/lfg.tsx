import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { EmptyState } from "~/components/EmptyState";
import { SendouButton } from "~/components/elements/Button";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import { WeaponImage } from "~/components/Image";
import { Main } from "~/components/Main";
import { Pagination } from "~/components/Pagination";
import { WeaponSelect } from "~/components/WeaponSelect";
import { useUser } from "~/features/auth/core/user";
import { TIERS } from "~/features/mmr/mmr-constants";
import {
	useRefreshOwnUserCard,
	useUserCards,
} from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useKeyedMutation, useMutation } from "~/hooks/useMutation";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { languagesUnified } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { databaseTimestampToDate } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import type { Unpacked } from "~/utils/types";
import { LFG_PAGE, navIconUrl } from "~/utils/urls";
import * as mutations from "../api/lfg-mutations";
import * as queries from "../api/lfg-queries";
import { LFGPostCard } from "../components/LFGPostCard";
import * as LFGPost from "../core/LFGPost";
import { LFG } from "../lfg-constants";
import { lfgSearchParams } from "../lfg-search-params";
import styles from "./lfg.module.css";

export const route = defineFileRoute("/lfg", {
	preload: ({ location }) =>
		void queries.lfgPosts(
			lfgSearchParams.parse(new URLSearchParams(location.search)),
		),
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("lfg"),
	href: LFG_PAGE,
	type: "IMAGE",
});

type TierName = (typeof TIERS)[number]["name"];

export default function LFGPage() {
	const { t } = useTranslation(["common", "lfg"]);
	const searchParams = useLocationSearchParams(lfgSearchParams);
	const data = createMemo(() => queries.lfgPosts(searchParams()));
	const deletePost = useMutation(mutations.deletePost);
	const bumpPost = useKeyedMutation(mutations.bumpPost);
	const refreshOwnCard = useRefreshOwnUserCard();

	useMetaTags(() => ({
		title: "LFG",
		ogTitle: "Splatoon LFG (looking for players, teams & coaches)",
		description:
			"Find people to play Splatoon with. Create a post or browse existing ones. For looking players, teams, scrim partners and coaches alike.",
		image: ogPageImage("lfg"),
	}));

	useUserCards(() =>
		data().posts.flatMap((post) => [
			post.author.id,
			...(post.team?.members ?? []).map((member) => member.id),
		]),
	);

	const pagination = useSearchParamPagination({
		definition: lfgSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	return (
		<Main class="stack xl">
			<div class={styles.posts}>
				<Filters isViewerTimezoneKnown={data().viewerTimezone !== null} />
				{data().posts.length > 0 ? (
					<PostsList
						posts={data().posts}
						onDelete={(postId) => void deletePost(postId).then(refreshOwnCard)}
						onBump={(postId) =>
							void bumpPost(postId, postId).then(refreshOwnCard)
						}
						isBumpPending={bumpPost.isPendingFor}
					/>
				) : null}
			</div>
			<Show
				when={data().posts.length > 0}
				fallback={<EmptyState navItem="lfg">{t("lfg:noPosts")}</EmptyState>}
			>
				{data().pagesCount > 1 ? (
					<Pagination
						currentPage={pagination.currentPage()}
						pagesCount={pagination.pagesCount()}
						nextPage={pagination.nextPage}
						previousPage={pagination.previousPage}
						setPage={pagination.setPage}
					/>
				) : null}
			</Show>
		</Main>
	);
}

function PostsList(props: {
	posts: queries.LfgPostsData["posts"];
	onDelete: (postId: number) => void;
	onBump: (postId: number) => void;
	isBumpPending: (postId: number) => boolean;
}) {
	const user = useUser();

	const showExpiryAlert = (post: Unpacked<queries.LfgPostsData["posts"]>) =>
		post.author.id === user()?.id &&
		LFGPost.needsBump(databaseTimestampToDate(post.updatedAt));

	return (
		<For each={props.posts} keyed={(post) => post.id}>
			{(post) => (
				<>
					{showExpiryAlert(post()) ? (
						<PostExpiryAlert
							isExpired={LFGPost.isExpired(
								databaseTimestampToDate(post().updatedAt),
							)}
							onBump={() => props.onBump(post().id)}
							isBumpPending={props.isBumpPending(post().id)}
						/>
					) : null}
					<div id={String(post().id)} class={styles.post}>
						<LFGPostCard
							post={post()}
							onDelete={() => props.onDelete(post().id)}
						/>
					</div>
				</>
			)}
		</For>
	);
}

function Filters(props: { isViewerTimezoneKnown: boolean }) {
	const { t } = useTranslation(["lfg"]);
	const [params, setParams] = useSearchParamsTyped(lfgSearchParams);

	return (
		<FilterBar
			pills={[
				{
					key: "weapons",
					get name() {
						return t("lfg:filters.Weapon");
					},
					get formattedValue() {
						const weapons = params().weapons;
						return weapons.length > 0 ? (
							<span class="stack horizontal xs">
								<For each={weapons}>
									{(weaponSplId) => (
										<WeaponImage
											weaponSplId={weaponSplId}
											size={18}
											variant="badge"
										/>
									)}
								</For>
							</span>
						) : null;
					},
					onRemove: () => setParams({ weapons: [] }),
					get popover() {
						return (
							<WeaponsPopover
								weapons={params().weapons}
								onChange={(newWeapons) => setParams({ weapons: newWeapons })}
							/>
						);
					},
				},
				{
					key: "type",
					get name() {
						return t("lfg:filters.Type");
					},
					get formattedValue() {
						const type = params().type;
						return type !== null ? t(`lfg:types.${type}`) : null;
					},
					onAdd: () => setParams({ type: "PLAYER_FOR_TEAM" }),
					onRemove: () => setParams({ type: null }),
					get popover() {
						// the selects of the filters are made as their popover opens and changed only by the user from then
						// on: bound to the URL, an earlier filter change landing would write its value over the pick
						return (
							<select
								aria-label={t("lfg:filters.Type")}
								class="w-full"
								onChange={(e) =>
									setParams({
										type: e.currentTarget.value as (typeof LFG.types)[number],
									})
								}
							>
								{LFG.types.map((option) => (
									<option
										value={option}
										defaultSelected={
											(params().type ?? "PLAYER_FOR_TEAM") === option
										}
									>
										{t(`lfg:types.${option}`)}
									</option>
								))}
							</select>
						);
					},
				},
				{
					key: "language",
					get name() {
						return t("lfg:filters.Language");
					},
					get formattedValue() {
						const language = params().language;
						return language !== null
							? (languagesUnified.find((lang) => lang.code === language)
									?.name ?? language)
							: null;
					},
					onAdd: () => setParams({ language: "en" }),
					onRemove: () => setParams({ language: null }),
					get popover() {
						return (
							<select
								aria-label={t("lfg:filters.Language")}
								class="w-full"
								onChange={(e) =>
									setParams({
										language: e.currentTarget
											.value as (typeof languagesUnified)[number]["code"],
									})
								}
							>
								{languagesUnified.map((option) => (
									<option
										value={option.code}
										defaultSelected={
											(params().language ?? "en") === option.code
										}
									>
										{option.name}
									</option>
								))}
							</select>
						);
					},
				},
				{
					key: "plusTier",
					get name() {
						return t("lfg:filters.PlusTier");
					},
					get formattedValue() {
						const plusTier = params().plusTier;
						return plusTier !== null
							? plusTier === 1
								? "+1"
								: `+${plusTier} ${t("lfg:filters.orAbove")}`
							: null;
					},
					onAdd: () => setParams({ plusTier: 3 }),
					onRemove: () => setParams({ plusTier: null }),
					get popover() {
						const selectedTier = () => params().plusTier ?? 3;
						return (
							<select
								aria-label={t("lfg:filters.PlusTier")}
								class="w-full"
								onChange={(e) =>
									setParams({ plusTier: Number(e.currentTarget.value) })
								}
							>
								<option value="1" defaultSelected={selectedTier() === 1}>
									+1
								</option>
								<option value="2" defaultSelected={selectedTier() === 2}>
									+2 {t("lfg:filters.orAbove")}
								</option>
								<option value="3" defaultSelected={selectedTier() === 3}>
									+3 {t("lfg:filters.orAbove")}
								</option>
							</select>
						);
					},
				},
				{
					key: "timezone",
					get name() {
						return t("lfg:filters.Timezone");
					},
					// the filter is skipped by the query while the viewer's timezone is
					// unknown, so showing a value would claim a filtering that is not happening
					get formattedValue() {
						const timezone = params().timezone;
						return timezone !== null && props.isViewerTimezoneKnown
							? `±${timezone}h`
							: null;
					},
					onAdd: () => setParams({ timezone: 3 }),
					onRemove: () => setParams({ timezone: null }),
					get popover() {
						return (
							<input
								aria-label={t("lfg:filters.Timezone")}
								class="w-full"
								type="number"
								value={params().timezone ?? 3}
								min={0}
								max={12}
								onInput={(e) =>
									setParams({ timezone: Number(e.currentTarget.value) })
								}
							/>
						);
					},
				},
				{
					key: "minTier",
					get name() {
						return t("lfg:filters.MinTier");
					},
					get formattedValue() {
						const minTier = params().minTier;
						return minTier !== null
							? R.capitalize(minTier.toLowerCase())
							: null;
					},
					onAdd: () => setParams({ minTier: "GOLD" }),
					onRemove: () => setParams({ minTier: null }),
					get popover() {
						return (
							<TierSelect
								label={t("lfg:filters.MinTier")}
								value={params().minTier ?? "GOLD"}
								onChange={(tier) => setParams({ minTier: tier })}
							/>
						);
					},
				},
				{
					key: "maxTier",
					get name() {
						return t("lfg:filters.MaxTier");
					},
					get formattedValue() {
						const maxTier = params().maxTier;
						return maxTier !== null
							? R.capitalize(maxTier.toLowerCase())
							: null;
					},
					onAdd: () => setParams({ maxTier: "PLATINUM" }),
					onRemove: () => setParams({ maxTier: null }),
					get popover() {
						return (
							<TierSelect
								label={t("lfg:filters.MaxTier")}
								value={params().maxTier ?? "PLATINUM"}
								onChange={(tier) => setParams({ maxTier: tier })}
							/>
						);
					},
				},
			]}
		/>
	);
}

function WeaponsPopover(props: {
	weapons: MainWeaponId[];
	onChange: (weapons: MainWeaponId[]) => void;
}) {
	return (
		<div class="stack sm">
			{/* a new selection remounts the select so it clears */}
			<Show when={`weapons-${props.weapons.join("-")}`} keyed>
				{(_selection) => (
					<WeaponSelect
						disabledWeaponIds={props.weapons}
						onChange={(weaponId) =>
							props.onChange(
								props.weapons.length >= LFG.MAX_WEAPON_FILTERS
									? [
											...props.weapons.slice(1, LFG.MAX_WEAPON_FILTERS),
											weaponId,
										]
									: [...props.weapons, weaponId],
							)
						}
					/>
				)}
			</Show>
			{props.weapons.length > 0 ? (
				<div class="stack horizontal sm flex-wrap">
					<For each={props.weapons}>
						{(weapon) => (
							<SendouButton
								variant="minimal"
								onClick={() =>
									props.onChange(
										props.weapons.filter((weaponId) => weaponId !== weapon),
									)
								}
							>
								<WeaponImage weaponSplId={weapon} size={32} variant="badge" />
							</SendouButton>
						)}
					</For>
				</div>
			) : null}
		</div>
	);
}

function TierSelect(props: {
	label: string;
	value: TierName;
	onChange: (tier: TierName) => void;
}) {
	return (
		<select
			aria-label={props.label}
			class="w-full"
			onChange={(e) => props.onChange(e.currentTarget.value as TierName)}
		>
			{TIERS.map((tier) => (
				<option value={tier.name} defaultSelected={props.value === tier.name}>
					{R.capitalize(tier.name.toLowerCase())}
				</option>
			))}
		</select>
	);
}

function PostExpiryAlert(props: {
	isExpired: boolean;
	onBump: () => void;
	isBumpPending: boolean;
}) {
	const { t } = useTranslation(["common", "lfg"]);

	return (
		<Alert
			variation="WARNING"
			alertClassName={styles.expiryAlert}
			action={
				<SendouButton
					size="small"
					onClick={() => props.onBump()}
					isPending={props.isBumpPending}
				>
					{t("common:actions.clickHere")}
				</SendouButton>
			}
		>
			{props.isExpired ? t("lfg:expired") : t("lfg:expiring")}
		</Alert>
	);
}
