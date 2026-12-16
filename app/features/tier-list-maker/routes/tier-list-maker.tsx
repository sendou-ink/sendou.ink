import { createSignal, For, onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import { HardDriveDownload, Plus, RefreshCcw } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { Placeholder } from "~/components/Placeholder";
import { useUser } from "~/features/auth/core/user";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, TIER_LIST_MAKER_URL } from "~/utils/urls";
import { ItemDragPreview } from "../components/ItemDragPreview";
import { PoolPane } from "../components/PoolPane";
import { TierListGraphic } from "../components/TierListGraphic";
import { TierRow } from "../components/TierRow";
import {
	TierListProvider,
	useTierListState,
} from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import { TierListDndProvider, useTierListDnd } from "../tier-list-maker-dnd";
import { tierListMakerSearchParams } from "../tier-list-maker-search-params";
import styles from "./tier-list-maker.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Tier List Maker",
		ogTitle: "Splatoon 3 tier list maker",
		description:
			"Generate Splatoon tier lists featuring main weapons, sub weapons, special weapons or stages.",
		image: ogPageImage("tier-list-maker"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "tier-list-maker",
	breadcrumb: () => ({
		imgPath: navIconUrl("tier-list-maker"),
		href: TIER_LIST_MAKER_URL,
		type: "IMAGE",
	}),
};

export default function TierListMakerPage() {
	const isHydrated = useHydrated();

	return (
		<Show
			when={isHydrated()}
			fallback={
				<Main bigger>
					<Placeholder />
				</Main>
			}
		>
			<TierListProvider>
				<TierListMakerContent />
			</TierListProvider>
		</Show>
	);
}

function TierListMakerContent() {
	return (
		<Main bigger class={styles.container}>
			<TierListDndProvider
				renderOverlay={(itemId) => (
					<Show when={DragIds.parseItemId(itemId)}>
						{(item) => <ItemDragPreview item={item()} />}
					</Show>
				)}
			>
				<div class={styles.workspace}>
					<ListPane />
					<PoolPane />
				</div>
			</TierListDndProvider>
		</Main>
	);
}

/** Everything about the picture: the tiers and what the export shows. */
function ListPane() {
	const { t } = useTranslation(["tier-list-maker"]);
	const { params, setParams, handleAddTier, handleReset } = useTierListState();
	const dnd = useTierListDnd();
	let tierListElement!: HTMLDivElement;

	onSettled(() => dnd.registerTierList(tierListElement));

	return (
		<section class={styles.listPane}>
			<div class={styles.toolbar}>
				<TierListExportDialog />
				<SendouSwitch
					isSelected={params.showTierHeaders}
					onChange={(isSelected) =>
						setParams((draft) => {
							draft.showTierHeaders = isSelected;
						})
					}
				>
					{t("tier-list-maker:showTierHeaders")}
				</SendouSwitch>
				<div class={styles.reset}>
					<ResetPopover handleReset={handleReset} />
				</div>
			</div>

			<div ref={tierListElement} class={styles.tierList}>
				<For each={params.state.tiers}>{(tier) => <TierRow tier={tier} />}</For>
				<button type="button" class={styles.addTier} onClick={handleAddTier}>
					<Plus class={styles.addTierIcon} />
					{t("tier-list-maker:addTier")}
				</button>
			</div>
		</section>
	);
}

function TierListExportDialog() {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const user = useUser();
	const { params, setParams } = useTierListState();
	const [showUsername, setShowUsername] = createSignal(true);

	return (
		<ImageExportDialog
			trigger={
				<SendouButton size="small" icon={<HardDriveDownload />}>
					{t("common:imageExport.export")}
				</SendouButton>
			}
			heading={t("common:imageExport.export")}
			filename="tier-list"
			qrCodePath={tierListMakerSearchParams.href(TIER_LIST_MAKER_URL, {
				state: params.state,
				title: params.title,
				showTierHeaders: params.showTierHeaders,
			})}
			settings={
				<>
					<input
						type="text"
						value={params.title}
						onInput={(e) => {
							const title = e.currentTarget.value;
							setParams((draft) => {
								draft.title = title;
							});
						}}
						placeholder={t("tier-list-maker:title")}
						aria-label={t("tier-list-maker:title")}
					/>
					{user() ? (
						<SendouSwitch
							isSelected={showUsername()}
							onChange={setShowUsername}
						>
							{t("tier-list-maker:showUsername")}
						</SendouSwitch>
					) : null}
				</>
			}
		>
			<TierListGraphic
				title={params.title}
				author={showUsername() ? user() : undefined}
				tiers={params.state.tiers.map((tier) => ({
					...tier,
					items: params.state.itemsIn(tier.id),
				}))}
				showTierHeaders={params.showTierHeaders}
			/>
		</ImageExportDialog>
	);
}

function ResetPopover(props: { handleReset: () => void }) {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const [isOpen, setIsOpen] = createSignal(false);

	return (
		<SendouPopover
			isOpen={isOpen()}
			onOpenChange={setIsOpen}
			trigger={
				<SendouButton
					size="small"
					icon={<RefreshCcw />}
					variant="minimal-destructive"
				>
					<span class={styles.resetText}>{t("common:actions.reset")}</span>
				</SendouButton>
			}
		>
			<div class="stack sm items-center">
				<div>{t("tier-list-maker:resetConfirmation")}</div>
				<div class="stack horizontal sm">
					<SendouButton
						size="miniscule"
						variant="destructive"
						onClick={() => {
							props.handleReset();
							setIsOpen(false);
						}}
					>
						{t("common:actions.reset")}
					</SendouButton>
				</div>
			</div>
		</SendouPopover>
	);
}
