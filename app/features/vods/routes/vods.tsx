import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import { Main } from "~/components/Main";
import { Pagination } from "~/components/Pagination";
import { WeaponSelect } from "~/components/WeaponSelect";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl, VODS_PAGE } from "~/utils/urls";
import * as queries from "../api/vod-queries";
import { VodListing, VodListingList } from "../components/VodListing";
import { videoMatchTypes } from "../vods-constants";
import { vodsSearchParams } from "../vods-search-params";

export const route = defineFileRoute("/vods", {
	preload: ({ location }) =>
		void queries.vods(
			vodsSearchParams.parse(new URLSearchParams(location.search)),
		),
});

export const handle: SendouRouteHandle = {
	i18n: ["vods"],
	breadcrumb: () => ({
		imgPath: navIconUrl("vods"),
		href: VODS_PAGE,
		type: "IMAGE",
	}),
};

const STAGE_ITEMS = stageIds.map((id) => ({ id }));

export default function VodsSearchPage() {
	const { t } = useTranslation(["vods"]);
	const searchParams = useLocationSearchParams(vodsSearchParams);
	const data = createMemo(() => queries.vods(searchParams()));

	useMetaTags(() => ({
		title: "VODs",
		ogTitle: "Splatoon 3 VODs (gameplay footage search)",
		description:
			"Search for Splatoon 3 VODs (gameplay footage) by mode, stage and/or weapon.",
		image: ogPageImage("vods"),
	}));

	const pagination = useSearchParamPagination({
		definition: vodsSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	return (
		<Main class="stack lg" bigger>
			<Filters />
			<Show
				when={data().vods.length > 0}
				fallback={<EmptyState navItem="vods">{t("vods:noVods")}</EmptyState>}
			>
				<VodListingList>
					<For each={data().vods} keyed={(vod) => vod.id}>
						{(vod) => <VodListing vod={vod()} />}
					</For>
				</VodListingList>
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

function Filters() {
	const { t } = useTranslation(["game-misc", "vods", "weapons", "common"]);

	const [params, setParams] = useSearchParamsTyped(vodsSearchParams);

	return (
		<FilterBar
			pills={[
				{
					key: "mode",
					get name() {
						return t("vods:forms.title.mode");
					},
					get formattedValue() {
						const mode = params().mode;
						return mode !== null ? t(`common:modes.short.${mode}`) : null;
					},
					onRemove: () => setParams({ mode: null }),
					testId: "vods-mode-filter",
					get popover() {
						return (
							<SendouChipRadioGroup wrap>
								{modesShort.map((option) => (
									<SendouChipRadio
										name="vods-mode"
										value={option}
										checked={params().mode === option}
										onChange={(value) =>
											setParams({ mode: value as ModeShort })
										}
									>
										{t(`common:modes.short.${option}`)}
									</SendouChipRadio>
								))}
							</SendouChipRadioGroup>
						);
					},
				},
				{
					key: "stage",
					get name() {
						return t("vods:forms.title.stage");
					},
					get formattedValue() {
						const stageId = params().stageId;
						return stageId !== null ? t(`game-misc:STAGE_${stageId}`) : null;
					},
					onRemove: () => setParams({ stageId: null }),
					testId: "vods-stage-filter",
					get popover() {
						return (
							<SendouSelect
								aria-label={t("vods:forms.title.stage")}
								items={STAGE_ITEMS}
								selectedKey={params().stageId}
								onSelectionChange={(key) =>
									setParams({ stageId: key as StageId })
								}
								search={{}}
							>
								{(item: (typeof STAGE_ITEMS)[number]) => (
									<SendouSelectItem id={item.id}>
										{t(`game-misc:STAGE_${item.id}`)}
									</SendouSelectItem>
								)}
							</SendouSelect>
						);
					},
				},
				{
					key: "weapon",
					get name() {
						return t("vods:forms.title.weapon");
					},
					get formattedValue() {
						const weapon = params().weapon;
						return weapon !== null ? t(`weapons:MAIN_${weapon}`) : null;
					},
					onRemove: () => setParams({ weapon: null }),
					testId: "vods-weapon-filter",
					get popover() {
						return (
							<WeaponSelect
								value={params().weapon}
								onChange={(weaponId) => {
									setParams({ weapon: weaponId ?? null });
								}}
								clearable
							/>
						);
					},
				},
				{
					key: "type",
					get name() {
						return t("vods:forms.title.type");
					},
					get formattedValue() {
						const type = params().type;
						return type !== null ? t(`vods:type.${type}`) : null;
					},
					onRemove: () => setParams({ type: null }),
					testId: "vods-type-filter",
					get popover() {
						return (
							<SendouChipRadioGroup wrap>
								{videoMatchTypes.map((option) => (
									<SendouChipRadio
										name="vods-type"
										value={option}
										checked={params().type === option}
										onChange={(value) =>
											setParams({
												type: value as (typeof videoMatchTypes)[number],
											})
										}
									>
										{t(`vods:type.${option}`)}
									</SendouChipRadio>
								))}
							</SendouChipRadioGroup>
						);
					},
				},
			]}
		/>
	);
}
