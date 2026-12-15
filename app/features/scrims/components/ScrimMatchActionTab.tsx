import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { MapPin, Repeat, Undo2 } from "~/components/icons/lucide";
import { MatchActionTab } from "~/components/match-page/MatchActionTab";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { useUser } from "~/features/auth/core/user";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/scrim-match-mutations";
import type { ScrimMapByMapData } from "../api/scrim-match-queries";
import * as Scrim from "../core/Scrim";
import * as ScrimMapByMap from "../core/ScrimMapByMap";
import { useScrimMapByMap, useScrimMatch } from "../scrims-hooks";
import type { ScrimSide } from "../scrims-types";
import { PickMapDialog } from "./PickMapDialog";
import { ScrimMapListManager } from "./ScrimMapListManager";
import styles from "./ScrimMatchActionTab.module.css";

const ALPHA_TEAM_ID = 1;
const BRAVO_TEAM_ID = 2;

type CurrentMap = NonNullable<ScrimMapByMapData["currentMap"]>;

export function ScrimMatchActionTab() {
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();
	const user = useUser();

	const viewerSide = () => {
		const viewer = user();
		return viewer ? Scrim.sideOfUser(scrim().post, viewer.id) : null;
	};

	return (
		<Show when={!mapByMap().locked}>
			<Show when={viewerSide()} fallback={<NotParticipantSection />}>
				{(side) => (
					<Show
						when={mapByMap().currentMap}
						fallback={
							<SendouTabPanel id={TAB_KEYS.ACTION}>
								<ScrimMapListManager viewerSide={side()} standalone />
							</SendouTabPanel>
						}
					>
						{(currentMap) => (
							<ReportMapSection viewerSide={side()} map={currentMap()} />
						)}
					</Show>
				)}
			</Show>
		</Show>
	);
}

function NotParticipantSection() {
	const { t } = useTranslation(["scrims"]);
	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<div class={styles.locked}>
				{t("scrims:mapByMap.nonParticipantNotice")}
			</div>
		</SendouTabPanel>
	);
}

function ReportMapSection(props: { viewerSide: ScrimSide; map: CurrentMap }) {
	const { t } = useTranslation(["q"]);
	const scrim = useScrimMatch();
	const reportMap = useMutation(mutations.reportMap);

	const acceptedRequest = () =>
		scrim().post.requests.find((r) => r.isAccepted)!;

	const alphaName = () =>
		scrim().post.team
			? Scrim.sideDisplayName(scrim().post)
			: t("q:match.groupAlpha");
	const bravoName = () =>
		acceptedRequest().team
			? Scrim.sideDisplayName(acceptedRequest())
			: t("q:match.groupBravo");

	return (
		<Show when={props.map.id} keyed>
			{(mapId) => (
				<MatchActionTab
					teams={[
						{ id: ALPHA_TEAM_ID, name: alphaName() },
						{ id: BRAVO_TEAM_ID, name: bravoName() },
					]}
					ownTeamId={
						props.viewerSide === "ALPHA" ? ALPHA_TEAM_ID : BRAVO_TEAM_ID
					}
					stageId={props.map.stageId}
					mode={props.map.mode}
					withKo={false}
					isSubmitting={reportMap.pending()}
					onSubmit={({ winnerId }) => {
						void reportMap({
							scrimPostId: scrim().post.id,
							mapId,
							winnerSide: winnerId === ALPHA_TEAM_ID ? "ALPHA" : "BRAVO",
						});
					}}
					actionButtons={<MapActionButtons currentMap={props.map} />}
					secondaryAction={
						<ScrimMapListManager viewerSide={props.viewerSide} />
					}
				/>
			)}
		</Show>
	);
}

function MapActionButtons(props: { currentMap: CurrentMap }) {
	const { t } = useTranslation(["scrims"]);
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();
	const undoMap = useMutation(mutations.undoMap);
	const replayMap = useMutation(mutations.replayMap);

	const maps = () => mapByMap().maps;
	const latest = () => Scrim.lastReportedMap(maps());
	const undoAllowed = () => ScrimMapByMap.canUndo(latest(), maps());
	const replayAllowed = () => Boolean(latest());
	const pickDialogKey = () =>
		`${props.currentMap.id}-${props.currentMap.mode}-${props.currentMap.stageId}`;

	return (
		<>
			<SendouButton
				testId="undo-map-button"
				variant="minimal-destructive"
				size="miniscule"
				icon={<Undo2 size={16} />}
				isPending={undoMap.pending()}
				isDisabled={!undoAllowed()}
				onClick={() => {
					const latestMap = latest();
					if (!latestMap) return;
					void undoMap({ scrimPostId: scrim().post.id, mapId: latestMap.id });
				}}
			>
				{t("scrims:mapByMap.undo")}
			</SendouButton>
			<SendouButton
				testId="replay-map-button"
				variant="minimal"
				size="miniscule"
				icon={<Repeat size={16} />}
				isPending={replayMap.pending()}
				isDisabled={!replayAllowed()}
				onClick={() => {
					void replayMap({
						scrimPostId: scrim().post.id,
						mapId: props.currentMap.id,
					});
				}}
			>
				{t("scrims:mapByMap.replay")}
			</SendouButton>
			<Show when={pickDialogKey()} keyed>
				{(_pickDialogKey) => (
					<PickMapDialog
						scrimPostId={scrim().post.id}
						mapId={props.currentMap.id}
						heading={t("scrims:mapByMap.pickDialog.heading")}
						trigger={
							<SendouButton
								testId="pick-map-button"
								variant="minimal"
								size="miniscule"
								icon={<MapPin size={16} />}
							>
								{t("scrims:mapByMap.pick")}
							</SendouButton>
						}
					/>
				)}
			</Show>
		</>
	);
}
