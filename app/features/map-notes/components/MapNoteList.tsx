import clsx from "clsx";
import { ExternalLink, Globe, Pause, Play, Trash2, Users } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { LinkButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { Spinner } from "~/components/elements/Spinner";
import { ModeImage, WeaponImage } from "~/components/Image";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import * as PlanPlayback from "~/features/map-planner/core/PlanPlayback";
import type { StageId } from "~/modules/in-game-lists/types";
import { mapNotesActionSchema } from "../map-notes-schemas";
import { MAP_NOTES_URL, mapNotesPath } from "../map-notes-urls";
import type { MapNotesLoaderData } from "../routes/map-notes";
import styles from "./MapNoteList.module.css";

const PREVIEW_MAX_LENGTH = 240;

type MapNote = MapNotesLoaderData["notes"][number];
type MapNoteTab = MapNote["tabs"][number];
type PlaybackSpot = Pick<
	ReturnType<PlanPlayback.PlanPlayback["getState"]>,
	"tabIndex" | "isPlaying"
>;

/**
 * The notes of a stage in any mode the logged in user sees (their own and their teams'), loaded when shown. A note plays its tabs on the map one
 * after another beside a preview of each one's text, until a tab is picked to be read in full.
 */
export function MapNoteList({ stageId }: { stageId: StageId }) {
	const fetcher = useFetcher<MapNotesLoaderData>();
	const path = mapNotesPath(stageId);

	React.useEffect(() => {
		fetcher.load(path);
	}, [fetcher.load, path]);

	return (
		<div className={styles.notes} aria-busy={!fetcher.data}>
			{fetcher.data ? (
				fetcher.data.notes.map((note) => <Note key={note.id} note={note} />)
			) : (
				<div
					className={styles.loading}
					role="status"
					aria-label="Loading notes"
					data-testid="map-notes-loading"
				>
					<Spinner className={styles.spinner} />
				</div>
			)}
		</div>
	);
}

function Note({ note }: { note: MapNote }) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const isOwn = note.author.id === user?.id;
	const [playback] = React.useState(() =>
		PlanPlayback.create({ tabCount: note.tabs.length }),
	);
	const [plans] = React.useState(() => note.tabs.map((tab) => tab.plan));
	const { tabIndex, isPlaying } = React.useSyncExternalStore(
		playback.subscribe,
		playback.getState,
		playback.getState,
	);
	const [enlargedFrom, setEnlargedFrom] = React.useState<PlaybackSpot | null>(
		null,
	);
	const [onlyTab] = note.tabs;
	const hasManyTabs = note.tabs.length > 1;

	return (
		<article className={styles.note} data-testid="map-note">
			<div className={styles.figure}>
				<NoteBoard
					plans={plans}
					playback={playback}
					onEnlarge={() => setEnlargedFrom(playback.getState())}
				/>
				{enlargedFrom ? (
					<NoteLightbox
						plans={plans}
						from={enlargedFrom}
						onClose={(spot) => {
							setEnlargedFrom(null);
							goOnFrom(playback, spot);
						}}
					/>
				) : null}
				<div className={styles.controls}>
					{hasManyTabs ? (
						<PlayButton playback={playback} tabCount={note.tabs.length} />
					) : null}
					{isOwn ? (
						<ActionButton
							schema={mapNotesActionSchema}
							action="DELETE_NOTE"
							fields={{ noteId: note.id }}
							formAction={MAP_NOTES_URL}
							variant="minimal-destructive"
							size="small"
							icon={<Trash2 />}
							className={styles.delete}
							testId="map-note-delete-button"
							confirm={{
								dialogHeading: t("common:mapNotes.deleteConfirm"),
								submitButtonText: t("common:actions.delete"),
								submitButtonVariant: "destructive",
							}}
						>
							{t("common:actions.delete")}
						</ActionButton>
					) : null}
				</div>
			</div>
			<div className={styles.body}>
				<NoteSharing note={note} isOwn={isOwn} />
				{hasManyTabs ? (
					<ol className={styles.steps}>
						{note.tabs.map((tab, index) => {
							const isOpen = index === tabIndex && !isPlaying;

							return (
								<NoteStep
									key={tab.id}
									tab={tab}
									number={index + 1}
									isOpen={isOpen}
									onPress={() =>
										isOpen ? playback.play() : playback.hold(index)
									}
								/>
							);
						})}
					</ol>
				) : onlyTab ? (
					<>
						<div className={styles.header}>
							<ModeImage
								mode={onlyTab.mode}
								size={20}
								containerClassName={styles.modeIcon}
							/>
							{onlyTab.title ? (
								<h3 className={styles.title}>{onlyTab.title}</h3>
							) : null}
						</div>
						<TabContent tab={onlyTab} />
					</>
				) : null}
			</div>
		</article>
	);
}

