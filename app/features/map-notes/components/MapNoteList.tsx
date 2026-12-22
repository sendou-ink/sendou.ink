import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Loading,
	Show,
} from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { Spinner } from "~/components/elements/Spinner";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { ModeImage, WeaponImage } from "~/components/Image";
import {
	ExternalLink,
	Globe,
	Pause,
	Play,
	Trash2,
	Users,
} from "~/components/icons/lucide";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import * as PlanPlayback from "~/features/map-planner/core/PlanPlayback";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { StageId } from "~/modules/in-game-lists/types";
import * as mutations from "../api/map-notes-mutations";
import * as queries from "../api/map-notes-queries";
import styles from "./MapNoteList.module.css";

const PREVIEW_MAX_LENGTH = 240;

type MapNote = Awaited<ReturnType<typeof queries.mapNotes>>[number];
type MapNoteTab = MapNote["tabs"][number];
type PlaybackSpot = Pick<
	ReturnType<PlanPlayback.PlanPlayback["getState"]>,
	"tabIndex" | "isPlaying"
>;

/**
 * The notes of a stage in any mode the logged in user sees (their own and their teams'), loaded when shown. A note plays its tabs on the map one
 * after another beside a preview of each one's text, until a tab is picked to be read in full.
 */
export function MapNoteList(props: {
	stageId: StageId;
	onDeleted?: () => void;
}) {
	const notes = createMemo(() => queries.mapNotes(props.stageId));
	// created here, as a deleted note's row unmounts once the list has been refreshed
	const deleteNote = useMutation(mutations.deleteMapNote);

	return (
		<div class={styles.notes}>
			<Loading
				fallback={
					<div
						class={styles.loading}
						role="status"
						aria-label="Loading notes"
						data-testid="map-notes-loading"
					>
						<Spinner class={styles.spinner} />
					</div>
				}
			>
				<For each={notes()} keyed={(note) => note.id}>
					{(note) => (
						<Note
							note={note()}
							onDelete={async () => {
								await deleteNote(note().id);
								props.onDeleted?.();
							}}
						/>
					)}
				</For>
			</Loading>
		</div>
	);
}

function Note(props: { note: MapNote; onDelete: () => Promise<unknown> }) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const isOwn = () => props.note.author.id === user()?.id;
	const tabCount = createMemo(() => props.note.tabs.length);
	const playback = createMemo(() =>
		PlanPlayback.create({ tabCount: tabCount() }),
	);
	const plans = createMemo(() => props.note.tabs.map((tab) => tab.plan), {
		equals: isSameList,
	});
	const [enlargedFrom, setEnlargedFrom] = createSignal<PlaybackSpot | null>(
		null,
	);
	const onlyTab = () => props.note.tabs[0];
	const hasManyTabs = () => props.note.tabs.length > 1;

	return (
		<article class={styles.note} data-testid="map-note">
			<div class={styles.figure}>
				<NoteBoard
					plans={plans()}
					playback={playback()}
					onEnlarge={() => setEnlargedFrom(playback().getState())}
				/>
				<Show when={enlargedFrom()} keyed>
					{(from) => (
						<NoteLightbox
							plans={plans()}
							from={from}
							onClose={(spot) => {
								setEnlargedFrom(null);
								goOnFrom(playback(), spot);
							}}
						/>
					)}
				</Show>
				<div class={styles.controls}>
					{hasManyTabs() ? (
						<PlayButton playback={playback()} tabCount={tabCount()} />
					) : null}
					{isOwn() ? (
						<FormWithConfirm
							dialogHeading={t("common:mapNotes.deleteConfirm")}
							submitButtonText={t("common:actions.delete")}
							submitButtonVariant="destructive"
							onConfirm={props.onDelete}
						>
							<SendouButton
								variant="minimal-destructive"
								size="small"
								icon={<Trash2 />}
								class={styles.delete}
								testId="map-note-delete-button"
							>
								{t("common:actions.delete")}
							</SendouButton>
						</FormWithConfirm>
					) : null}
				</div>
			</div>
			<div class={styles.body}>
				<NoteSharing note={props.note} isOwn={isOwn()} />
				{hasManyTabs() ? (
					<PlaybackSteps note={props.note} playback={playback()} />
				) : (
					<Show when={onlyTab()}>
						{(tab) => (
							<>
								<div class={styles.header}>
									<ModeImage
										mode={tab().mode}
										size={20}
										containerClassName={styles.modeIcon}
									/>
									{tab().title ? (
										<h3 class={styles.title}>{tab().title}</h3>
									) : null}
								</div>
								<TabContent tab={tab()} />
							</>
						)}
					</Show>
				)}
			</div>
		</article>
	);
}

