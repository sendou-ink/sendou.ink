// twin-of: MontageView.tsx@ce7e4bcb95c8
/**
 * Dev-only tournament montage builder: open a tournament's VoD folder, scan
 * it, then pick clips — the best first, filterable by team — for the top
 * teams and render one video: the intro card, then each top team counting
 * down to the winner, its card followed by its clips. The cards can be
 * previewed on the page. The work itself lives in `montage.ts`; a reload
 * restores the latest montage, and scanning, previews and rendering wait
 * for its folder to be reconnected.
 */
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	For,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { WeaponImage } from "~/components/Image";
import {
	ArrowDown,
	ArrowUp,
	ChevronDown,
	ChevronRight,
	ChevronsDownUp,
	ChevronsUpDown,
	Film,
	FolderOpen,
	ImageDown,
	Music,
	Play,
	Plus,
	RefreshCw,
	RotateCcw,
	ScanSearch,
	Square,
	X,
} from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { formatDuration } from "~/utils/duration";
import { mainWeaponLabel, modeLabel, stageLabel } from "../core/labels";
import {
	candidatesByBaseWeapon,
	type MontageCandidate,
	type MontageManifestTopTeam,
	type MontageManifestVod,
	montageDuration,
	montageTeamSections,
} from "../core/montage";
import { montageCollapsedGroupsPersisted } from "../scanner-persisted";
import { ClipCriteriaFields } from "./ClipCriteriaFields";
import { ClipVideo } from "./ClipVideo";
import {
	type MontageCard,
	MontageCardPreview,
	MontageGraphicStage,
	MontageRibbonPreview,
} from "./MontageGraphics";
import styles from "./MontageView.module.css";
import {
	availableCandidates,
	cancelMontageRender,
	cancelMontageScan,
	candidatePreview,
	candidatePreviewFrame,
	candidateThumbnail,
	downloadMontageGraphic,
	type MontageGraphic,
	type MontageSnapshot,
	montageImageUrl,
	montageTeamComps,
	movePick,
	openMontageFolder,
	pickCandidate,
	reconnectMontageFolder,
	renderMontageVideo,
	scanMontageVods,
	setMontageMusic,
	unpickCandidate,
	updateMontageCriteria,
	useMontage,
} from "./montage";
import { ScanWorkers } from "./ScanWorkers";
import { SessionHeader } from "./SessionHeader";
import { useVodScan } from "./vod-scan";

export function MontageView() {
	const montage = useMontage();
	const disconnected = () =>
		montage().folder !== null && !montage().folder?.files;

	return (
		<div class={styles.view}>
			<SessionHeader
				actions={
					<>
						{disconnected() && montage().folder?.directory ? (
							<SendouButton
								size="small"
								icon={<RefreshCw />}
								onClick={() => void reconnectMontageFolder()}
							>
								Reconnect folder
							</SendouButton>
						) : null}
						{montage().folder?.files ? (
							<GraphicDownloadButton
								graphic={{ kind: "results" }}
								name="results"
							>
								Results image
							</GraphicDownloadButton>
						) : null}
						<SendouButton
							size="small"
							variant={disconnected() ? "outlined" : "primary"}
							icon={<FolderOpen />}
							onClick={() => void openMontageFolder()}
						>
							Open folder
						</SendouButton>
					</>
				}
			>
				<div class={styles.title}>
					Tournament montage
					{montage().folder ? ` · ${montage().folder!.manifest.name}` : null}
				</div>
				{montage().folder ? null : (
					<p class={styles.note}>
						Download the VoDs with <code>pnpm vods:download &lt;id&gt;</code>,
						then open <code>scripts/output/vods/&lt;id&gt;</code>.
					</p>
				)}
				{disconnected() ? (
					<p class={styles.note}>
						Restored from the last visit: reconnect the folder to scan, watch
						and render clips.
					</p>
				) : null}
				{montage().folderError ? (
					<p class={styles.error}>{montage().folderError}</p>
				) : null}
			</SessionHeader>
			<Show when={montage().folder}>
				{(folder) => (
					<>
						<ScanPanel montage={montage()} />
						<CardsPanel montage={montage()} />
						<PicksPanel montage={montage()} />
						<CandidatesPanel montage={montage()} />
						<MontageGraphicStage
							manifest={folder().manifest}
							comps={montageTeamComps(montage())}
						/>
					</>
				)}
			</Show>
		</div>
	);
}