/** Who wrote the note when it isn't the viewer and who it is shared with, nothing for the viewer's private note. */
function NoteSharing({ note, isOwn }: { note: MapNote; isOwn: boolean }) {
	const { t } = useTranslation(["common"]);

	if (isOwn && note.visibility === "PRIVATE") return null;

	return (
		<div className={styles.sharing} data-testid="map-note-sharing">
			{isOwn ? null : <UserLink user={note.author} size="xxs" />}
			{note.visibility === "TEAM" && note.teamName ? (
				<span className={styles.audience}>
					<Users />
					{note.teamName}
				</span>
			) : note.visibility === "PUBLIC" ? (
				<span className={styles.audience}>
					<Globe />
					{t("common:mapNotes.visibility.public")}
				</span>
			) : null}
		</div>
	);
}

/** One tab of a note: its name and a preview of its text, or all of it while the tab is the one held on the map. */
function NoteStep({
	tab,
	number,
	isOpen,
	onPress,
}: {
	tab: MapNoteTab;
	/** Its place among the note's tabs shown, from 1. */
	number: number;
	isOpen: boolean;
	onPress: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const preview = isOpen ? null : tab.text?.slice(0, PREVIEW_MAX_LENGTH);
	const name =
		tab.title ?? (preview ? null : t("common:tabNumbered", { number }));

	return (
		<li
			className={styles.step}
			data-open={isOpen}
			data-testid={`map-note-tab-${number}`}
		>
			<button
				type="button"
				className={styles.stepButton}
				aria-expanded={isOpen}
				onClick={onPress}
			>
				<span className={styles.stepNumber}>{number}</span>
				<ModeImage
					mode={tab.mode}
					size={20}
					containerClassName={styles.modeIcon}
				/>
				<span className={styles.stepSummary}>
					{name ? <span className={styles.stepName}>{name}</span> : null}
					{preview ? (
						<span className={styles.stepPreview}>{preview}</span>
					) : null}
				</span>
			</button>
			{isOpen && hasContent(tab) ? (
				<div className={styles.stepContent}>
					<TabContent tab={tab} />
				</div>
			) : null}
		</li>
	);
}

function TabContent({ tab }: { tab: MapNoteTab }) {
	return (
		<>
			{hasWeapons(tab) ? (
				<div className={styles.weapons}>
					{tab.weapons.map((team, teamIndex) => (
						<div key={teamIndex} className={styles.team}>
							{team.map((weaponSplId, slot) => (
								<WeaponImage
									key={slot}
									weaponSplId={weaponSplId}
									variant="badge"
									size={28}
								/>
							))}
						</div>
					))}
				</div>
			) : null}
			{tab.text ? <p className={styles.text}>{tab.text}</p> : null}
		</>
	);
}

function PlayButton({
	playback,
	tabCount,
}: {
	playback: PlanPlayback.PlanPlayback;
	tabCount: number;
}) {
	const { tabIndex, isPlaying } = React.useSyncExternalStore(
		playback.subscribe,
		playback.getState,
		playback.getState,
	);

	return (
		<button
			type="button"
			className={styles.player}
			aria-label={isPlaying ? "Pause" : "Play"}
			onClick={() => (isPlaying ? playback.hold(tabIndex) : playback.play())}
			data-testid="map-note-play-button"
		>
			{isPlaying ? <Pause /> : <Play />}
			<span>
				{tabIndex + 1} / {tabCount}
			</span>
		</button>
	);
}

/**
 * The note's map as big as the screen allows, playing on from where the small one was and
 * handing back where it got to when closed, with a link opening the note in the planner.
 */
function NoteLightbox({
	plans,
	from,
	onClose,
}: {
	plans: string[];
	from: PlaybackSpot;
	onClose: (spot: PlaybackSpot) => void;
}) {
	const { t } = useTranslation(["common"]);
	const dialogRef = React.useRef<HTMLDialogElement>(null);
	const [playback] = React.useState(() => {
		const created = PlanPlayback.create({ tabCount: plans.length });
		goOnFrom(created, from);
		return created;
	});
	const plannerPath = usePlannerPath(plans);

	const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
		if ((event.target as HTMLElement).closest("a, button")) return;

		dialogRef.current?.close();
	};

	return (
		<SendouModal
			ref={dialogRef}
			className={styles.lightbox}
			blurredBackdrop
			onClose={() => onClose(playback.getState())}
			aria-label="Map note"
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: click-anywhere to close, Escape is handled by the dialog */}
			<div
				className={styles.lightboxBody}
				onClick={handleClick}
				data-testid="map-note-lightbox"
			>
				<NoteBoard
					plans={plans}
					playback={playback}
					className={styles.boardLarge}
				/>
				<div className={styles.lightboxControls}>
					{plans.length > 1 ? (
						<PlayButton playback={playback} tabCount={plans.length} />
					) : null}
					{plannerPath ? (
						<LinkButton
							to={plannerPath}
							isExternal
							size="small"
							icon={<ExternalLink />}
							testId="map-note-planner-link"
						>
							{t("common:mapNotes.openInPlanner")}
						</LinkButton>
					) : null}
				</div>
			</div>
		</SendouModal>
	);
}