/** The note's tabs, the one held on the map open. */
function PlaybackSteps(props: {
	note: MapNote;
	playback: PlanPlayback.PlanPlayback;
}) {
	const state = usePlaybackState(() => props.playback);

	return (
		<ol class={styles.steps}>
			<For each={props.note.tabs} keyed={(tab) => tab.id}>
				{(tab, index) => {
					const isOpen = () =>
						index() === state().tabIndex && !state().isPlaying;

					return (
						<NoteStep
							tab={tab()}
							number={index() + 1}
							isOpen={isOpen()}
							onPress={() =>
								isOpen() ? props.playback.play() : props.playback.hold(index())
							}
						/>
					);
				}}
			</For>
		</ol>
	);
}

/** Who wrote the note when it isn't the viewer and who it is shared with, nothing for the viewer's private note. */
function NoteSharing(props: { note: MapNote; isOwn: boolean }) {
	const { t } = useTranslation(["common"]);

	return (
		<Show when={!(props.isOwn && props.note.visibility === "PRIVATE")}>
			<div class={styles.sharing} data-testid="map-note-sharing">
				{props.isOwn ? null : <UserLink user={props.note.author} size="xxs" />}
				{props.note.visibility === "TEAM" && props.note.teamName ? (
					<span class={styles.audience}>
						<Users />
						{props.note.teamName}
					</span>
				) : props.note.visibility === "PUBLIC" ? (
					<span class={styles.audience}>
						<Globe />
						{t("common:mapNotes.visibility.public")}
					</span>
				) : null}
			</div>
		</Show>
	);
}

