import { createMemo, createSignal, For, Show } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { ModeImage, StageImage } from "~/components/Image";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type { StageId } from "~/modules/in-game-lists/types";
import { SPLATOON_3_INK } from "~/utils/urls";
import type { SplatoonRotationsData } from "../api/front-page-queries";
import * as queries from "../api/front-page-queries";
import styles from "./SplatoonRotations.module.css";

const ROTATION_MODE_FILTERS = ["ALL", "SZ", "TC", "RM", "CB"] as const;
type RotationModeFilter = (typeof ROTATION_MODE_FILTERS)[number];

const ROTATION_TYPE_LABELS: Record<string, string> = {
	SERIES: "rotations.series",
	OPEN: "rotations.open",
	X: "rotations.x",
};

type RotationFromLoader = SplatoonRotationsData["rotations"][number];

const TYPE_ORDER = ["X", "SERIES", "OPEN"];

const RELATIVE_TIME_CUTOFF_MINUTES = 120;

export function SplatoonRotations() {
	const { t } = useTranslation(["front"]);
	const data = createMemo(() => queries.splatoonRotations());
	const [activeFilter, setActiveFilter] =
		createSignal<RotationModeFilter>("ALL");

	const now = useNow(() => data().now);

	const isShown = () =>
		data().rotations.length > 0 &&
		!data().rotations.every(
			(rotation) => Temporal.Instant.compare(rotation.endsAt, now()) <= 0,
		);

	const sortedEntries = createMemo(() => {
		const rotationsByType = new Map<
			string,
			{
				current: RotationFromLoader | undefined;
				next: RotationFromLoader | undefined;
				nextAfter: RotationFromLoader | undefined;
			}
		>();

		for (const rotation of data().rotations) {
			if (activeFilter() !== "ALL" && rotation.mode !== activeFilter()) {
				continue;
			}

			const isCurrent =
				Temporal.Instant.compare(rotation.startsAt, now()) <= 0 &&
				Temporal.Instant.compare(rotation.endsAt, now()) > 0;
			const isNext = Temporal.Instant.compare(rotation.startsAt, now()) > 0;

			if (!isCurrent && !isNext) continue;

			const existing = rotationsByType.get(rotation.type) ?? {
				current: undefined,
				next: undefined,
				nextAfter: undefined,
			};

			if (isCurrent && !existing.current) {
				existing.current = rotation;
			}
			if (isNext && !existing.next) {
				existing.next = rotation;
			} else if (isNext && existing.next && !existing.nextAfter) {
				existing.nextAfter = rotation;
			}

			rotationsByType.set(rotation.type, existing);
		}

		return Array.from(rotationsByType.entries()).sort(
			(a, b) => TYPE_ORDER.indexOf(a[0]) - TYPE_ORDER.indexOf(b[0]),
		);
	});

	return (
		<Show when={isShown()}>
			<div class={styles.rotationsContainer}>
				<div class={styles.rotationsScroll}>
					<For each={sortedEntries()} keyed={([type]) => type}>
						{(entry) => (
							<Show when={entry()[1].current || entry()[1].next}>
								<RotationCard
									type={entry()[0]}
									current={entry()[1].current}
									next={entry()[1].next}
									nextAfter={entry()[1].nextAfter}
									now={now()}
								/>
							</Show>
						)}
					</For>
				</div>
				<div class={styles.rotationsFooter}>
					<SendouChipRadioGroup>
						{ROTATION_MODE_FILTERS.map((filter) => (
							<SendouChipRadio
								name="rotation-mode-filter"
								value={filter}
								checked={activeFilter() === filter}
								onChange={(val) => setActiveFilter(val as RotationModeFilter)}
							>
								{filter === "ALL" ? t("front:rotations.filter.all") : filter}
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
					<span class={styles.rotationsCredit}>
						<a href={SPLATOON_3_INK} target="_blank" rel="noopener noreferrer">
							{t("front:rotations.credit")}
						</a>
					</span>
				</div>
			</div>
		</Show>
	);
}

function useNow(initialNow: () => Temporal.Instant) {
	const now = useAutoRerender("minute", () => ({
		alignTo: new Date(initialNow().epochMilliseconds),
	}));
	// the first tick renders the query's time, the same on the server and in the hydration render
	let firstNowMs: number | undefined;

	return createMemo(() => {
		const nowMs = now().getTime();
		firstNowMs ??= nowMs;

		if (nowMs === firstNowMs) return initialNow();

		return Temporal.Instant.fromEpochMilliseconds(nowMs);
	});
}

function rotationProgress(
	now: Temporal.Instant,
	{ startsAt, endsAt }: RotationFromLoader,
) {
	if (Temporal.Instant.compare(endsAt, now) <= 0) return null;

	const totalSeconds = startsAt.until(endsAt).total("seconds");
	const elapsedSeconds = startsAt.until(now).total("seconds");
	return totalSeconds > 0
		? Math.min(1, Math.max(0, elapsedSeconds / totalSeconds))
		: 0;
}

function RotationCard(props: {
	type: string;
	current: RotationFromLoader | undefined;
	next: RotationFromLoader | undefined;
	nextAfter: RotationFromLoader | undefined;
	now: Temporal.Instant;
}) {
	const { t } = useTranslation(["front", "game-misc"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const progress = () =>
		props.current ? rotationProgress(props.now, props.current) : null;
	const shownNext = () => (props.current ? props.next : props.nextAfter);

	return (
		<Show when={props.current ?? props.next}>
			{(displayRotation) => (
				<div class={styles.rotationCard}>
					<div class={styles.rotationCardType}>
						<ModeImage mode={displayRotation().mode} width={20} />
						{t(`front:${ROTATION_TYPE_LABELS[props.type]}` as any)}
					</div>
					{props.current && progress() !== null ? (
						<div class={styles.rotationCardProgress}>
							<div
								class={styles.rotationCardProgressBar}
								style={{ width: `${progress()! * 100}%` }}
							/>
							<span class={styles.rotationCardProgressText}>
								{formatDistanceToNow(props.current.endsAt)}
							</span>
						</div>
					) : null}
					{!props.current && props.next ? (
						<div
							class={[
								styles.rotationCardProgress,
								styles.rotationCardProgressStriped,
							]}
						>
							<span class={styles.rotationCardProgressText}>
								<NextLabel startTime={props.next.startsAt} now={props.now} />
							</span>
						</div>
					) : null}
					<div class={styles.rotationCardStages}>
						<StageImage
							stageId={displayRotation().stageId1 as StageId}
							class={styles.rotationCardStageImage}
							width={114}
							height={64}
							loading="eager"
						/>
						<StageImage
							stageId={displayRotation().stageId2 as StageId}
							class={styles.rotationCardStageImage}
							width={114}
							height={64}
							loading="eager"
						/>
					</div>
					<div class={styles.rotationCardNext}>
						<Show when={shownNext()}>
							{(next) => (
								<div class={styles.rotationCardNextInfo}>
									{props.current &&
									next().startsAt.equals(props.current.endsAt) ? (
										t("front:rotations.nextLabel")
									) : (
										<NextLabel
											startTime={next().startsAt}
											now={props.now}
											compact
										/>
									)}
									<ModeImage mode={next().mode} width={16} />{" "}
									{shortStageName(
										t(`game-misc:STAGE_${next().stageId1}` as any),
									)}
									,{" "}
									{shortStageName(
										t(`game-misc:STAGE_${next().stageId2}` as any),
									)}
								</div>
							)}
						</Show>
					</div>
				</div>
			)}
		</Show>
	);
}

function NextLabel(props: {
	startTime: Temporal.Instant;
	now: Temporal.Instant;
	compact?: boolean;
}) {
	const { t } = useTranslation(["front"]);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});
	const formatDistanceToNow = useFormatDistanceToNow();

	const label = () => {
		const minutesUntilStart = props.now.until(props.startTime).total("minutes");
		if (minutesUntilStart < 1) return null;

		const withinCutoff = minutesUntilStart < RELATIVE_TIME_CUTOFF_MINUTES + 1;
		const relativeText = withinCutoff
			? formatDistanceToNow(props.startTime, { addSuffix: true })
			: timeFormatter().format(props.startTime);

		if (props.compact) return relativeText;
		return `${t("front:rotations.nextLabel")} (${relativeText})`;
	};

	return <>{label()}</>;
}