/** The note's plan on the planner's canvas, which is loaded only once a note is shown. */
function NoteBoard({
	plans,
	playback,
	onEnlarge,
	className,
}: {
	plans: string[];
	playback: PlanPlayback.PlanPlayback;
	onEnlarge?: () => void;
	className?: string;
}) {
	const containerRef = React.useRef<HTMLDivElement>(null);
	const [hasFailed, setHasFailed] = React.useState(false);

	React.useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		let isCancelled = false;
		let viewer: { destroy: () => void } | null = null;
		import("~/features/map-planner/canvas/PlanViewer")
			.then((PlanViewer) => {
				if (isCancelled) return;

				viewer = PlanViewer.create({ container, plans, playback });
			})
			.catch(() => {
				if (!isCancelled) setHasFailed(true);
			});

		return () => {
			isCancelled = true;
			viewer?.destroy();
		};
	}, [plans, playback]);

	return (
		<div className={clsx(styles.board, className)}>
			<div ref={containerRef} className={styles.canvas} />
			{hasFailed ? (
				<p className={styles.boardError}>
					The plan couldn't be drawn, reload the page and try again
				</p>
			) : onEnlarge ? (
				<button
					type="button"
					className={styles.enlarge}
					aria-label="Enlarge map"
					onClick={onEnlarge}
					data-testid="map-note-enlarge-button"
				/>
			) : null}
		</div>
	);
}

/** The link opening the plans in the planner, its code loaded only once needed. `null` until then and for plans too big for a link. */
function usePlannerPath(plans: string[]) {
	const [path, setPath] = React.useState<string | null>(null);

	React.useEffect(() => {
		let isCancelled = false;
		plannerPathOf(plans)
			.then((loadedPath) => {
				if (!isCancelled) setPath(loadedPath);
			})
			.catch(() => {});

		return () => {
			isCancelled = true;
		};
	}, [plans]);

	return path;
}

async function plannerPathOf(plans: string[]) {
	const MapNote = await import("../core/MapNote");
	const { planLinkPath } = await import("~/features/map-planner/plans-urls");
	const plan = MapNote.planOf(plans);

	return plan ? planLinkPath(plan) : null;
}

function goOnFrom(playback: PlanPlayback.PlanPlayback, spot: PlaybackSpot) {
	playback.hold(spot.tabIndex);
	if (spot.isPlaying) playback.play();
}

function hasWeapons(tab: MapNoteTab) {
	return tab.weapons.some((team) => team.length > 0);
}

function hasContent(tab: MapNoteTab) {
	return hasWeapons(tab) || Boolean(tab.text);
}