/** One tab of a note: its name and a preview of its text, or all of it while the tab is the one held on the map. */
function NoteStep(props: {
	tab: MapNoteTab;
	/** Its place among the note's tabs shown, from 1. */
	number: number;
	isOpen: boolean;
	onPress: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const preview = () =>
		props.isOpen ? null : props.tab.text?.slice(0, PREVIEW_MAX_LENGTH);
	const name = () =>
		props.tab.title ??
		(preview() ? null : t("common:tabNumbered", { number: props.number }));

	return (
		<li
			class={styles.step}
			data-open={String(props.isOpen)}
			data-testid={`map-note-tab-${props.number}`}
		>
			<button
				type="button"
				class={styles.stepButton}
				aria-expanded={props.isOpen ? "true" : "false"}
				onClick={() => props.onPress()}
			>
				<span class={styles.stepNumber}>{props.number}</span>
				<ModeImage
					mode={props.tab.mode}
					size={20}
					containerClassName={styles.modeIcon}
				/>
				<span class={styles.stepSummary}>
					{name() ? <span class={styles.stepName}>{name()}</span> : null}
					{preview() ? (
						<span class={styles.stepPreview}>{preview()}</span>
					) : null}
				</span>
			</button>
			{props.isOpen && hasContent(props.tab) ? (
				<div class={styles.stepContent}>
					<TabContent tab={props.tab} />
				</div>
			) : null}
		</li>
	);
}

function TabContent(props: { tab: MapNoteTab }) {
	return (
		<>
			{hasWeapons(props.tab) ? (
				<div class={styles.weapons}>
					<For each={props.tab.weapons} keyed={false}>
						{(team) => (
							<div class={styles.team}>
								<For each={team()}>
									{(weaponSplId) => (
										<WeaponImage
											weaponSplId={weaponSplId}
											variant="badge"
											size={28}
										/>
									)}
								</For>
							</div>
						)}
					</For>
				</div>
			) : null}
			{props.tab.text ? <p class={styles.text}>{props.tab.text}</p> : null}
		</>
	);
}

function PlayButton(props: {
	playback: PlanPlayback.PlanPlayback;
	tabCount: number;
}) {
	const state = usePlaybackState(() => props.playback);

	return (
		<button
			type="button"
			class={styles.player}
			aria-label={state().isPlaying ? "Pause" : "Play"}
			onClick={() =>
				state().isPlaying
					? props.playback.hold(state().tabIndex)
					: props.playback.play()
			}
			data-testid="map-note-play-button"
		>
			{state().isPlaying ? <Pause /> : <Play />}
			<span>
				{state().tabIndex + 1} / {props.tabCount}
			</span>
		</button>
	);
}

/**
 * The note's map as big as the screen allows, playing on from where the small one was and
 * handing back where it got to when closed, with a link opening the note in the planner.
 */
function NoteLightbox(props: {
	plans: string[];
	from: PlaybackSpot;
	onClose: (spot: PlaybackSpot) => void;
}) {
	const { t } = useTranslation(["common"]);
	let dialog: HTMLDialogElement | undefined;
	const tabCount = createMemo(() => props.plans.length);
	const playback = createMemo(() => {
		const created = PlanPlayback.create({ tabCount: tabCount() });
		goOnFrom(created, props.from);
		return created;
	});
	const plannerPath = usePlannerPath(() => props.plans);

	const handleClick = (event: MouseEvent) => {
		if ((event.target as HTMLElement).closest("a, button")) return;

		dialog?.close();
	};

	return (
		<SendouModal
			ref={(element) => {
				dialog = element;
			}}
			class={styles.lightbox}
			blurredBackdrop
			onClose={() => props.onClose(playback().getState())}
			aria-label="Map note"
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: click-anywhere to close, Escape is handled by the dialog */}
			<div
				class={styles.lightboxBody}
				onClick={handleClick}
				data-testid="map-note-lightbox"
			>
				<NoteBoard
					plans={props.plans}
					playback={playback()}
					class={styles.boardLarge}
				/>
				<div class={styles.lightboxControls}>
					{props.plans.length > 1 ? (
						<PlayButton playback={playback()} tabCount={props.plans.length} />
					) : null}
					{plannerPath() ? (
						<LinkButton
							to={plannerPath()!}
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
function NoteBoard(props: {
	plans: string[];
	playback: PlanPlayback.PlanPlayback;
	onEnlarge?: () => void;
	class?: string;
}) {
	let container!: HTMLDivElement;
	const [hasFailed, setHasFailed] = createSignal(false);

	createEffect(
		() => ({ plans: props.plans, playback: props.playback }),
		({ plans, playback }) => {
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
		},
	);

	return (
		<div class={[styles.board, props.class]}>
			<div ref={container} class={styles.canvas} />
			{hasFailed() ? (
				<p class={styles.boardError}>
					The plan couldn't be drawn, reload the page and try again
				</p>
			) : props.onEnlarge ? (
				<button
					type="button"
					class={styles.enlarge}
					aria-label="Enlarge map"
					onClick={() => props.onEnlarge?.()}
					data-testid="map-note-enlarge-button"
				/>
			) : null}
		</div>
	);
}

/** The state of the playback, following it as it plays. */
function usePlaybackState(playback: () => PlanPlayback.PlanPlayback) {
	const [state, setState] = createSignal(() => playback().getState());

	createEffect(playback, (current) =>
		current.subscribe(() => setState(current.getState())),
	);

	return state;
}

/** The link opening the plans in the planner, its code loaded only once needed. `null` until then and for plans too big for a link. */
function usePlannerPath(plans: () => string[]) {
	const [path, setPath] = createSignal<string | null>(null);

	createEffect(plans, (current) => {
		let isCancelled = false;
		plannerPathOf(current)
			.then((loadedPath) => {
				if (!isCancelled) setPath(loadedPath);
			})
			.catch(() => {});

		return () => {
			isCancelled = true;
		};
	});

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

function isSameList(a: string[], b: string[]) {
	return a.length === b.length && a.every((value, index) => value === b[index]);
}
