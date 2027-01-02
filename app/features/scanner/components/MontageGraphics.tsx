/**
 * The montage's cards and clip ribbons, built from the image export's
 * graphic blocks (`~/features/img-export`) so the video matches the
 * exported result images. The renderer (and the image downloads) asks for
 * one at a time through `setMontageGraphicCapture`: the stage mounts it off
 * screen in the dark theme, snapdom rasterizes it (the video's at the scale
 * that makes them full-HD sized) and it unmounts again. The page also shows
 * the cards as they are (`MontageCardPreview`) to tweak them by.
 */

import { type JSX, Portal } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Flag } from "~/components/Flag";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import { Link2, User, Users } from "~/components/icons/lucide";
import { TierPill } from "~/components/TierPill";
import { weaponKits } from "~/features/build-analyzer/data/weapon-kits";
import {
	GraphicContainer,
	GraphicDateSubtitle,
	GraphicFooter,
	GraphicHeader,
	GraphicPlacementCell,
	GraphicSiteUrl,
	GraphicTeamRow,
	GraphicTeamsList,
	GraphicTitle,
} from "~/features/img-export/components/Graphic";
import { TournamentGraphicHeader } from "~/features/img-export/components/TournamentResultsGraphic";
import { SNAPDOM_CAPTURE_OPTIONS } from "~/features/img-export/img-export-constants";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { tournamentPage } from "~/utils/urls";
import {
	CARD_WAVE_HEIGHT,
	type CardRevealRect,
	drawCardWave,
	MONTAGE_HEIGHT,
	MONTAGE_WIDTH,
	REVEAL_RISE_PX,
	REVEAL_TIMINGS,
	type RevealStyle,
	RIBBON_GLASS,
	RIBBON_MARGIN_PX,
	revealOrder,
	riseOrder,
} from "../capture/montage-overlays";
import type {
	MontageManifest,
	MontageManifestTopTeam,
	MontageManifestVod,
} from "../core/montage";
import styles from "./MontageGraphics.module.css";
import {
	type MontageGraphic,
	montageImageUrl,
	setMontageGraphicCapture,
} from "./montage";

/** the full-frame graphics' CSS size times this is 1920×1080 */
const FRAME_SCALE: Record<MontageCard["kind"], number> = {
	intro: 2,
	team: 2.2,
};
/** share of the frame's height kept clear under the card for the wave (`drawCardWave`) */
const FRAME_WAVE_CLEARANCE = 0.14;
const RIBBON_SCALE = 1.25;
/** the ribbon preview's frame is 1920×1080 divided by this */
const RIBBON_PREVIEW_SCALE = 2;
/** the image export's own scale (ImageExportDialog.tsx) */
const RESULTS_SCALE = 1.75;
/** the intro's team avatar wall: its content box and the avatar size range */
const TEAM_WALL_WIDTH = 812;
const TEAM_WALL_HEIGHT = 270;
const TEAM_WALL_GAP = 6;
const TEAM_WALL_MAX_AVATAR = 56;
const TEAM_WALL_MIN_AVATAR = 12;

/** a card's revealed items: `hidden` for the renderer to reveal over the capture, `playing` the reveal in the preview */
type RevealState = "shown" | "hidden" | "playing";

/** The full-frame cards of the video. */
export type MontageCard = Extract<MontageGraphic, { kind: "intro" | "team" }>;

interface CaptureRequest {
	graphic: MontageGraphic;
	resolve: (captured: { image: Blob; revealRects: CardRevealRect[] }) => void;
	reject: (error: unknown) => void;
}

export function MontageGraphicStage(props: {
	manifest: MontageManifest;
	/** by team id */
	comps: ReadonlyMap<number, MainWeaponId[]>;
}) {
	const [request, setRequest] = createSignal<CaptureRequest | null>(null);
	let graphicElement: HTMLDivElement | undefined;

	// the renderer runs outside the view and asks for its graphics one at a time
	onSettled(() => {
		setMontageGraphicCapture(
			(graphic) =>
				new Promise((resolve, reject) =>
					setRequest({ graphic, resolve, reject }),
				),
		);
		return () => setMontageGraphicCapture(null);
	});

	// capture once the requested graphic is in the DOM
	createEffect(request, (current) => {
		if (!current || !graphicElement) return;
		const { graphic } = current;
		const scale =
			graphic.kind === "ribbon"
				? RIBBON_SCALE
				: graphic.kind === "results"
					? RESULTS_SCALE
					: FRAME_SCALE[graphic.kind];
		const rects = revealRects(graphicElement);
		captureImage(graphicElement, scale)
			.then(
				(image) => current.resolve({ image, revealRects: rects }),
				current.reject,
			)
			// the next request can arrive before this settles: only this one is dropped
			.finally(() =>
				setRequest((latest) => (latest === current ? null : latest)),
			);
	});

	return (
		<Show when={request()}>
			{(current) => (
				<Portal mount={document.body}>
					<div class={styles.stage} data-theme="dark" aria-hidden="true">
						<div
							ref={(element) => {
								graphicElement = element;
							}}
							class={styles.graphic}
						>
							<StageGraphic
								graphic={current().graphic}
								manifest={props.manifest}
								comps={props.comps}
							/>
						</div>
					</div>
				</Portal>
			)}
		</Show>
	);
}

