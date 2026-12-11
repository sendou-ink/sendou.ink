// twin-of: MySchedule.tsx@060cdcce653d
import * as R from "remeda";
import { createEffect, createSignal, For, Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { toastQueue } from "~/components/elements/Toast";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Eye, EyeOff, Users } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useUnsavedChangesChecker } from "~/form/UnsavedChangesGuard";
import type { Fetcher } from "~/glue/fetcher";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { teamSchedulePage } from "~/utils/urls";
import { saveWeekSchema } from "../availability-schemas";
import { scheduleWeekSearchParams } from "../availability-search-params";
import type {
	AvailabilityEditorWeek,
	ScheduleAudienceTeam,
} from "../availability-types";
import type { MyScheduleData } from "../core/ScheduleViews.server";
import * as ScheduleVisibility from "../core/ScheduleVisibility";
import styles from "./MySchedule.module.css";
import { ScheduleVisibilityDialog } from "./ScheduleVisibilityDialog";
import { WeekAvailabilityEditor } from "./WeekAvailabilityEditor";
import { WeekToggle } from "./WeekToggle";

/** The events page's "My schedule": editor with current/next week toggle, "Copy last week" prefill and save. */
export function MySchedule(props: {
	data: MyScheduleData;
	teams: Array<ScheduleAudienceTeam>;
}) {
	const { t } = useTranslation(["schedule", "common"]);
	const user = useUser();
	const [params, setParams] = useSearchParamsTyped(scheduleWeekSearchParams);
	const loaderWeeks = () =>
		props.data.weeks.map((editorWeek) => editorWeek.days);
	// the editor's own copy once edited, until then the loader's weeks
	const [editedWeeks, setEditedWeeks] =
		createSignal<Array<AvailabilityEditorWeek> | null>(null);
	const weeks = () => editedWeeks() ?? loaderWeeks();
	const setWeeks = (next: Array<AvailabilityEditorWeek>) =>
		setEditedWeeks(() => next);
	const [visibilityDialogOpen, setVisibilityDialogOpen] = createSignal(false);
	const [emptyWeekConfirmOpen, setEmptyWeekConfirmOpen] = createSignal(false);
	const hiddenFrom = () =>
		ScheduleVisibility.hiddenFrom({
			visibility: user()?.preferences.scheduleVisibility,
			teams: props.teams,
		});
	const isRestricted = () =>
		hiddenFrom().friends || hiddenFrom().teams.length > 0;
	const { submit, fetcher, state } = useActionSubmit(saveWeekSchema, {
		encType: "application/json",
	});
	useSavedToast(fetcher);
	const { formatter: headingFormatter } = useDateTimeFormat(
		{
			month: "short",
			day: "numeric",
		},
		{ wallClock: true },
	);

	// dirty = editor differs from the loader (a save revalidates it, reading clean again) or the day
	// popover holds uncommitted edits. Edits survive same-route navigations (view tabs), so only a
	// pathname change or a full unload warns
	let hasPendingDraft = false;
	useUnsavedChangesChecker(
		(navigation) =>
			fetcher.state() === "idle" &&
			(!navigation ||
				navigation.currentLocation.pathname !==
					navigation.nextLocation.pathname) &&
			(hasPendingDraft || !R.isDeepEqual(weeks(), loaderWeeks())),
	);

	const weekIndex = () => (params().week === "next" ? 1 : 0);
	const shownDays = () => weeks()[weekIndex()];

	const copySourceRanges = () =>
		weekIndex() === 0
			? props.data.lastWeekRanges
			: weeks()[0].map((day) => day.ranges);
	const canCopy = () =>
		copySourceRanges()?.some((ranges) => ranges.length > 0) ?? false;

	const copyPreviousWeek = () => {
		const sourceRanges = copySourceRanges();
		if (!sourceRanges) return;

		setWeeks(
			weeks().map((days, index) =>
				index === weekIndex()
					? days.map((day, dayIndex) => ({
							...day,
							ranges: sourceRanges[dayIndex],
						}))
					: days,
			),
		);
	};

	const saveWeek = () => {
		submit("SAVE_WEEK", {
			days: shownDays().map((day) => ({
				date: day.date,
				ranges: day.ranges,
				note: day.note,
			})),
		});
	};

	return (
		<section class="stack sm" data-testid="my-schedule">
			<div class={styles.header}>
				<div class={styles.title}>
					<h2 class="text-lg mx-2">{t("schedule:editor.title")}</h2>
					<Show when={user()?.team}>
						{(team) => (
							<LinkButton
								to={scheduleWeekSearchParams.href(
									teamSchedulePage(team().customUrl),
									{ week: params().week },
								)}
								variant="minimal"
								size="miniscule"
								icon={<Users />}
								testId="team-schedule-link"
							>
								{t("schedule:editor.teamSchedule")}
							</LinkButton>
						)}
					</Show>
					<SendouButton
						variant="minimal"
						size="miniscule"
						icon={isRestricted() ? <EyeOff /> : <Eye />}
						onClick={() => setVisibilityDialogOpen(true)}
						testId="schedule-visibility-button"
					>
						{isRestricted()
							? t("schedule:visibility.limited")
							: t("schedule:visibility.button")}
					</SendouButton>
				</div>
				<WeekToggle
					name="my-schedule-week"
					value={params().week}
					onChange={(value) => setParams({ week: value })}
					renderExtra={(value) =>
						!props.data.weeks[value === "next" ? 1 : 0].submitted ? (
							<span
								class={styles.notFilled}
								data-testid={`week-not-filled-${value}`}
							>
								• {t("schedule:editor.notFilled")}
							</span>
						) : null
					}
				/>
			</div>
			<h3 class={styles.weekHeading}>
				{t("schedule:team.weekHeading", {
					week: props.data.weeks[weekIndex()].weekNumber,
				})}{" "}
				·{" "}
				{headingFormatter().formatRange(
					dateAtNoon(shownDays()[0].date),
					dateAtNoon(shownDays()[6].date),
				)}
			</h3>
			{/* a new week remounts the editor */}
			<For each={[props.data.weeks[weekIndex()].weekStartsAt]}>
				{() => (
					<WeekAvailabilityEditor
						value={shownDays()}
						commitments={props.data.commitments.map((commitment) => ({
							date: commitment.date,
							range: commitment.range,
							name: commitment.name ?? t("schedule:commitment.scrim"),
						}))}
						notSharedWith={[
							...(hiddenFrom().friends
								? [t("schedule:visibility.friends")]
								: []),
							...hiddenFrom().teams.map((team) => team.name),
						]}
						onChange={(value) =>
							setWeeks(
								weeks().map((days, index) =>
									index === weekIndex() ? value : days,
								),
							)
						}
						onPendingDraftChange={(pending) => {
							hasPendingDraft = pending;
						}}
					/>
				)}
			</For>
			<div class={styles.actions}>
				<SendouButton
					variant="outlined"
					size="small"
					isDisabled={!canCopy()}
					onClick={copyPreviousWeek}
					testId="copy-last-week-button"
				>
					{t("schedule:editor.copyLastWeek")}
				</SendouButton>
				<SendouButton
					size="small"
					isDisabled={state() !== "idle"}
					onClick={() =>
						shownDays().every((day) => day.ranges.length === 0)
							? setEmptyWeekConfirmOpen(true)
							: saveWeek()
					}
					testId="save-week-button"
				>
					{t("schedule:editor.saveWeek")}
				</SendouButton>
			</div>
			<FormWithConfirm
				isOpen={emptyWeekConfirmOpen()}
				onOpenChange={setEmptyWeekConfirmOpen}
				dialogHeading={t("schedule:editor.emptyWeekConfirm")}
				submitButtonText={t("common:actions.confirm")}
				onConfirm={saveWeek}
			/>
			{visibilityDialogOpen() ? (
				<ScheduleVisibilityDialog
					teams={props.teams}
					close={() => setVisibilityDialogOpen(false)}
				/>
			) : null}
		</section>
	);
}

function useSavedToast(fetcher: Fetcher<unknown>) {
	const { t } = useTranslation(["schedule"]);

	createEffect(
		() => ({ state: fetcher.state(), data: fetcher.data() }),
		(current, previous) => {
			if (
				previous !== undefined &&
				previous.state !== "idle" &&
				current.state === "idle" &&
				current.data === null
			) {
				toastQueue.add(
					{
						message: t("schedule:editor.saved"),
						variant: "success",
					},
					{ timeout: 5000 },
				);
			}
		},
	);
}

function dateAtNoon(date: string) {
	const [year, month, day] = date.split("-").map(Number);

	return new Date(year, month - 1, day, 12);
}
