import type { JSX } from "@solidjs/web";
import { children, createMemo, createSignal, onSettled, Show } from "solid-js";
import { WebHaptics } from "web-haptics";
import { Check } from "~/components/icons/lucide";
import { useCooldown } from "~/hooks/useCooldown";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import type { CommonUser } from "~/utils/kysely.server";
import { Avatar } from "../Avatar";
import { SendouButton } from "../elements/Button";
import { SendouRadio, SendouRadioGroup } from "../elements/Radio";
import { SendouTabPanel } from "../elements/Tabs";
import { ModeImage, StageImage } from "../Image";
import styles from "./MatchActionTab.module.css";
import { TAB_KEYS } from "./MatchTabs";
import {
	MatchTimeline,
	type MatchTimelineProps,
	type TimelineMap,
} from "./MatchTimeline";

const LONG_TEAM_NAME_THRESHOLD = 16;

interface ActionTabTeam {
	id: number;
	name: string;
	avatar?: string;
}

interface SetEndingData extends MatchTimelineProps {
	score: { alpha: number; bravo: number };
	currentRosters: { alpha: CommonUser[]; bravo: CommonUser[] };
	setEndingTeamIds: number[];
}

interface MatchActionTabProps {
	teams: [ActionTabTeam, ActionTabTeam];
	ownTeamId: number | null;
	stageId: StageId;
	mode: ModeShort;
	/** Tells the map being reported from the others (its id, the count of maps before it): a new one clears the picks. */
	mapKey?: number;
	withKo: boolean;
	onSubmit?: (data: { winnerId: number; ko?: boolean }) => void;
	isSubmitting?: boolean;
	setEnding?: SetEndingData;
	submitCooldownUntil?: number | null;
	actionButtons?: JSX.Element;
	/** Shown on the submit button's row under each team's option, e.g. the weapons the teams play */
	besideSubmit?: [JSX.Element, JSX.Element];
	secondaryAction?: JSX.Element;
}