function StageGraphic(props: {
	graphic: MontageGraphic;
	manifest: MontageManifest;
	comps: ReadonlyMap<number, MainWeaponId[]>;
}) {
	const ribbon = () =>
		props.graphic.kind === "ribbon" ? props.graphic : undefined;
	const card = () =>
		props.graphic.kind === "intro" || props.graphic.kind === "team"
			? props.graphic
			: undefined;

	return (
		<Switch>
			<Match when={props.graphic.kind === "results"}>
				<ResultsCard manifest={props.manifest} comps={props.comps} />
			</Match>
			<Match when={ribbon()}>
				{(shownRibbon) => (
					<RibbonGraphic
						vod={shownRibbon().vod}
						weaponId={shownRibbon().weaponId}
						playerName={shownRibbon().playerName}
					/>
				)}
			</Match>
			<Match when={card()}>
				{(shownCard) => (
					<CardGraphic
						card={shownCard()}
						manifest={props.manifest}
						comps={props.comps}
					/>
				)}
			</Match>
		</Switch>
	);
}

/** The card as the video shows it, at its CSS size with the wave moving, to tweak it by. */
export function MontageCardPreview(props: {
	card: MontageCard;
	manifest: MontageManifest;
	comps: ReadonlyMap<number, MainWeaponId[]>;
}) {
	return (
		<div class={styles.preview} data-theme="dark">
			<CardGraphic
				card={props.card}
				manifest={props.manifest}
				comps={props.comps}
				isPreview
			/>
			<CardWave />
		</div>
	);
}

/**
 * The ribbon over a frame of gameplay as the video shows it: the glass is
 * CSS here (`backdrop-filter`), drawn per frame by the renderer
 * (`RIBBON_GLASS`), and the rise and fade loop.
 */
export function MontageRibbonPreview(props: {
	vod: MontageManifestVod;
	weaponId: MainWeaponId | null;
	playerName: string | null;
	/** a frame of the clip, else a plain backdrop */
	background: string | null;
}) {
	return (
		<div class={styles.preview} data-theme="dark">
			<div
				class={styles.ribbonPreviewFrame}
				style={{
					width: `${MONTAGE_WIDTH / RIBBON_PREVIEW_SCALE}px`,
					height: `${MONTAGE_HEIGHT / RIBBON_PREVIEW_SCALE}px`,
					"background-image": props.background
						? `url(${props.background})`
						: undefined,
				}}
			>
				<div
					class={styles.ribbonPreviewGlass}
					style={{
						zoom: RIBBON_SCALE / RIBBON_PREVIEW_SCALE,
						bottom: `${RIBBON_MARGIN_PX / RIBBON_SCALE}px`,
						"backdrop-filter": `blur(${RIBBON_GLASS.blur / RIBBON_SCALE}px)`,
						"background-color": RIBBON_GLASS.tint,
						border: `${RIBBON_GLASS.borderWidth / RIBBON_SCALE}px solid ${RIBBON_GLASS.border}`,
						"border-radius": `${RIBBON_GLASS.radius / RIBBON_SCALE}px`,
					}}
				>
					<RibbonGraphic
						vod={props.vod}
						weaponId={props.weaponId}
						playerName={props.playerName}
					/>
				</div>
			</div>
		</div>
	);
}