/** Downloads the graphic as captured for the video. */
function GraphicDownloadButton(props: {
	graphic: MontageGraphic;
	name: string;
	isDisabled?: boolean;
	children: JSX.Element;
}) {
	const [state, setState] = createSignal<"idle" | "capturing" | "failed">(
		"idle",
	);

	const download = async () => {
		setState("capturing");
		try {
			await downloadMontageGraphic(props.graphic, props.name);
			setState("idle");
		} catch {
			setState("failed");
		}
	};

	return (
		<SendouButton
			size="small"
			variant="outlined"
			icon={<ImageDown />}
			isDisabled={(props.isDisabled ?? false) || state() === "capturing"}
			onClick={() => void download()}
		>
			{state() === "failed" ? "Failed, retry" : props.children}
		</SendouButton>
	);
}

/** The video's cards as they are, to tweak them by. */
function CardsPanel(props: { montage: MontageSnapshot }) {
	const [cardKey, setCardKey] = createSignal("intro");
	const [replayCount, setReplayCount] = createSignal(0);
	const manifest = () => props.montage.folder!.manifest;
	const teams = createMemo(() => manifest().topTeams.toReversed());
	const team = () =>
		teams().find((candidate) => String(candidate.id) === cardKey());
	const card = (): MontageCard => {
		const shown = team();
		return shown ? { kind: "team", teamId: shown.id } : { kind: "intro" };
	};
	const ribbonSample = createMemo(
		() => props.montage.picks[0] ?? availableCandidates(props.montage)[0],
	);
	const ribbonVod = () =>
		ribbonSample()?.vod ??
		manifest().vods.find((vod) => vod.pov) ??
		manifest().vods[0];
	const showsRibbon = () => cardKey() === "ribbon" && ribbonVod() !== undefined;
	const graphic = (): MontageGraphic =>
		showsRibbon()
			? {
					kind: "ribbon",
					vod: ribbonVod()!,
					weaponId: ribbonSample()?.weaponId ?? null,
					playerName: ribbonSample()?.playerName ?? null,
				}
			: card();

	return (
		<section class={styles.panel}>
			<div class={styles.panelHeader}>
				<span class={styles.panelTitle}>Cards</span>
				<SendouButton
					size="small"
					variant="minimal"
					icon={<RotateCcw />}
					class="ml-auto"
					onClick={() => setReplayCount((count) => count + 1)}
				>
					Replay
				</SendouButton>
				<GraphicDownloadButton
					graphic={graphic()}
					name={
						showsRibbon() ? "ribbon" : team() ? `team-${team()!.id}` : "intro"
					}
					isDisabled={!props.montage.folder?.files}
				>
					PNG
				</GraphicDownloadButton>
			</div>
			<SendouChipRadioGroup wrap>
				<SendouChipRadio
					name="montage-card"
					value="intro"
					checked={cardKey() === "intro"}
					onChange={setCardKey}
				>
					Intro
				</SendouChipRadio>
				<For each={teams()}>
					{(candidate) => (
						<SendouChipRadio
							name="montage-card"
							value={String(candidate.id)}
							checked={candidate === team()}
							onChange={setCardKey}
						>
							<Placement placement={candidate.placement} plain />{" "}
							{candidate.name}
						</SendouChipRadio>
					)}
				</For>
				{ribbonVod() ? (
					<SendouChipRadio
						name="montage-card"
						value="ribbon"
						checked={showsRibbon()}
						onChange={setCardKey}
					>
						POV ribbon
					</SendouChipRadio>
				) : null}
			</SendouChipRadioGroup>
			{/* one-item lists keyed by what the preview shows: a replay mounts it anew */}
			{showsRibbon() ? (
				<For each={[replayCount()]}>
					{() => <RibbonPreview sample={ribbonSample()} vod={ribbonVod()!} />}
				</For>
			) : (
				<For each={[`${cardKey()}-${replayCount()}`]}>
					{() => (
						<MontageCardPreview
							card={card()}
							manifest={manifest()}
							comps={montageTeamComps(props.montage)}
						/>
					)}
				</For>
			)}
		</section>
	);
}

