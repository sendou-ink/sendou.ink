import { createMemo, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Map as MapIcon, Trash2 } from "~/components/icons/lucide";
import { SecondaryAction } from "~/components/match-page/SecondaryAction";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/scrim-match-mutations";
import { useScrimMapByMap, useScrimMatch } from "../scrims-hooks";
import type { ScrimSide } from "../scrims-types";
import { ScrimMapListForm } from "./ScrimMapListForm";
import styles from "./ScrimMapListManager.module.css";

interface Props {
	viewerSide: ScrimSide;
	standalone?: boolean;
}

const SIDES: ScrimSide[] = ["ALPHA", "BRAVO"];

export function ScrimMapListManager(props: Props) {
	const { t } = useTranslation(["scrims"]);
	const mapByMap = useScrimMapByMap();
	const hasOwnList = createMemo(() =>
		mapByMap().mapLists.some((l) => l.side === props.viewerSide),
	);
	// seeded once like React's useState initializer: submitting the own list keeps it open
	const [isOpen, setIsOpen] = createSeededSignal(() => !hasOwnList());

	return (
		<SecondaryAction
			isOpen={isOpen()}
			onOpenChange={setIsOpen}
			collapsedLabel={t("scrims:mapByMap.manageMapLists")}
			collapsedIcon={<MapIcon size={16} />}
			standalone={props.standalone}
		>
			<div class={styles.root}>
				{hasOwnList() ? null : <ScrimMapListForm />}
				<MapListsSummary viewerSide={props.viewerSide} />
			</div>
		</SecondaryAction>
	);
}

function MapListsSummary(props: { viewerSide: ScrimSide }) {
	const { t } = useTranslation(["scrims", "q"]);
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();

	return (
		<div class={styles.mapListsSummary}>
			<For each={SIDES}>
				{(side) => (
					<div class={styles.mapListRow} data-testid={`map-list-row-${side}`}>
						<div class={styles.mapListRowHeader}>
							{side === "ALPHA"
								? t("q:match.sides.alpha")
								: t("q:match.sides.bravo")}
						</div>
						<div class={styles.mapListBody}>
							<Show
								when={mapByMap().mapLists.find((l) => l.side === side)}
								fallback={
									<span class={styles.mapListRowMissing}>
										{t("scrims:mapByMap.noListYet")}
									</span>
								}
							>
								{(list) => (
									<>
										<MapListDisplay
											tournament={list().tournament}
											mapCount={list().mapList.length}
										/>
										{side === props.viewerSide ? (
											<RemoveOwnListButton scrimPostId={scrim().post.id} />
										) : null}
									</>
								)}
							</Show>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function RemoveOwnListButton(props: { scrimPostId: number }) {
	const { t } = useTranslation(["scrims", "common"]);
	const removeMapList = useMutation(mutations.removeMapList);

	return (
		<FormWithConfirm
			onConfirm={() => void removeMapList(props.scrimPostId)}
			dialogHeading={t("scrims:mapByMap.removeListConfirm")}
			submitButtonText={t("common:actions.remove")}
			submitButtonTestId="remove-list-button"
		>
			<SendouButton
				variant="minimal-destructive"
				size="miniscule"
				icon={<Trash2 size={16} />}
				aria-label={t("scrims:mapByMap.removeList")}
				isPending={removeMapList.pending()}
			/>
		</FormWithConfirm>
	);
}

function MapListDisplay(props: {
	tournament: { id: number; name: string } | undefined;
	mapCount: number;
}) {
	const { t } = useTranslation(["scrims"]);

	return (
		<Show
			when={props.tournament}
			fallback={
				<span>{t("scrims:mapByMap.poolList", { count: props.mapCount })}</span>
			}
		>
			{(tournament) => <span>{tournament().name}</span>}
		</Show>
	);
}
