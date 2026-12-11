// twin-of: SplatoonRotations.tsx@614400fca31f
import { differenceInMinutes, differenceInSeconds } from "date-fns";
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
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { SPLATOON_3_INK } from "~/utils/urls";
import { useFrontPageData } from "../front-page-hooks";
import type { FrontPageLoaderData } from "../loaders/index.server";
import styles from "./SplatoonRotations.module.css";

const ROTATION_MODE_FILTERS = ["ALL", "SZ", "TC", "RM", "CB"] as const;
type RotationModeFilter = (typeof ROTATION_MODE_FILTERS)[number];

const ROTATION_TYPE_LABELS: Record<string, string> = {
	SERIES: "rotations.series",
	OPEN: "rotations.open",
	X: "rotations.x",
};

type RotationFromLoader = FrontPageLoaderData["rotations"][number];

const TYPE_ORDER = ["X", "SERIES", "OPEN"];

const RELATIVE_TIME_CUTOFF_MINUTES = 120;

export function SplatoonRotations() {
	const { t } = useTranslation(["front"]);
	const data = useFrontPageData();
	const [activeFilter, setActiveFilter] =
		createSignal<RotationModeFilter>("ALL");

	const nowUnixLive = useNowUnix(() => data.now);

	const isShown = () =>
		data.rotations.length > 0 &&
		!data.rotations.every((rotation) => rotation.endsAt <= nowUnixLive());

	const sortedEntries = createMemo(() => {
		const rotationsByType = new Map<
			string,
			{
				current: RotationFromLoader | undefined;
				next: RotationFromLoader | undefined;
				nextAfter: RotationFromLoader | undefined;
			}
		>();

		for (const rotation of data.rotations) {
			if (activeFilter() !== "ALL" && rotation.mode !== activeFilter()) {
				continue;
			}

			const isCurrent =
				rotation.startsAt <= nowUnixLive() && rotation.endsAt > nowUnixLive();
			const isNext = rotation.startsAt > nowUnixLive();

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
									now={databaseTimestampToDate(nowUnixLive())}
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

function useNowUnix(initialNow: () => number) {
	const now = useAutoRerender("minute", () => ({
		alignTo: databaseTimestampToDate(initialNow()),
	}));
	// the first tick renders the loader's time, the same on the server and in the hydration render
	let firstNowMs: number | undefined;

	return createMemo(() => {
		const nowMs = now().getTime();
		firstNowMs ??= nowMs;

		if (nowMs === firstNowMs) return initialNow();

		return dateToDatabaseTimestamp(new Date(nowMs));
	});
}

function rotationProgress(now: Date, start: Date, end: Date) {
	const remainingSeconds = differenceInSeconds(end, now);
	if (remainingSeconds <= 0) return null;

	const totalSeconds = differenceInSeconds(end, start);
	const elapsedSeconds = differenceInSeconds(now, start);
	return totalSeconds > 0
		? Math.min(1, Math.max(0, elapsedSeconds / totalSeconds))
		: 0;
}

function RotationCard(props: {
	type: string;
	current: RotationFromLoader | undefined;
	next: RotationFromLoader | undefined;
	nextAfter: RotationFromLoader | undefined;
	now: Date;
}) {
	const { t } = useTranslation(["front", "game-misc"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const progress = () =>
		props.current
			? rotationProgress(
					props.now,
					databaseTimestampToDate(props.current.startsAt),
					databaseTimestampToDate(props.current.endsAt),
				)
			: null;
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
								<NextLabel
									startTime={databaseTimestampToDate(props.next.startsAt)}
									now={props.now}
								/>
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
									{props.current && next().startsAt === props.current.endsAt ? (
										t("front:rotations.nextLabel")
									) : (
										<NextLabel
											startTime={databaseTimestampToDate(next().startsAt)}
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

function NextLabel(props: { startTime: Date; now: Date; compact?: boolean }) {
	const { t } = useTranslation(["front"]);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});
	const formatDistanceToNow = useFormatDistanceToNow();

	const label = () => {
		const minutesUntilStart = differenceInMinutes(props.startTime, props.now);
		if (minutesUntilStart <= 0) return null;

		const withinCutoff = minutesUntilStart <= RELATIVE_TIME_CUTOFF_MINUTES;
		const relativeText = withinCutoff
			? formatDistanceToNow(props.startTime, { addSuffix: true })
			: timeFormatter().format(props.startTime);

		if (props.compact) return relativeText;
		return `${t("front:rotations.nextLabel")} (${relativeText})`;
	};

	return <>{label()}</>;
}