/** The ribbon over the sample clip's frame (the first pick or best candidate), when there is one. */
function RibbonPreview(props: {
	sample: MontageCandidate | undefined;
	vod: MontageManifestVod;
}) {
	const background = useCandidateFrame(
		() => props.sample,
		candidatePreviewFrame,
	);

	return (
		<MontageRibbonPreview
			vod={props.vod}
			weaponId={props.sample?.weaponId ?? null}
			playerName={props.sample?.playerName ?? null}
			background={background()}
		/>
	);
}

function ScanPanel(props: { montage: MontageSnapshot }) {
	const vodScan = useVodScan();
	const vods = () => props.montage.folder?.vods ?? [];
	const scannedCount = () =>
		vods().filter((vod) => props.montage.scanned.has(vod.file)).length;
	const unscanned = () => vods().length - scannedCount();
	const scanning = () =>
		props.montage.scan?.state === "scanning" ? props.montage.scan : null;
	const failed = () =>
		props.montage.scan?.state === "done" ? props.montage.scan.failed : [];

	return (
		<Show
			when={scanning()}
			fallback={
				<section class={styles.panel}>
					<div class={styles.panelHeader}>
						<span class={styles.panelTitle}>
							{scannedCount()}/{vods().length} VoDs scanned
						</span>
						{unscanned() > 0 ? (
							<SendouButton
								size="small"
								icon={<ScanSearch />}
								isDisabled={!props.montage.folder?.files}
								onClick={() => void scanMontageVods()}
							>
								Scan {unscanned()} {unscanned() === 1 ? "VoD" : "VoDs"}
							</SendouButton>
						) : null}
					</div>
					{failed().length > 0 ? (
						<p class={styles.error}>Failed to scan: {failed().join(", ")}</p>
					) : null}
				</section>
			}
		>
			{(scan) => (
				<section class={styles.panel}>
					<div class={styles.panelHeader}>
						<span class={styles.panelTitle}>
							Scanning VoD {scan().index + 1}/{scan().total} · {scan().file}
						</span>
						<SendouButton
							size="small"
							variant="minimal-destructive"
							icon={<Square />}
							onClick={cancelMontageScan}
						>
							Stop
						</SendouButton>
					</div>
					<ScanWorkers events={vodScan().events}>
						{vodScan().error ? (
							<p class={styles.error}>{vodScan().error}</p>
						) : null}
					</ScanWorkers>
				</section>
			)}
		</Show>
	);
}

