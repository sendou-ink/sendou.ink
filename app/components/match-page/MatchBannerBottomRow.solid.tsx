// twin-of: MatchBannerBottomRow.tsx@621d751335cd
import { For, Show } from "solid-js";
import { MousePointerClick } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort } from "~/modules/in-game-lists/types";
import type { CommonUser } from "~/utils/kysely.server";
import { Avatar } from "../Avatar";
import { ModeImage } from "../Image";
import styles from "./MatchBannerBottomRow.module.css";

interface MatchBannerBottomRowProps {
	games: Array<{ mode: ModeShort | null }>;
	/** The game whose map the banner shows in place of the current one. */
	previewedGameIndex?: number | null;
	activeRosters: {
		alpha: CommonUser[] | null;
		bravo: CommonUser[] | null;
	} | null;
}

export function MatchBannerBottomRow(props: MatchBannerBottomRowProps) {
	return (
		<div class={styles.root}>
			<ModeProgress
				games={props.games}
				previewedGameIndex={props.previewedGameIndex ?? null}
			/>
			<ActiveRosters activeRosters={props.activeRosters} />
		</div>
	);
}

function ModeProgress(
	props: Pick<MatchBannerBottomRowProps, "games" | "previewedGameIndex">,
) {
	const knownModes = () =>
		props.games.flatMap((game) => (game.mode ? [game.mode] : []));
	// collapsed there's no single game to mark
	const allSameMode = () =>
		props.previewedGameIndex === null &&
		knownModes().length === props.games.length &&
		props.games.length > 1 &&
		knownModes().every((mode) => mode === knownModes()[0]);

	return (
		<Show
			when={allSameMode()}
			fallback={
				<div class={styles.modeProgress}>
					<For each={props.games} keyed={false}>
						{(game, i) => (
							<Show
								when={game().mode}
								fallback={
									<div
										class={[styles.mode, styles.modePlaceholder]}
										data-testid="mode-progress-banned"
									>
										<MousePointerClick size={16} />
									</div>
								}
							>
								{(mode) => (
									<div
										class={[
											styles.mode,
											{
												[styles.modePreviewed]: i === props.previewedGameIndex,
											},
										]}
										data-testid={`mode-progress-${mode()}`}
										data-previewed={
											i === props.previewedGameIndex ? "true" : undefined
										}
									>
										<ModeImage mode={mode()} size={16} />
									</div>
								)}
							</Show>
						)}
					</For>
				</div>
			}
		>
			<div class={styles.modeProgress}>
				<div
					class={styles.mode}
					data-testid={`mode-progress-${knownModes()[0]}`}
				>
					<ModeImage mode={knownModes()[0]} size={16} />
				</div>
				<div class={styles.modeCount}>×{props.games.length}</div>
			</div>
		</Show>
	);
}

function Roster(props: { users: CommonUser[] }) {
	return (
		<div class={styles.team}>
			<For each={props.users} keyed={(user) => user.id}>
				{(user) => <Avatar user={user()} size="xxs" />}
			</For>
		</div>
	);
}

function ActiveRosters(
	props: Pick<MatchBannerBottomRowProps, "activeRosters">,
) {
	const { t } = useTranslation(["q"]);

	const rosters = () => {
		const alpha = props.activeRosters?.alpha;
		const bravo = props.activeRosters?.bravo;

		return alpha && bravo ? { alpha, bravo } : null;
	};

	return (
		<Show when={rosters()}>
			{(shownRosters) => (
				<div class={styles.activeRosters}>
					<Roster users={shownRosters().alpha} />
					<div class={styles.vs}>{t("q:match.banner.vs")}</div>
					<Roster users={shownRosters().bravo} />
				</div>
			)}
		</Show>
	);
}
