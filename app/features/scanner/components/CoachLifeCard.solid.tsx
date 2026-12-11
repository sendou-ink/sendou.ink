// twin-of: CoachLifeCard.tsx@ab06af0f3a4c
/**
 * The summary of the POV player's life the video is at, over its first
 * seconds: how long it lasted, who they splatted, the specials they used and
 * how the objective moved. Tied to the video's time, so stepping life to life
 * while paused flips through the cards.
 */
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import {
	OutlinedImage,
	SpecialWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { Crosshair, Flag, Zap } from "~/components/icons/lucide";
import { formatMinutesSeconds } from "~/utils/duration";
import { abilityImageUrl } from "~/utils/urls";
import * as CoachEvents from "../core/CoachEvents";
import { WEAPON_KITS } from "../core/detectors/scoreboard/kits";
import type { ScannerMatch } from "../core/scanner-match";
import { victimSlot } from "../core/scanner-match";
import styles from "./CoachLifeCard.module.css";

const SHOWN_S = 5;
/** kept mounted past the fade, as the video's time updates only a few times a second */
const MOUNTED_S = SHOWN_S + 1;
const ICON_SIZE = 24;

export function CoachLifeCard(props: {
	lives: readonly CoachEvents.CoachLife[];
	match: ScannerMatch;
	currentTime: number;
}) {
	const index = createMemo(() =>
		props.lives.findLastIndex(
			(candidate) => candidate.start <= props.currentTime,
		),
	);
	const life = () => props.lives[index()];
	/** the shown life's start, the card's key: a new life mounts a new card */
	const shownStart = createMemo(() => {
		const current = life();
		if (!current?.summary) return null;
		if (props.currentTime - current.start >= MOUNTED_S) return null;
		return current.start;
	});

	return (
		<For each={shownStart() === null ? [] : [shownStart()!]}>
			{(start) => (
				<Show when={life()?.summary}>
					{(summary) => (
						<LifeCard
							summary={summary()}
							index={index()}
							count={props.lives.length}
							match={props.match}
							isFading={props.currentTime - start >= SHOWN_S}
						/>
					)}
				</Show>
			)}
		</For>
	);
}

function LifeCard(props: {
	summary: NonNullable<CoachEvents.CoachLife["summary"]>;
	index: number;
	count: number;
	match: ScannerMatch;
	isFading: boolean;
}) {
	const povTeam = () => CoachEvents.povTeamOf(props.match) ?? 0;
	const enemies = () => props.match.teams[povTeam() === 0 ? 1 : 0].players;
	const specialWeaponId = () => {
		const pov = props.match.pov;
		const povWeaponId = pov
			? (props.match.teams[povTeam()].players[pov.index]?.weaponId ?? null)
			: null;
		return povWeaponId === null
			? null
			: (WEAPON_KITS.get(String(povWeaponId))?.special ?? null);
	};

	return (
		<div
			class={styles.card}
			data-fading={String(props.isFading)}
			aria-hidden="true"
		>
			<div class={styles.header}>
				<span class={styles.life}>
					Life {props.index + 1}/{props.count}
				</span>
				<span class={styles.duration}>
					{formatMinutesSeconds(props.summary.duration)}
				</span>
			</div>
			<Show when={props.summary.kills}>
				{(kills) => (
					<Row icon={<Crosshair />}>
						{kills().length === 0 ? (
							"—"
						) : (
							<For each={kills()}>
								{(kill) => {
									const weaponId = () => {
										const slot = victimSlot(kill.name, enemies());
										return slot === null
											? null
											: (enemies()[slot]?.weaponId ?? null);
									};
									return (
										<Show when={weaponId() !== null} fallback={<UnknownIcon />}>
											<WeaponImage
												weaponSplId={weaponId()!}
												variant="badge"
												size={ICON_SIZE}
											/>
										</Show>
									);
								}}
							</For>
						)}
					</Row>
				)}
			</Show>
			{props.summary.specialsUsed !== null ? (
				<Row icon={<Zap />}>
					{props.summary.specialsUsed === 0
						? "—"
						: Array.from({ length: props.summary.specialsUsed ?? 0 }, () => {
								const special = specialWeaponId();
								return special === null ? (
									<UnknownIcon />
								) : (
									<SpecialWeaponImage
										specialWeaponId={special}
										size={ICON_SIZE}
									/>
								);
							})}
				</Row>
			) : null}
			<Show when={props.summary.control}>
				{(control) => (
					<Row
						icon={
							<Flag
								class={styles.controlFlag}
								data-outcome={controlOutcome(control())}
							/>
						}
					>
						{controlText(control())}
					</Row>
				)}
			</Show>
		</div>
	);
}

function Row(props: { icon: JSX.Element; children: JSX.Element }) {
	return (
		<div class={styles.row}>
			<span class={styles.rowIcon}>{props.icon}</span>
			<span class={styles.rowContent}>{props.children}</span>
		</div>
	);
}

function UnknownIcon() {
	return (
		<OutlinedImage path={abilityImageUrl("UNKNOWN")} alt="" size={ICON_SIZE} />
	);
}

function controlOutcome(
	control: CoachEvents.CoachLifeControl,
): "better" | "worse" | "even" {
	if (control.ours > control.theirs) return "better";
	if (control.ours < control.theirs) return "worse";
	return "even";
}

function controlText(control: CoachEvents.CoachLifeControl): string {
	if (control.unit === "SECONDS") {
		return `Zone ${control.ours}s ours · ${control.theirs}s theirs`;
	}
	return `Pushed +${control.ours} · Lost −${control.theirs}`;
}