function PicksPanel(props: { montage: MontageSnapshot }) {
	const picks = () => props.montage.picks;
	const rendering = () =>
		props.montage.render?.state === "rendering" ? props.montage.render : null;
	const done = () =>
		props.montage.render?.state === "done" ? props.montage.render : null;
	const topTeams = () => props.montage.folder?.manifest.topTeams ?? [];
	const sections = createMemo(() => montageTeamSections(topTeams(), picks()));

	return (
		<section class={styles.panel}>
			<div class={styles.panelHeader}>
				<span class={styles.panelTitle}>
					Montage · {picks().length} {picks().length === 1 ? "clip" : "clips"} ·{" "}
					{formatDuration(montageDuration(topTeams().length, picks()))}
				</span>
				{rendering() ? (
					<SendouButton
						size="small"
						variant="minimal-destructive"
						icon={<Square />}
						onClick={cancelMontageRender}
					>
						Cancel
					</SendouButton>
				) : (
					<SendouButton
						size="small"
						icon={<Film />}
						isDisabled={!props.montage.folder?.files}
						onClick={() => void renderMontageVideo()}
					>
						Render video
					</SendouButton>
				)}
			</div>
			<Show
				when={rendering()}
				fallback={
					<Show when={done()}>
						{(render) =>
							render().error ? (
								<p class={styles.error}>{render().error}</p>
							) : (
								<p class={styles.note}>Rendered.</p>
							)
						}
					</Show>
				}
			>
				{(render) => (
					<div class={styles.renderProgress}>
						<progress value={render().done} max={Math.max(1, render().total)} />
						<span>
							{formatDuration(render().done)} / {formatDuration(render().total)}
						</span>
					</div>
				)}
			</Show>
			<MusicPicker music={props.montage.music} isDisabled={!!rendering()} />
			<p class={styles.note}>
				The intro, then the top {topTeams().length} counting down to the winner:
				each team's card, then its clips in this order.
			</p>
			<For each={sections()} keyed={(section) => section.team.id}>
				{(section) => (
					<div class={styles.teamSection}>
						<TeamLabel team={section().team} />
						{section().picks.length === 0 ? (
							<p class={styles.note}>No clips, only the card</p>
						) : (
							<ol class={styles.picks}>
								<For each={section().picks} keyed={(pick) => pick.key}>
									{(pick, i) => (
										<li class={styles.pick}>
											<span class={styles.pickIndex}>{i() + 1}</span>
											<CandidateSummary candidate={pick()} />
											<span class={styles.pickActions}>
												<SendouButton
													size="small"
													variant="minimal"
													shape="circle"
													icon={<ArrowUp />}
													aria-label="Move earlier"
													isDisabled={!!rendering() || i() === 0}
													onClick={() => movePick(pick().key, -1)}
												/>
												<SendouButton
													size="small"
													variant="minimal"
													shape="circle"
													icon={<ArrowDown />}
													aria-label="Move later"
													isDisabled={
														!!rendering() || i() === section().picks.length - 1
													}
													onClick={() => movePick(pick().key, 1)}
												/>
												<SendouButton
													size="small"
													variant="minimal-destructive"
													shape="circle"
													icon={<X />}
													aria-label="Remove from montage"
													isDisabled={!!rendering()}
													onClick={() => unpickCandidate(pick().key)}
												/>
											</span>
										</li>
									)}
								</For>
							</ol>
						)}
					</div>
				)}
			</For>
		</section>
	);
}

function TeamLabel(props: { team: MontageManifestTopTeam }) {
	return (
		<span class={styles.teamLabel}>
			<span class={styles.teamPlacement}>
				<Placement placement={props.team.placement} plain />
			</span>
			<Avatar
				url={montageImageUrl(props.team.logo)}
				identiconInput={props.team.name}
				size="xxxsm"
			/>
			{props.team.name}
		</span>
	);
}

/** Optional: a music or video file whose sound replaces the game sound. */
function MusicPicker(props: { music: File | null; isDisabled: boolean }) {
	return (
		<div class={styles.music}>
			<span class={styles.criterionLabel}>Music</span>
			<Show
				when={props.music}
				fallback={
					<>
						<label class={styles.musicButton}>
							Choose file
							<input
								type="file"
								accept="audio/*,video/*"
								disabled={props.isDisabled}
								onChange={(e) => {
									const file = e.currentTarget.files?.[0];
									e.currentTarget.value = "";
									if (file) setMontageMusic(file);
								}}
							/>
						</label>
						<span class={styles.note}>optional, replaces the game sound</span>
					</>
				}
			>
				{(music) => (
					<>
						<Music size={14} aria-hidden="true" />
						<span class={styles.musicName}>{music().name}</span>
						<SendouButton
							size="small"
							variant="minimal-destructive"
							shape="circle"
							icon={<X />}
							aria-label="Remove music"
							isDisabled={props.isDisabled}
							onClick={() => setMontageMusic(null)}
						/>
					</>
				)}
			</Show>
		</div>
	);
}

