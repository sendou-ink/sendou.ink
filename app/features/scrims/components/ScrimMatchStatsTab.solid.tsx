// twin-of: ScrimMatchStatsTab.tsx@e090f50c073a
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSwitch } from "~/components/elements/Switch";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { ModeImage, StageImage } from "~/components/Image";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { Table } from "~/components/Table";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { useLoaderData } from "~/glue/matches";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import * as ScrimMapByMap from "../core/ScrimMapByMap";
import type { loader } from "../loaders/scrims.$id.server";
import styles from "./ScrimMatchStatsTab.module.css";

type View = "MODE" | "STAGE" | "BOTH";

const VIEW_OPTIONS: View[] = ["MODE", "STAGE", "BOTH"];

interface StatsRow {
	key: string;
	/** Rendered where the row is shown, so the row can be sorted without creating elements. */
	label: () => JSX.Element;
	wins: number;
	losses: number;
}

export function ScrimMatchStatsTab() {
	const { t } = useTranslation(["scrims", "game-misc"]);
	const data = useLoaderData<typeof loader>();

	const viewerSide = () => data.mapByMap?.viewerSide;
	const maps = () => data.mapByMap?.maps ?? [];
	const ownPool = createMemo(() =>
		data.mapByMap?.ownPool ? new MapPool(data.mapByMap.ownPool) : null,
	);

	const [view, setView] = createSignal<View>("BOTH");
	const hasOwnPool = createMemo(() => Boolean(data.mapByMap?.ownPool));
	const [restrictToPool, setRestrictToPool] = createSeededSignal(() =>
		hasOwnPool(),
	);

	const stats = createMemo(() => {
		const side = viewerSide();
		if (!side) return null;

		const pool = ownPool();
		return ScrimMapByMap.stats(maps(), side, {
			restrictToPool: restrictToPool() && pool ? pool : undefined,
		});
	});

	return (
		<SendouTabPanel id={TAB_KEYS.STATS}>
			<Show
				when={maps().length > 0 ? stats() : null}
				fallback={
					<div class={styles.empty}>{t("scrims:mapByMap.stats.empty")}</div>
				}
			>
				{(shownStats) => (
					<div class={styles.root} data-testid="scrim-stats-root">
						<div class={styles.controls}>
							<SendouChipRadioGroup>
								<For each={VIEW_OPTIONS}>
									{(option) => (
										<SendouChipRadio
											name="scrim-stats-view"
											value={option}
											checked={view() === option}
											onChange={(value) => setView(value as View)}
										>
											{t(`scrims:mapByMap.stats.view.${option}` as const)}
										</SendouChipRadio>
									)}
								</For>
							</SendouChipRadioGroup>
							{hasOwnPool() ? (
								<label class={styles.toggleRow}>
									<SendouSwitch
										isSelected={restrictToPool()}
										onChange={setRestrictToPool}
									/>
									{t("scrims:mapByMap.stats.restrictToPool")}
								</label>
							) : null}
						</div>

						{view() === "MODE" ? (
							<StatsTable
								rows={shownStats().byMode.map((r) => ({
									key: r.key,
									label: () => (
										<span class={styles.stageModeLabel}>
											<ModeImage mode={r.key as ModeShort} size={20} />
											{t(`game-misc:MODE_LONG_${r.key as "SZ"}` as const, {
												defaultValue: r.key,
											})}
										</span>
									),
									wins: r.wins,
									losses: r.losses,
								}))}
							/>
						) : null}

						{view() === "STAGE" ? (
							<StatsTable
								rows={shownStats().byStage.map((r) => {
									const stageId = Number(r.key);
									return {
										key: r.key,
										label: () => (
											<span class={styles.stageModeLabel}>
												<StageImage
													stageId={stageId as StageId}
													width={36}
													class={styles.stageImage}
												/>
												{t(`game-misc:STAGE_${stageId}` as const, {
													defaultValue: r.key,
												})}
											</span>
										),
										wins: r.wins,
										losses: r.losses,
									};
								})}
							/>
						) : null}

						{view() === "BOTH" ? (
							<StatsTable
								rows={shownStats().byStageMode.map((r) => {
									const [stageId, mode] = r.key.split("-");
									return {
										key: r.key,
										label: () => (
											<span class={styles.stageModeLabel}>
												<ModeImage mode={mode as ModeShort} size={20} />
												<StageImage
													stageId={Number(stageId) as StageId}
													width={36}
													class={styles.stageImage}
												/>
												{t(`game-misc:STAGE_${Number(stageId)}` as const, {
													defaultValue: stageId,
												})}
											</span>
										),
										wins: r.wins,
										losses: r.losses,
									};
								})}
							/>
						) : null}
					</div>
				)}
			</Show>
		</SendouTabPanel>
	);
}

function StatsTable(props: { rows: Array<StatsRow> }) {
	const { t } = useTranslation(["scrims"]);

	const sortedRows = () =>
		[...props.rows]
			.map((row) => ({ ...row, winRate: row.wins / (row.wins + row.losses) }))
			.sort((a, b) => {
				if (b.winRate !== a.winRate) return b.winRate - a.winRate;
				return b.wins + b.losses - (a.wins + a.losses);
			});

	return (
		<Show
			when={props.rows.length > 0}
			fallback={
				<div class={styles.empty}>{t("scrims:mapByMap.stats.empty")}</div>
			}
		>
			<Table>
				<thead>
					<tr>
						<th>{t("scrims:mapByMap.stats.col.label")}</th>
						<th class={styles.cellNum}>
							{t("scrims:mapByMap.stats.col.wins")}
						</th>
						<th class={styles.cellNum}>
							{t("scrims:mapByMap.stats.col.losses")}
						</th>
						<th class={styles.cellNum}>
							{t("scrims:mapByMap.stats.col.winPct")}
						</th>
					</tr>
				</thead>
				<tbody>
					<For each={sortedRows()} keyed={(row) => row.key}>
						{(row) => (
							<tr>
								<td class={styles.labelCell}>{row().label()}</td>
								<td class={styles.cellNum}>{row().wins}</td>
								<td class={styles.cellNum}>{row().losses}</td>
								<td class={styles.cellNum}>
									{Math.round(row().winRate * 100)}%
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</Table>
		</Show>
	);
}
