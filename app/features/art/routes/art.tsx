import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, createSignal, createUniqueId, For } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { SendouButton } from "~/components/elements/Button";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { X } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { artPage } from "~/features/art/art-urls";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { logger } from "~/utils/logger";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl } from "~/utils/urls";
import { ogPageImage } from "../../../utils/meta-tags";
import * as queries from "../api/art-queries";
import { ART_TABS, artSearchParams } from "../art-search-params";
import { ArtGridPage } from "../components/ArtGrid";
import { TagSelect } from "../components/TagSelect";

export const route = defineFileRoute("/art", {
	preload: ({ location }) =>
		void queries.artListing(
			artSearchParams.parse(new URLSearchParams(location.search)),
		),
});

export const handle: SendouRouteHandle = {
	i18n: ["art"],
	breadcrumb: () => ({
		imgPath: navIconUrl("art"),
		href: artPage(),
		type: "IMAGE",
	}),
};

export default function ArtPage() {
	const { t } = useTranslation(["art", "common", "forms"]);
	const searchParams = useLocationSearchParams(artSearchParams);
	const data = createMemo(() => queries.artListing(searchParams()));
	const [params, setParams] = useSearchParamsTyped(artSearchParams);
	const switchId = createUniqueId();
	const { tags, loadTags } = useArtTags();
	const pagination = useSearchParamPagination({
		definition: artSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	const selectedTab = () => params().tab;
	const filteredTag = () => params().tag;
	const showOpenCommissions = () => params().open;

	useMetaTags(() => ({
		title: "Art",
		ogTitle: "Splatoon art showcase",
		description:
			"Splatoon art filterable by various tags. Find artist to commission for your own custom art. Includes various styles such as traditional, digital, 3D and SFM.",
		image: ogPageImage("art"),
	}));

	const artGrid = () => (
		<ArtGridPage
			arts={data().arts}
			showUploadDate={selectedTab() === ART_TABS.RECENTLY_UPLOADED}
			pagination={
				data().pagesCount > 1
					? {
							currentPage: pagination.currentPage(),
							pagesCount: pagination.pagesCount(),
							nextPage: pagination.nextPage,
							previousPage: pagination.previousPage,
							setPage: pagination.setPage,
						}
					: null
			}
		/>
	);

	return (
		<Main class="stack lg">
			<div class="stack horizontal md justify-between items-center flex-wrap">
				<div class="stack horizontal sm text-sm font-semi-bold">
					<SendouSwitch
						isSelected={showOpenCommissions()}
						onChange={() => setParams({ open: !showOpenCommissions() })}
						id={switchId}
					/>
					<Label for={switchId} class="m-auto-0">
						{t("forms:labels.profileCommissionsOpen")}
					</Label>
				</div>
				<div
					class={{
						invisible: selectedTab() !== ART_TABS.SHOWCASE,
					}}
					onPointerEnter={() => void loadTags()}
					onFocusIn={() => void loadTags()}
				>
					{/* recreated when the filter changes to empty the select */}
					<For each={[filteredTag()]}>
						{() => (
							<TagSelect
								tags={tags()}
								onOpenChange={(isOpen) => {
									if (isOpen) void loadTags();
								}}
								onSelectionChange={(tagName) => {
									setParams({ tag: tagName as string });
								}}
							/>
						)}
					</For>
				</div>
			</div>
			{filteredTag() && selectedTab() === ART_TABS.SHOWCASE ? (
				<div class="text-xs text-lighter stack md horizontal items-center">
					<p>{t("art:filteringByTag", { tag: filteredTag() })}</p>
					<SendouButton
						size="small"
						variant="minimal-destructive"
						icon={<X />}
						onClick={() => {
							setParams({ tag: null });
						}}
						data-testid="clear-filter-button"
					>
						{t("common:actions.clear")}
					</SendouButton>
				</div>
			) : null}
			<SendouTabs
				selectedKey={selectedTab()}
				onSelectionChange={(key) => {
					const tab = key as (typeof ART_TABS)[keyof typeof ART_TABS];
					setParams(
						tab === ART_TABS.RECENTLY_UPLOADED ? { tab, tag: null } : { tab },
					);
				}}
			>
				<SendouTabList>
					<SendouTab id={ART_TABS.RECENTLY_UPLOADED}>
						{t("art:tabs.recentlyUploaded")}
					</SendouTab>
					<SendouTab id={ART_TABS.SHOWCASE}>{t("art:tabs.showcase")}</SendouTab>
				</SendouTabList>
				<SendouTabPanel id={ART_TABS.RECENTLY_UPLOADED}>
					{artGrid()}
				</SendouTabPanel>
				<SendouTabPanel id={ART_TABS.SHOWCASE}>
					{filteredTag() && data().arts.length === 0 ? (
						<EmptyState navItem="art">
							{t("art:noArtForTag", { tag: filteredTag() })}
						</EmptyState>
					) : (
						artGrid()
					)}
				</SendouTabPanel>
			</SendouTabs>
		</Main>
	);
}

/** The tags of the filter, empty until `loadTags`, called once the viewer reaches for it, has read them. */
function useArtTags() {
	const [tags, setTags] = createSignal<queries.ArtTags>([]);

	const loadTags = async () => {
		if (tags().length > 0) return;

		try {
			setTags(await queries.artTags());
		} catch (error) {
			logger.warn("Loading the art tags failed", error);
		}
	};

	return { tags, loadTags };
}