function CandidatesPanel(props: { montage: MontageSnapshot }) {
	const [teamFilter, setTeamFilter] = createSignal<number | null>(null);
	const topTeams = () => props.montage.folder?.manifest.topTeams ?? [];
	const available = createMemo(() => availableCandidates(props.montage));
	const candidates = createMemo(() => {
		const filter = teamFilter();
		return filter === null
			? available()
			: available().filter((candidate) => candidate.teamIds.includes(filter));
	});
	const groups = createMemo(() => candidatesByBaseWeapon(candidates()));
	const [collapsedGroups, setCollapsedGroups] = usePersistedState(
		montageCollapsedGroupsPersisted,
	);
	const collapsed = createMemo(() => new Set(collapsedGroups()));
	const allCollapsed = () =>
		groups().length > 0 &&
		groups().every((group) => collapsed().has(String(group.baseWeaponId)));

	const toggleGroups = (groupKeys: string[], expand: boolean) => {
		const next = new Set(collapsed());
		for (const groupKey of groupKeys) {
			if (expand) next.delete(groupKey);
			else next.add(groupKey);
		}
		setCollapsedGroups([...next]);
	};

	return (
		<section class={styles.panel}>
			<div class={styles.panelHeader}>
				<span class={styles.panelTitle}>Clips · {candidates().length}</span>
				{groups().length > 0 ? (
					<SendouButton
						size="small"
						variant="minimal"
						icon={allCollapsed() ? <ChevronsUpDown /> : <ChevronsDownUp />}
						onClick={() =>
							toggleGroups(
								groups().map((group) => String(group.baseWeaponId)),
								allCollapsed(),
							)
						}
					>
						{allCollapsed() ? "Expand all" : "Collapse all"}
					</SendouButton>
				) : null}
			</div>
			<div class={styles.criteria}>
				<span class={styles.criterion}>
					<span class={styles.criterionLabel}>Team</span>
					<SendouChipRadioGroup wrap>
						<SendouChipRadio
							name="montage-team-filter"
							value="all"
							checked={teamFilter() === null}
							onChange={() => setTeamFilter(null)}
						>
							All · {available().length}
						</SendouChipRadio>
						<For each={topTeams()}>
							{(team) => (
								<SendouChipRadio
									name="montage-team-filter"
									value={String(team.id)}
									checked={teamFilter() === team.id}
									onChange={() => setTeamFilter(team.id)}
								>
									{team.name} ·{" "}
									{
										available().filter((candidate) =>
											candidate.teamIds.includes(team.id),
										).length
									}
								</SendouChipRadio>
							)}
						</For>
					</SendouChipRadioGroup>
				</span>
				<ClipCriteriaFields
					idPrefix="montage"
					criteria={props.montage.criteria}
					onChange={updateMontageCriteria}
				/>
			</div>
			{candidates().length === 0 ? (
				<p class={styles.note}>
					{props.montage.candidates.length === 0
						? "No clips yet: they appear as VoDs are scanned."
						: "No clips left to pick."}
				</p>
			) : (
				<For each={groups()} keyed={(group) => String(group.baseWeaponId)}>
					{(group) => {
						const groupKey = () => String(group().baseWeaponId);
						const isCollapsed = () => collapsed().has(groupKey());

						return (
							<div class={styles.group}>
								<button
									type="button"
									class={styles.groupTitle}
									aria-expanded={isCollapsed() ? "false" : "true"}
									onClick={() => toggleGroups([groupKey()], isCollapsed())}
								>
									{isCollapsed() ? (
										<ChevronRight size={16} aria-hidden="true" />
									) : (
										<ChevronDown size={16} aria-hidden="true" />
									)}
									{group().baseWeaponId === null ? null : (
										<WeaponImage
											weaponSplId={group().baseWeaponId!}
											variant="badge"
											size={28}
										/>
									)}
									{mainWeaponLabel(group().baseWeaponId) ?? "Unknown weapon"}
									<span class={styles.groupCount}>
										{group().candidates.length}
									</span>
								</button>
								{isCollapsed() ? null : (
									<div class={styles.grid}>
										<For
											each={group().candidates}
											keyed={(candidate) => candidate.key}
										>
											{(candidate) => (
												<CandidateCard
													candidate={candidate()}
													teams={topTeams().filter((team) =>
														teamFilter() === null
															? candidate().teamIds.includes(team.id)
															: team.id === teamFilter(),
													)}
													isDisabled={
														props.montage.render?.state === "rendering"
													}
												/>
											)}
										</For>
									</div>
								)}
							</div>
						);
					}}
				</For>
			)}
		</section>
	);
}

