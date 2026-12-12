// twin-of: maps.tsx@e12d460523bd

import { createSignal, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouSwitch } from "~/components/elements/Switch";
import { Check, Clipboard } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { MapPoolPicker, useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { MapPoolStages } from "~/components/MapPoolStages";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { ModeWithStage } from "~/modules/in-game-lists/types";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { invariant } from "~/utils/invariant";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ipLabsMaps, MAPS_URL, navIconUrl } from "~/utils/urls";
import * as MapList from "../core/MapList";
import { MapPool } from "../core/map-pool";
import { mapListGeneratorSearchParams } from "../map-list-generator-search-params";

import styles from "./maps.module.css";

const AMOUNT_OF_MAPS_IN_MAP_LIST = stageIds.length * 2;

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Map List Generator",
		ogTitle: "Splatoon 3 map list generator",
		description:
			"Generate a map list based on maps you choose or a tournament's map pool.",
		image: ogPageImage("maps"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "game-misc",
	breadcrumb: () => ({
		imgPath: navIconUrl("maps"),
		href: MAPS_URL,
		type: "IMAGE",
	}),
};

export default function MapListPage() {
	const { t } = useTranslation(["common"]);
	const { mapPool, handleMapPoolChange, readonly } =
		useSearchParamPersistedMapPool();
	const quickFill = useMapPoolQuickFill();

	return (
		<Main class={`${styles.container} stack lg`}>
			{readonly() ? (
				<MapPoolStages mapPool={mapPool()} />
			) : (
				<MapPoolPicker
					mapPool={mapPool()}
					onChange={handleMapPoolChange}
					quickFill={quickFill()}
					aria-label={t("common:maps.mapPool")}
				/>
			)}
			<a
				href={ipLabsMaps(mapPool().serialized)}
				target="_blank"
				rel="noreferrer"
				class={styles.tournamentMapListLink}
			>
				{t("common:maps.tournamentMaplist")}
			</a>
			<MapListCreator mapPool={mapPool()} />
		</Main>
	);
}

/** The map pool seeded from the `pool` search param, its changes written back to it. `mapPool` and `readonly` are accessors. */
export function useSearchParamPersistedMapPool() {
	const [params, setParams] = useSearchParamsTyped(
		mapListGeneratorSearchParams,
	);

	const [mapPool, setMapPool] = createSeededSignal(
		() => new MapPool(params().pool),
	);

	const handleMapPoolChange = (newMapPool: MapPool) => {
		setMapPool(newMapPool);
		setParams({ pool: newMapPool.serialized });
	};

	return {
		mapPool,
		readonly: () => params().readonly,
		handleMapPoolChange,
	};
}

function MapListCreator(props: { mapPool: MapPool }) {
	const { t } = useTranslation(["game-misc", "common"]);
	const [mapList, setMapList] = createSignal<ModeWithStage[]>();
	const [szEveryOther, setSzEveryOther] = createSignal(false);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const handleCreateMaplist = () => {
		const generator = MapList.generate({ mapPool: props.mapPool });
		generator.next();

		const list = generator.next({
			amount: AMOUNT_OF_MAPS_IN_MAP_LIST,
			pattern: szEveryOther()
				? Math.random() > 0.5
					? "SZ*"
					: "*SZ"
				: undefined,
		}).value;

		invariant(list);

		setMapList(list);
	};

	const disabled = () =>
		props.mapPool.isEmpty() || (szEveryOther() && !props.mapPool.hasMode("SZ"));

	return (
		<div class={styles.mapListCreator}>
			<div class={styles.toggleContainer}>
				<Label>{t("common:maps.halfSz")}</Label>
				<SendouSwitch isSelected={szEveryOther()} onChange={setSzEveryOther} />
			</div>
			<SendouButton onClick={handleCreateMaplist} isDisabled={disabled()}>
				{t("common:maps.createMapList")}
			</SendouButton>
			{mapList() ? (
				<>
					<ol class={styles.mapList}>
						<For each={mapList()}>
							{(item) => (
								<li class={styles.mapListItem}>
									<abbr
										class={styles.modeAbbr}
										title={t(`game-misc:MODE_LONG_${item.mode}`)}
									>
										{t(`common:modes.short.${item.mode}`)}
									</abbr>{" "}
									<span>{t(`game-misc:STAGE_${item.stageId}`)}</span>
								</li>
							)}
						</For>
					</ol>
					<SendouButton
						size="small"
						variant="outlined"
						icon={copySuccess() ? <Check /> : <Clipboard />}
						onClick={() =>
							copyToClipboard(
								mapList()!
									.map(
										({ mode, stageId }, i) =>
											`${i + 1}) ${t(`common:modes.short.${mode}`)} ${t(
												`game-misc:STAGE_${stageId}`,
											)}`,
									)
									.join("\n"),
							)
						}
					>
						{t("common:actions.copyToClipboard")}
					</SendouButton>
				</>
			) : null}
		</div>
	);
}