/** The wave as the renderer draws it over the card, played back in real time. */
function CardWave() {
	let canvas!: HTMLCanvasElement;

	// drawn per animation frame, like the renderer draws it per video frame
	onSettled(() => {
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		let frame = 0;
		const startedAt = performance.now();
		const draw = (now: number) => {
			ctx.clearRect(0, 0, MONTAGE_WIDTH, CARD_WAVE_HEIGHT);
			drawCardWave(ctx, (now - startedAt) / 1000, 0);
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	});

	return (
		// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable, the rule misreads Solid's attribute
		<canvas
			ref={canvas}
			class={styles.previewWave}
			width={MONTAGE_WIDTH}
			height={CARD_WAVE_HEIGHT}
			aria-hidden="true"
		/>
	);
}

function CardGraphic(props: {
	card: MontageCard;
	manifest: MontageManifest;
	comps: ReadonlyMap<number, MainWeaponId[]>;
	isPreview?: boolean;
}) {
	const team = () => {
		const card = props.card;
		return card.kind === "team"
			? props.manifest.topTeams.find(
					(candidate) => candidate.id === card.teamId,
				)
			: undefined;
	};
	const reveal = (): RevealState =>
		props.isPreview ? "playing" : props.card.hideRevealed ? "hidden" : "shown";

	return (
		<Frame scale={FRAME_SCALE[props.card.kind]}>
			<Show
				when={team()}
				fallback={<IntroGraphic manifest={props.manifest} reveal={reveal()} />}
			>
				{(shownTeam) => (
					<TeamGraphic
						manifest={props.manifest}
						team={shownTeam()}
						weapons={props.comps.get(shownTeam().id) ?? []}
						reveal={reveal()}
					/>
				)}
			</Show>
		</Frame>
	);
}

/** The tournament and every team that played, their avatars popping in. */
function IntroGraphic(props: {
	manifest: MontageManifest;
	reveal: RevealState;
}) {
	const wall = createMemo(() => teamWallLayout(props.manifest.teams.length));
	const orders = createMemo(() =>
		revealOrder(
			"pop",
			props.manifest.teams.map((_, i) =>
				wallCell(i, wall().perRow, props.manifest.teams.length),
			),
		),
	);

	return (
		<GraphicContainer width={TEAM_WALL_WIDTH + 48}>
			<GraphicHeader
				leading={
					<Avatar
						url={montageImageUrl(props.manifest.logo)}
						identiconInput={props.manifest.name}
						size="md"
						loading="eager"
					/>
				}
				titleRow={
					<GraphicTitle>
						{props.manifest.name}
						{typeof props.manifest.tier === "number" ? (
							<span class={styles.introTier}>
								<TierPill tier={props.manifest.tier} withoutAnimation />
							</span>
						) : null}
					</GraphicTitle>
				}
				subtitle={
					<div class={styles.introSubtitle}>
						<GraphicDateSubtitle
							date={Temporal.Instant.fromEpochMilliseconds(
								props.manifest.startsAt,
							)}
						/>
						<Show when={props.manifest.organization}>
							{(organization) => (
								<>
									<span>·</span>
									<Avatar
										url={montageImageUrl(organization().logo)}
										identiconInput={organization().name}
										size="xxxsm"
										loading="eager"
									/>
									<span>{organization().name}</span>
								</>
							)}
						</Show>
					</div>
				}
				trailing={
					<>
						<div class={styles.introPill}>
							<span class={styles.introPillItem}>
								<Link2 aria-hidden="true" />
								<GraphicSiteUrl
									path={tournamentPage(props.manifest.tournamentId)}
								/>
							</span>
						</div>
						<div class={styles.introPill}>
							<span class={styles.introPillItem}>
								<Users aria-label="Teams" />
								{props.manifest.teamsCount}
							</span>
							<span class={styles.introPillItem}>
								<User aria-label="Players" />
								{props.manifest.playersCount}
							</span>
						</div>
					</>
				}
			/>
			<div
				class={styles.teamWall}
				data-reveal-state={props.reveal}
				style={{
					"--team-wall-avatar": `${wall().avatarSize}px`,
					"--team-wall-gap": `${TEAM_WALL_GAP}px`,
					"max-height": `${TEAM_WALL_HEIGHT}px`,
				}}
			>
				<For each={props.manifest.teams}>
					{(team, i) => (
						<span
							class={styles.teamWallItem}
							data-reveal="pop"
							style={revealItemStyle("pop", orders()[i()]!, FRAME_SCALE.intro)}
						>
							<Avatar
								url={montageImageUrl(team.logo)}
								identiconInput={team.name}
								size="xs"
								loading="eager"
							/>
						</span>
					)}
				</For>
			</div>
		</GraphicContainer>
	);
}

/** A top team's introduction: placement, roster and the comp the scans saw. */
function TeamGraphic(props: {
	manifest: MontageManifest;
	team: MontageManifestTopTeam;
	weapons: MainWeaponId[];
	/** the roster's, rising in */
	reveal: RevealState;
}) {
	const orders = createMemo(() => riseOrder(props.team.players.length));

	return (
		<GraphicContainer width={720}>
			<GraphicHeader
				leading={
					<div class={styles.teamLeading}>
						<GraphicPlacementCell placement={props.team.placement} />
						<Avatar
							url={montageImageUrl(props.team.logo)}
							identiconInput={props.team.name}
							size="xsm"
							loading="eager"
						/>
					</div>
				}
				titleRow={<GraphicTitle>{props.team.name}</GraphicTitle>}
				subtitle={<div class={styles.teamSubtitle}>{props.manifest.name}</div>}
			/>
			<div class={styles.teamSection}>
				<div
					class={styles.teamRoster}
					data-reveal-state={props.reveal}
					style={{
						"grid-template-columns": `repeat(${props.team.players.length > 4 ? 3 : 2}, minmax(0, 1fr))`,
					}}
				>
					<For each={props.team.players}>
						{(player, i) => (
							<div
								class={styles.teamPlayer}
								data-reveal="rise"
								style={revealItemStyle(
									"rise",
									orders()[i()]!,
									FRAME_SCALE.team,
								)}
							>
								<Avatar
									url={montageImageUrl(player.avatar)}
									identiconInput={player.name}
									size="xs"
									loading="eager"
								/>
								<span class={styles.teamPlayerName}>{player.name}</span>
								{player.countryCode ? (
									<Flag countryCode={player.countryCode} tiny />
								) : null}
							</div>
						)}
					</For>
				</div>
			</div>
			{props.weapons.length > 0 ? (
				<div class={styles.teamSection}>
					<div class={styles.teamWeapons}>
						<For each={props.weapons}>
							{(weaponId) => (
								<div class={styles.teamWeaponKit}>
									<WeaponImage
										weaponSplId={weaponId}
										variant="badge"
										size={56}
									/>
									<SpecialWeaponImage
										specialWeaponId={weaponKits[weaponId].specialWeaponId}
										size={32}
									/>
								</div>
							)}
						</For>
					</div>
				</div>
			) : null}
		</GraphicContainer>
	);
}

/** The results image export's layout: every top team with its roster and comp. */
function ResultsCard(props: {
	manifest: MontageManifest;
	comps: ReadonlyMap<number, MainWeaponId[]>;
}) {
	return (
		<GraphicContainer>
			<Header manifest={props.manifest} />
			<GraphicTeamsList>
				<For each={props.manifest.topTeams}>
					{(team) => (
						<GraphicTeamRow
							team={{
								name: team.name,
								logoUrl: montageImageUrl(team.logo),
								players: team.players.map((player) => ({
									name: player.name,
									countryCode: player.countryCode ?? undefined,
								})),
								weapons: props.comps.get(team.id) ?? [],
							}}
							highlighted={team.placement === 1}
							leading={<GraphicPlacementCell placement={team.placement} />}
						/>
					)}
				</For>
			</GraphicTeamsList>
			<GraphicFooter>
				<div>
					{props.manifest.teamsCount} teams · {props.manifest.playersCount}{" "}
					players
				</div>
				<GraphicSiteUrl path={tournamentPage(props.manifest.tournamentId)} />
			</GraphicFooter>
		</GraphicContainer>
	);
}

/**
 * The clip's match, both sides and whose POV it is; transparent, as the
 * renderer puts it on frosted glass (`drawRibbon`).
 */
function RibbonGraphic(props: {
	vod: MontageManifestVod;
	weaponId: MainWeaponId | null;
	/** a cast's specced player, named in place of the channel */
	playerName: string | null;
}) {
	return (
		<div class={styles.ribbon}>
			<div class={styles.ribbonRound}>
				<div class={styles.ribbonLabel}>{props.vod.bracketName ?? "Match"}</div>
				<div class={styles.ribbonRoundName}>
					{props.vod.roundName ?? `Match ${props.vod.matchId}`}
				</div>
			</div>
			<div class={styles.ribbonTeams}>
				<For each={povTeamFirst(props.vod)}>
					{(team, i) => (
						<>
							{i() > 0 ? <span class={styles.ribbonVersus}>vs</span> : null}
							<span class={styles.ribbonTeam}>
								<Avatar
									url={montageImageUrl(team.logo)}
									identiconInput={team.name}
									size="xs"
									loading="eager"
								/>
								<span class={styles.ribbonTeamName}>{team.name}</span>
							</span>
						</>
					)}
				</For>
			</div>
			<div class={styles.ribbonPov}>
				<div class={styles.ribbonPovText}>
					<div class={styles.ribbonLabel}>{props.vod.pov ? "POV" : "Cast"}</div>
					<div class={styles.ribbonPovName}>
						{props.vod.pov?.name ??
							props.playerName ??
							`twitch.tv/${props.vod.account}`}
					</div>
				</div>
				<Show when={props.vod.pov}>
					{(pov) => (
						<Avatar
							url={montageImageUrl(pov().avatar)}
							identiconInput={pov().name}
							size="sm"
							loading="eager"
						/>
					)}
				</Show>
				{props.weaponId === null ? null : (
					<div class={styles.ribbonWeapon}>
						<WeaponImage
							weaponSplId={props.weaponId}
							variant="badge"
							size={54}
						/>
					</div>
				)}
			</div>
		</div>
	);
}

/** The match's sides, the POV team on the left. */
function povTeamFirst(vod: MontageManifestVod) {
	return vod.teams.toSorted(
		(a, b) => Number(b.id === vod.team?.id) - Number(a.id === vod.team?.id),
	);
}

function Header(props: { manifest: MontageManifest }) {
	return (
		<TournamentGraphicHeader
			tournamentName={props.manifest.name}
			startTime={Temporal.Instant.fromEpochMilliseconds(
				props.manifest.startsAt,
			)}
			logoUrl={montageImageUrl(props.manifest.logo)}
			tier={props.manifest.tier ?? undefined}
			organization={
				props.manifest.organization
					? {
							name: props.manifest.organization.name,
							avatarUrl: montageImageUrl(props.manifest.organization.logo),
						}
					: undefined
			}
		/>
	);
}

/** A 1920×1080 frame at `scale`, the graphic centered above the band the renderer draws its wave in. */
function Frame(props: { scale: number; children: JSX.Element }) {
	return (
		<div
			class={styles.frame}
			style={{
				width: `${1920 / props.scale}px`,
				height: `${1080 / props.scale}px`,
				"padding-bottom": `${(1080 / props.scale) * FRAME_WAVE_CLEARANCE}px`,
			}}
		>
			{props.children}
		</div>
	);
}

/** The biggest avatar size that fits every team in the wall, and how many go in a row. */
function teamWallLayout(teamCount: number) {
	const perRowFor = (size: number) =>
		Math.floor((TEAM_WALL_WIDTH + TEAM_WALL_GAP) / (size + TEAM_WALL_GAP));
	for (let size = TEAM_WALL_MAX_AVATAR; size > TEAM_WALL_MIN_AVATAR; size--) {
		const perRow = perRowFor(size);
		const rows = Math.ceil(teamCount / perRow);
		if (rows * (size + TEAM_WALL_GAP) - TEAM_WALL_GAP <= TEAM_WALL_HEIGHT) {
			return { avatarSize: size, perRow };
		}
	}
	return {
		avatarSize: TEAM_WALL_MIN_AVATAR,
		perRow: perRowFor(TEAM_WALL_MIN_AVATAR),
	};
}

/** The avatar's cell in the wall, in avatar widths: rows wrap at `perRow`, the last one centered. */
function wallCell(index: number, perRow: number, count: number) {
	const row = Math.floor(index / perRow);
	const inRow = Math.min(perRow, count - row * perRow);
	return {
		x: (perRow - inRow) / 2 + (index % perRow),
		y: row,
		width: 1,
		height: 1,
	};
}

/** The preview's CSS animation timing for the item at `order`, matching the renderer's (`REVEAL_TIMINGS`). */
function revealItemStyle(
	style: RevealStyle,
	order: number,
	scale: number,
): JSX.CSSProperties {
	const timing = REVEAL_TIMINGS[style];
	return {
		"--reveal-delay": `${timing.start + order * timing.spread}s`,
		"--reveal-duration": `${timing.item}s`,
		"--reveal-rise": `${REVEAL_RISE_PX / scale}px`,
	};
}

/** Where the graphic's revealed items are, in fractions of its size, in DOM order. */
function revealRects(graphic: HTMLElement): CardRevealRect[] {
	const bounds = graphic.getBoundingClientRect();
	return [...graphic.querySelectorAll("[data-reveal]")].map((item) => {
		const rect = item.getBoundingClientRect();
		return {
			x: (rect.left - bounds.left) / bounds.width,
			y: (rect.top - bounds.top) / bounds.height,
			width: rect.width / bounds.width,
			height: rect.height / bounds.height,
		};
	});
}

async function captureImage(
	element: HTMLElement,
	scale: number,
): Promise<Blob> {
	const { snapdom } = await import("@zumer/snapdom");
	await document.fonts.ready;

	return snapdom.toBlob(element, { ...SNAPDOM_CAPTURE_OPTIONS, scale });
}