export function MatchActionTab(props: MatchActionTabProps) {
	const { t } = useTranslation(["q", "game-misc", "common"]);
	const mapKey = createMemo(() => props.mapKey);
	const [winnerId, setWinnerId] = createSignal<number | null>(() => {
		mapKey();
		return null;
	});
	const [isKo, setIsKo] = createSignal<boolean>(() => {
		mapKey();
		return false;
	});
	const [confirming, setConfirming] = createSignal<boolean>(() => {
		mapKey();
		return false;
	});
	const haptics = useWebHaptics();
	const cooldownSecondsLeft = useCooldown(
		() => props.submitCooldownUntil ?? null,
	);
	const actionButtons = children(() => props.actionButtons);
	// read once, every read of the prop creates its elements anew
	const besideSubmit = createMemo(() => props.besideSubmit, { lazy: true });

	const canSubmit = () => winnerId() !== null && cooldownSecondsLeft() === 0;

	const isOnTeam = () =>
		props.ownTeamId !== null &&
		(props.teams[0].id === props.ownTeamId ||
			props.teams[1].id === props.ownTeamId);

	const submit = () => {
		const winner = winnerId();
		if (winner === null) return;
		props.onSubmit?.({
			winnerId: winner,
			ko: props.withKo ? isKo() : undefined,
		});
	};

	const confirmation = () => {
		const winner = winnerId();
		if (!confirming() || winner === null || !props.setEnding) return null;

		return { winnerId: winner, setEnding: props.setEnding };
	};

	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<Show
				when={confirmation()}
				fallback={
					<div class={[styles.root, { [styles.withKo]: props.withKo }]}>
						<div class={styles.title}>{t("q:match.action.selectWinner")}</div>
						{actionButtons() ? (
							<div class={styles.actionButtons}>{actionButtons()}</div>
						) : null}

						<SendouRadioGroup
							value={winnerId() !== null ? String(winnerId()) : null}
							onChange={(value) => {
								const selectedId = Number(value);
								setWinnerId(selectedId);

								const isEnemySelection =
									isOnTeam() && selectedId !== props.ownTeamId;
								if (isEnemySelection) {
									haptics.trigger([
										{ duration: 40, intensity: 0.7 },
										{ delay: 40, duration: 40, intensity: 0.7 },
										{ delay: 40, duration: 40, intensity: 0.9 },
										{ delay: 40, duration: 50, intensity: 0.6 },
									]);
								} else {
									haptics.trigger([
										{ duration: 30 },
										{ delay: 60, duration: 40, intensity: 1 },
									]);
								}
							}}
							isDisabled={props.isSubmitting}
							aria-label={t("q:match.action.selectWinner")}
							class={styles.selectionRow}
						>
							<TeamRadioOption
								team={props.teams[0]}
								isOwnTeam={props.teams[0].id === props.ownTeamId}
								hideLabel={props.ownTeamId === null}
								class={styles.alpha}
								testId="winner-radio-1"
							/>
							<StageImage
								stageId={props.stageId}
								width={90}
								class={styles.stageImage}
								containerClassName={styles.stageImageWrapper}
							/>
							<div class={styles.stageLabel}>
								<ModeImage mode={props.mode} size={14} />
								<span>
									{shortStageName(t(`game-misc:STAGE_${props.stageId}`))}
								</span>
							</div>
							<TeamRadioOption
								team={props.teams[1]}
								isOwnTeam={props.teams[1].id === props.ownTeamId}
								hideLabel={props.ownTeamId === null}
								class={styles.bravo}
								testId="winner-radio-2"
							/>
						</SendouRadioGroup>

						{props.withKo ? (
							<div class={styles.ko}>
								<label class={styles.koLabel}>
									<input
										type="checkbox"
										checked={isKo()}
										onChange={(e) => setIsKo(e.currentTarget.checked)}
										data-testid="ko-checkbox"
									/>
									{t("q:match.action.ko")}
								</label>
							</div>
						) : null}

						<div
							class={[
								styles.submitRow,
								{ [styles.submitRowWithSides]: Boolean(besideSubmit()) },
							]}
						>
							{besideSubmit() ? (
								<div class={styles.submitRowAlpha}>{besideSubmit()?.[0]}</div>
							) : null}
							<SendouButton
								variant="primary"
								isDisabled={!canSubmit() || props.isSubmitting}
								onClick={() => {
									const winner = winnerId();
									if (winner === null) return;
									if (props.setEnding?.setEndingTeamIds.includes(winner)) {
										setConfirming(true);
									} else {
										submit();
									}
								}}
								testId="report-score-button"
							>
								{cooldownSecondsLeft() > 0
									? `${t("common:actions.submit")} (${cooldownSecondsLeft()})`
									: t("common:actions.submit")}
							</SendouButton>
							{besideSubmit() ? (
								<div class={styles.submitRowBravo}>{besideSubmit()?.[1]}</div>
							) : null}
						</div>
					</div>
				}
			>
				{(confirmed) => (
					<SetEndingConfirmation
						setEnding={confirmed().setEnding}
						stageId={props.stageId}
						mode={props.mode}
						winnerId={confirmed().winnerId}
						teams={props.teams}
						withKo={props.withKo}
						isKo={isKo()}
						isSubmitting={props.isSubmitting}
						onBack={() => setConfirming(false)}
						onConfirm={submit}
					/>
				)}
			</Show>
			{props.secondaryAction}
		</SendouTabPanel>
	);
}

/** `web-haptics/react`'s `useWebHaptics`: the instance lives while the component is mounted. */
function useWebHaptics() {
	let haptics: WebHaptics | null = null;

	onSettled(() => {
		const instance = new WebHaptics();
		haptics = instance;

		return () => {
			instance.destroy();
			haptics = null;
		};
	});

	return {
		trigger: (...args: Parameters<WebHaptics["trigger"]>) =>
			haptics?.trigger(...args),
	};
}

