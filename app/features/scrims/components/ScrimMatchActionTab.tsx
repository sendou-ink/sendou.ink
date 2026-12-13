import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { MapPin, Repeat, Undo2 } from "~/components/icons/lucide";
import { MatchActionTab } from "~/components/match-page/MatchActionTab";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { useUser } from "~/features/auth/core/user";
import { useLoaderData } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Scrim from "../core/Scrim";
import * as ScrimMapByMap from "../core/ScrimMapByMap";
import type { loader } from "../loaders/scrims.$id.server";
import { scrimIdActionSchema } from "../scrims-schemas";
import type { ScrimSide } from "../scrims-types";
import { PickMapDialog } from "./PickMapDialog";
import { ScrimMapListManager } from "./ScrimMapListManager";
import styles from "./ScrimMatchActionTab.module.css";

const ALPHA_TEAM_ID = 1;
const BRAVO_TEAM_ID = 2;

type CurrentMap = NonNullable<
	ReturnType<typeof useLoaderData<typeof loader>>["mapByMap"]["currentMap"]
>;

export function ScrimMatchActionTab() {
	const data = useLoaderData<typeof loader>();
	const user = useUser();

	const viewerSide = () => {
		const viewer = user();
		return viewer ? Scrim.sideOfUser(data.post, viewer.id) : null;
	};

	return (
		<Show when={!data.mapByMap.locked}>
			<Show when={viewerSide()} fallback={<NotParticipantSection />}>
				{(side) => (
					<Show
						when={data.mapByMap.currentMap}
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
	const data = useLoaderData<typeof loader>();
	const reportMap = useActionSubmit(scrimIdActionSchema);

	const acceptedRequest = () => data.post.requests.find((r) => r.isAccepted)!;

	const alphaName = () =>
		data.post.team ? Scrim.sideDisplayName(data.post) : t("q:match.groupAlpha");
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
					isSubmitting={reportMap.state() !== "idle"}
					onSubmit={({ winnerId }) => {
						reportMap.submit("REPORT_MAP", {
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
	const data = useLoaderData<typeof loader>();
	const undoMap = useActionSubmit(scrimIdActionSchema);
	const replayMap = useActionSubmit(scrimIdActionSchema);

	const maps = () => data.mapByMap?.maps ?? [];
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
				isPending={undoMap.state() !== "idle"}
				isDisabled={!undoAllowed()}
				onClick={() => {
					const latestMap = latest();
					if (!latestMap) return;
					undoMap.submit("UNDO_MAP", { mapId: latestMap.id });
				}}
			>
				{t("scrims:mapByMap.undo")}
			</SendouButton>
			<SendouButton
				testId="replay-map-button"
				variant="minimal"
				size="miniscule"
				icon={<Repeat size={16} />}
				isPending={replayMap.state() !== "idle"}
				isDisabled={!replayAllowed()}
				onClick={() => {
					replayMap.submit("REPLAY_MAP", { mapId: props.currentMap.id });
				}}
			>
				{t("scrims:mapByMap.replay")}
			</SendouButton>
			<Show when={pickDialogKey()} keyed>
				{(_pickDialogKey) => (
					<PickMapDialog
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
