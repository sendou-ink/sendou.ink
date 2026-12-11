// twin-of: CoachGameStrip.tsx@a022540a6ce9
/**
 * Coach mode's games side by side, each as wide as its length (never narrower
 * than readable), the strip scrolling when they don't fit and following the
 * game being played. A run of games the filters hide collapses to
 * a zigzag. Each game's bar is colored by its result and fills as the video
 * plays through it; picking a game jumps the video to its start.
 */
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { createEffect, createMemo, For, Show } from "solid-js";
import { ModeImage } from "~/components/Image";
import { StageBannerBox } from "~/components/StageBannerBox";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { modeLabel, stageLabel } from "../core/labels";
import type { ScannerMatch } from "../core/scanner-match";
import styles from "./CoachGameStrip.module.css";

/** room left before a tile scrolled into view, hinting at the games before it */
const REVEAL_MARGIN_PX = 48;

export interface CoachGame {
	/** the game's number in the file's list */
	number: number;
	match: ScannerMatch;
	result: "win" | "loss" | null;
}

type StripItem =
	| { type: "GAME"; game: CoachGame }
	| { type: "CUTOFF"; key: string };

export function CoachGameStrip(props: {
	games: readonly CoachGame[];
	isShown: (game: CoachGame) => boolean;
	/** seconds into the video the player is at */
	currentTime: number;
	onSelect: (game: CoachGame) => void;
}) {
	const items = createMemo(() => stripItems(props.games, props.isShown));
	const shownGames = createMemo(() => props.games.filter(props.isShown));
	const totalDuration = createMemo(() =>
		shownGames().reduce((sum, game) => sum + durationOf(game.match), 0),
	);

	return (
		<nav class={styles.strip} aria-label="Games">
			<For
				each={items()}
				keyed={(item) =>
					item.type === "CUTOFF" ? item.key : `game-${item.game.number}`
				}
			>
				{(item) => {
					const game = () => {
						const current = item();
						return current.type === "GAME" ? current.game : undefined;
					};
					return (
						<Show when={game()} fallback={<GameCutoff />}>
							{(shownGame) => (
								<GameButton
									game={shownGame()}
									share={shareOf(
										shownGame(),
										totalDuration(),
										shownGames().length,
									)}
									currentTime={props.currentTime}
									onSelect={props.onSelect}
								/>
							)}
						</Show>
					);
				}}
			</For>
		</nav>
	);
}

/** The game the video is inside of at `t`; undefined between games. */
export function gameAt<G extends CoachGame>(
	games: readonly G[],
	t: number,
): G | undefined {
	return games.find((game) => covers(game.match, t));
}

function shareOf(game: CoachGame, totalDuration: number, shownCount: number) {
	return totalDuration > 0
		? durationOf(game.match) / totalDuration
		: 1 / shownCount;
}

function GameButton(props: {
	game: CoachGame;
	share: number;
	currentTime: number;
	onSelect: (game: CoachGame) => void;
}) {
	let button!: HTMLButtonElement;
	const match = () => props.game.match;
	const mode = (): ModeShort | null =>
		match().mode ?? match().objective?.mode ?? null;
	const stage = () => stageLabel(match().stage);
	const isCurrent = createMemo(() => covers(match(), props.currentTime));

	createEffect(isCurrent, (current) => {
		if (current) revealInStrip(button);
	});

	const tileClassName = () =>
		clsx(styles.game, {
			[styles.current]: isCurrent(),
			[styles.win]: props.game.result === "win",
			[styles.loss]: props.game.result === "loss",
		});
	const tileStyle = (): JSX.CSSProperties => ({
		"--share": props.share,
		"--duration": durationOf(match()),
		"--progress": progressOf(match(), props.currentTime),
	});
	const content = () => (
		<>
			<button
				ref={button}
				type="button"
				class={styles.gameButton}
				aria-current={isCurrent() ? "true" : undefined}
				disabled={match().startsAt === null}
				title={[
					`Game ${props.game.number}`,
					modeLabel(mode()),
					stage(),
					props.game.result === "win"
						? "Win"
						: props.game.result === "loss"
							? "Loss"
							: null,
				]
					.filter(Boolean)
					.join(" · ")}
				onClick={() => props.onSelect(props.game)}
			>
				<span class={styles.gameTop}>
					<span class={styles.gameNumber}>{props.game.number}</span>
					{mode() ? <ModeImage mode={mode()!} size={18} /> : null}
				</span>
				<span class={styles.stage}>
					{stage() ? shortStageName(stage()!) : "?"}
				</span>
			</button>
			<span class={styles.progress} />
		</>
	);

	return (
		<>
			{match().stage !== null ? (
				<StageBannerBox
					stageId={match().stage!}
					class={tileClassName()}
					style={tileStyle()}
				>
					{content()}
				</StageBannerBox>
			) : (
				<div class={tileClassName()} style={tileStyle()}>
					{content()}
				</div>
			)}
		</>
	);
}

/** Scrolls the strip (never the page) to a tile out of its view. */
function revealInStrip(button: HTMLButtonElement | undefined) {
	const strip = button?.closest("nav");
	if (!button || !strip) return;

	const tile = button.getBoundingClientRect();
	const view = strip.getBoundingClientRect();
	if (tile.left >= view.left && tile.right <= view.right) return;

	strip.scrollBy({
		left: tile.left - view.left - REVEAL_MARGIN_PX,
		behavior: "smooth",
	});
}

function GameCutoff() {
	return (
		<svg
			class={styles.cutoff}
			viewBox="0 0 12 64"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<path
				d="M6 0 Q 11 4 6 8 T 6 16 T 6 24 T 6 32 T 6 40 T 6 48 T 6 56 T 6 64"
				fill="none"
				stroke="currentColor"
				stroke-width={2}
				stroke-linecap="round"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
	);
}

/** Games in order, each run of hidden ones collapsed to a single cutoff. */
function stripItems(
	games: readonly CoachGame[],
	isShown: (game: CoachGame) => boolean,
) {
	const items: StripItem[] = [];

	for (const game of games) {
		if (isShown(game)) {
			items.push({ type: "GAME", game });
		} else if (items.at(-1)?.type !== "CUTOFF") {
			items.push({ type: "CUTOFF", key: `cutoff-${game.number}` });
		}
	}

	return items;
}

function covers(match: ScannerMatch, t: number): boolean {
	return (
		match.startsAt !== null &&
		match.endsAt !== null &&
		match.startsAt <= t &&
		t <= match.endsAt
	);
}

function durationOf(match: ScannerMatch): number {
	if (match.startsAt === null || match.endsAt === null) return 0;
	return Math.max(0, match.endsAt - match.startsAt);
}

/** How far through the game the video is at `t`, 0..1. */
function progressOf(match: ScannerMatch, t: number): number {
	if (match.startsAt === null || match.endsAt === null) return 0;
	if (t <= match.startsAt) return 0;
	if (t >= match.endsAt) return 1;
	return (t - match.startsAt) / (match.endsAt - match.startsAt);
}