function SetEndingConfirmation(props: {
	setEnding: SetEndingData;
	stageId: StageId;
	mode: ModeShort;
	winnerId: number;
	teams: [ActionTabTeam, ActionTabTeam];
	withKo: boolean;
	isKo: boolean;
	isSubmitting?: boolean;
	onBack: () => void;
	onConfirm: () => void;
}) {
	const { t } = useTranslation(["q", "common"]);

	const winnerSide = () =>
		props.winnerId === props.teams[0].id ? "ALPHA" : "BRAVO";

	// memoized so the timeline gets one timestamp for the new map
	const timelineMaps = createMemo((): TimelineMap[] => [
		...props.setEnding.maps,
		{
			stageId: props.stageId,
			mode: props.mode,
			timestamp: Temporal.Now.instant(),
			winner: winnerSide(),
			rosters: props.setEnding.currentRosters,
			ko: props.withKo ? props.isKo : undefined,
		},
	]);

	const updatedScore = () => ({
		alpha: props.setEnding.score.alpha + (winnerSide() === "ALPHA" ? 1 : 0),
		bravo: props.setEnding.score.bravo + (winnerSide() === "BRAVO" ? 1 : 0),
	});

	return (
		<div class={styles.confirmationRoot}>
			<div class={styles.confirmationMessage}>
				{t("q:match.action.confirmSetEnding")}
			</div>
			<MatchTimeline
				teams={props.setEnding.teams}
				score={updatedScore()}
				maps={timelineMaps()}
			/>
			<div class={styles.confirmationButtons}>
				<SendouButton
					variant="primary"
					isDisabled={props.isSubmitting}
					onClick={() => props.onConfirm()}
					testId="confirm-set-end-button"
				>
					{t("common:actions.confirm")}
				</SendouButton>
				<SendouButton variant="outlined" onClick={() => props.onBack()}>
					{t("common:actions.back")}
				</SendouButton>
			</div>
		</div>
	);
}

function TeamRadioOption(props: {
	team: ActionTabTeam;
	isOwnTeam: boolean;
	hideLabel?: boolean;
	class?: string;
	testId?: string;
}) {
	const { t } = useTranslation(["q"]);

	const isLongName = () => props.team.name.length > LONG_TEAM_NAME_THRESHOLD;

	return (
		<SendouRadio
			value={String(props.team.id)}
			aria-label={props.team.name}
			class={`${styles.teamRadioContainer} ${props.class}`}
			data-testid={props.testId}
		>
			{(renderProps) => (
				<span
					class={[
						styles.teamRadio,
						{
							[styles.selected]: renderProps.isSelected,
							[styles.focusVisible]: renderProps.isFocusVisible,
						},
					]}
				>
					<span
						class={[
							styles.checkCircle,
							{ [styles.checkCircleSelected]: renderProps.isSelected },
						]}
					>
						{renderProps.isSelected ? <Check size={14} /> : null}
					</span>
					<span class={styles.teamAvatarInfo}>
						<Avatar
							url={props.team.avatar}
							identiconInput={props.team.name}
							size="xxs"
						/>
						<span class={styles.teamInfo}>
							<span
								class={[
									styles.teamName,
									"truncate",
									{ [styles.teamNameLong]: isLongName() },
								]}
							>
								{props.team.name}
							</span>
							{props.hideLabel ? null : (
								<span
									class={[
										styles.teamLabel,
										{
											[styles.myTeamLabel]: props.isOwnTeam,
											[styles.opponentLabel]: !props.isOwnTeam,
										},
									]}
								>
									{props.isOwnTeam
										? t("q:match.action.myTeam")
										: t("q:match.action.opponent")}
								</span>
							)}
						</span>
					</span>
				</span>
			)}
		</SendouRadio>
	);
}