function CandidateCard(props: {
	candidate: MontageCandidate;
	/** the teams it can be added under, a button each */
	teams: MontageManifestTopTeam[];
	isDisabled: boolean;
}) {
	const thumbnail = useCandidateFrame(
		() => props.candidate,
		candidateThumbnail,
	);
	const [previewUrl, setPreviewUrl] = createSignal<string | null>(null);

	// the preview's URL is released with the card
	createEffect(previewUrl, (url) => () => {
		if (url) URL.revokeObjectURL(url);
	});

	const play = async () => {
		const blob = await candidatePreview(props.candidate);
		if (blob) setPreviewUrl(URL.createObjectURL(blob));
	};

	return (
		<div class={styles.card}>
			<Show
				when={previewUrl()}
				fallback={
					<button
						type="button"
						class={styles.thumb}
						style={
							thumbnail()
								? { "background-image": `url(${thumbnail()})` }
								: undefined
						}
						onClick={() => void play()}
						aria-label="Play clip"
					>
						<span class={styles.playBadge}>
							<Play size={18} aria-hidden="true" />
						</span>
					</button>
				}
			>
				{(url) => <ClipVideo class={styles.video} src={url()} />}
			</Show>
			<div class={styles.cardBody}>
				<CandidateSummary candidate={props.candidate} />
				<span class={styles.addButtons}>
					<For each={props.teams}>
						{(team) => (
							<SendouButton
								size="small"
								variant="outlined"
								icon={<Plus />}
								isDisabled={props.isDisabled}
								onClick={() => pickCandidate(props.candidate, team.id)}
							>
								{props.teams.length === 1 ? "Add" : team.name}
							</SendouButton>
						)}
					</For>
				</span>
			</div>
		</div>
	);
}

function CandidateSummary(props: { candidate: MontageCandidate }) {
	const where = () =>
		[modeLabel(props.candidate.mode), stageLabel(props.candidate.stage)]
			.filter(Boolean)
			.join(" · ");
	const rawDuration = () =>
		props.candidate.window.end - props.candidate.window.start;

	return (
		<span class={styles.summary}>
			<span class={styles.summaryTitle}>
				{props.candidate.weaponId === null ||
				props.candidate.weaponId === undefined ? null : (
					<WeaponImage
						weaponSplId={props.candidate.weaponId}
						variant="badge"
						size={20}
					/>
				)}
				{props.candidate.window.kills} splats ·{" "}
				{props.candidate.vod.team?.name ?? "Cast"}
			</span>
			<span class={styles.summaryMeta}>
				{formatDuration(props.candidate.duration)}
				{props.candidate.duration < rawDuration()
					? ` (${formatDuration(rawDuration())} raw)`
					: null}
				{where() ? ` · ${where()}` : null} · {props.candidate.vod.account} ·
				match {props.candidate.vod.matchId}
			</span>
		</span>
	);
}

/** A frame of the candidate once decoded (they queue up, one VoD open at a time). */
function useCandidateFrame(
	candidate: Accessor<MontageCandidate | undefined>,
	decode: (candidate: MontageCandidate) => Promise<string | null>,
): Accessor<string | null> {
	const [frame, setFrame] = createSignal<string | null>(null);
	const current = createMemo(candidate);

	// decoding a frame is async work outside the view
	createEffect(current, (shown) => {
		if (!shown) return;
		let stale = false;
		void decode(shown).then((next) => {
			if (!stale) setFrame(next);
		});
		return () => {
			stale = true;
		};
	});

	return frame;
}
