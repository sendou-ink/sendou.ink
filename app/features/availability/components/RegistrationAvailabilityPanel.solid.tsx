// twin-of: RegistrationAvailabilityPanel.tsx@551821f200d0
import type { JSX } from "@solidjs/web";
import { children, createMemo, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import {
	CalendarX,
	Check,
	Clock,
	Ellipsis,
	EyeOff,
	Flag,
	X,
} from "~/components/icons/lucide";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SerializeFrom } from "~/utils/remix";
import type { TimeRange, WindowAvailabilityEntry } from "../availability-types";
import type { RegistrationAvailability } from "../core/ScheduleViews.server";
import styles from "./RegistrationAvailabilityPanel.module.css";
import { useRangeText } from "./ScheduleDayCell";

export interface AvailabilityPanelUser {
	id: number;
	username: string;
	avatar: string | null;
}

export type AvailabilityPanelData = SerializeFrom<RegistrationAvailability>;
export type AvailabilityPanelEntry = WindowAvailabilityEntry;

export type AvailabilityRowStatus =
	| AvailabilityPanelEntry["availability"]["status"]
	/** On the roster, but their schedule is not visible to the viewer (neither a teammate nor a friend). */
	| "hidden";

/** How each roster member relates to the event's estimated window, plus the friends free to sub. */
export function RegistrationAvailabilityPanel(props: {
	availability: AvailabilityPanelData;
	roster: Array<AvailabilityPanelUser>;
	/** Friends not on the shown roster and not in the tournament, panel keeps the free ones. */
	subCandidates: Array<AvailabilityPanelUser>;
}) {
	const { t } = useTranslation(["schedule"]);
	const { formatter: dateFormatter } = useDateTimeFormat({
		month: "long",
		day: "numeric",
	});

	const entryByUserId = createMemo(
		() =>
			new Map(
				(props.availability.entries ?? []).map((entry) => [
					entry.userId,
					entry,
				]),
			),
	);

	const freeSubs = () =>
		props.subCandidates.filter((user) => {
			const status = entryByUserId().get(user.id)?.availability.status;
			return status === "available" || status === "partial";
		});

	const freeSubRows = () => (
		<AvailabilityMemberRows>
			<For each={freeSubs()} keyed={(user) => user.id}>
				{(user) => (
					<AvailabilityMemberRow
						user={user()}
						entry={entryByUserId().get(user().id)}
					/>
				)}
			</For>
		</AvailabilityMemberRows>
	);

	return (
		<Show
			when={!props.availability.beyondHorizon}
			fallback={
				<section class={styles.panel}>
					<h4 class={styles.heading}>{t("schedule:registration.title")}</h4>
					<div class={styles.mutedText}>
						{t("schedule:registration.beyondHorizon", {
							date: dateFormatter().format(
								props.availability.beyondHorizon!.opensAt,
							),
						})}
					</div>
				</section>
			}
		>
			<Show when={props.roster.length > 0 || freeSubs().length > 0}>
				<section class={styles.panel}>
					<h4 class={styles.heading}>
						{t("schedule:registration.title")} ·{" "}
						<AvailabilityWindowText window={props.availability.window!} />
					</h4>
					{props.roster.length > 0 ? (
						<>
							<AvailabilityMemberRows>
								<For each={props.roster} keyed={(user) => user.id}>
									{(user) => (
										<AvailabilityMemberRow
											user={user()}
											entry={entryByUserId().get(user().id)}
										/>
									)}
								</For>
							</AvailabilityMemberRows>
							<AvailabilitySummary
								statuses={props.roster.map((user) =>
									availabilityRowStatus(entryByUserId().get(user.id)),
								)}
							/>
						</>
					) : null}
					{freeSubs().length > 0 ? (
						props.roster.length > 0 ? (
							<div class={styles.subsSection}>
								<h5 class={styles.subsHeading}>
									{t("schedule:registration.friends")}
								</h5>
								{freeSubRows()}
							</div>
						) : (
							freeSubRows()
						)
					) : null}
				</section>
			</Show>
		</Show>
	);
}

/** List of `AvailabilityMemberRow`s with their availability details aligned in one column. */
export function AvailabilityMemberRows(props: {
	children: JSX.Element;
	/** Separates rows with a border instead of a gap. */
	divided?: boolean;
}) {
	return (
		<ul class={styles.rows} data-divided={props.divided ? "true" : undefined}>
			{props.children}
		</ul>
	);
}

/** One user's availability row; the registration page composes it with roster extras (IGN line, remove button). */
export function AvailabilityMemberRow(props: {
	user: AvailabilityPanelUser;
	entry?: AvailabilityPanelEntry;
	/** Set false when there is no availability data for the event (e.g. leagues), keeping just avatar + name. */
	showAvailability?: boolean;
	primaryName?: string;
	secondaryName?: string;
	trailing?: JSX.Element;
	nameTestId?: string;
}) {
	const status = () => availabilityRowStatus(props.entry);
	const showAvailability = () => props.showAvailability ?? true;
	const trailing = children(() => props.trailing);

	return (
		<li
			class={styles.row}
			data-testid={`availability-row-${props.user.id}`}
			data-status={showAvailability() ? status() : undefined}
		>
			{showAvailability() ? <StatusIcon status={status()} /> : null}
			<Avatar user={props.user} size="xxs" />
			<span class={styles.nameBlock} data-testid={props.nameTestId}>
				<span class={[styles.name, "truncate"]}>
					{props.primaryName ?? props.user.username}
				</span>
				{props.secondaryName ? (
					<span class={[styles.secondaryName, "truncate"]}>
						{props.secondaryName}
					</span>
				) : null}
			</span>
			{showAvailability() ? (
				<span class={styles.detail}>
					<AvailabilityRowDetail entry={props.entry} />
					<For each={props.entry?.notes ?? []} keyed={false}>
						{(note) => (
							<span class={styles.note}>
								<Flag size={12} class={styles.noteFlag} /> {note()}
							</span>
						)}
					</For>
				</span>
			) : null}
			{trailing() ? <span class={styles.trailing}>{trailing()}</span> : null}
		</li>
	);
}

/** Shown status of a roster member; no entry means their schedule is not visible to the viewer. */
export function availabilityRowStatus(
	entry?: AvailabilityPanelEntry,
): AvailabilityRowStatus {
	return entry?.availability.status ?? "hidden";
}

/** The availability detail text of one user: free ranges, a busy block or a muted explanation. */
export function AvailabilityRowDetail(props: {
	entry?: AvailabilityPanelEntry;
}) {
	const { t } = useTranslation(["schedule"]);

	return (
		<Show when={props.entry?.availability} keyed>
			{(availability) => {
				switch (availability.status) {
					case "available":
					case "partial":
						return <RangesText ranges={availability.ranges} />;
					case "unavailable":
						return (
							<span class={styles.detailText}>
								{t("schedule:team.notAvailable")}
							</span>
						);
					case "unknown":
						return (
							<span class={styles.detailText}>
								{t("schedule:team.noSchedule")}
							</span>
						);
					case "busy":
						return (
							<span class={styles.busy}>
								<span class={styles.busyName}>
									{availability.block.name ?? t("schedule:commitment.scrim")}
								</span>
							</span>
						);
				}
			}}
		</Show>
	);
}

/** The event's estimated window as a localized time range, e.g. "Tue, Aug 25, 10:32 AM – 2:32 PM (estimated)". */
export function AvailabilityWindowText(props: {
	window: NonNullable<AvailabilityPanelData["window"]>;
}) {
	const { t } = useTranslation(["schedule"]);
	const { formatter } = useDateTimeFormat({
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});

	return (
		<span class={styles.windowText}>
			{formatter().formatRange(props.window.startsAt, props.window.endsAt)} (
			{t("schedule:registration.estimated")})
		</span>
	);
}

/** Counts by status, e.g. "2 available · 1 partial · 1 out". */
export function AvailabilitySummary(props: {
	statuses: Array<AvailabilityRowStatus>;
	class?: string;
}) {
	const { t } = useTranslation(["schedule"]);

	const parts = () => {
		const counts = { available: 0, partial: 0, out: 0, unknown: 0 };
		for (const status of props.statuses) {
			if (status === "available") counts.available++;
			else if (status === "partial") counts.partial++;
			else if (status === "unavailable" || status === "busy") counts.out++;
			else counts.unknown++;
		}

		return (["available", "partial", "out", "unknown"] as const).flatMap(
			(key) =>
				counts[key] > 0
					? [
							t(`schedule:registration.summary.${key}`, {
								amount: counts[key],
							}),
						]
					: [],
		);
	};

	return (
		<span class={[styles.summary, props.class]}>{parts().join(" · ")}</span>
	);
}

/** A green dot per available member and a yellow dot per partially available one; other statuses show no dot. */
export function AvailabilityStatusDots(props: {
	statuses: Array<AvailabilityRowStatus>;
}) {
	const shown = () => [
		...props.statuses.filter((status) => status === "available"),
		...props.statuses.filter((status) => status === "partial"),
	];

	return (
		<Show when={shown().length > 0}>
			<span class={styles.dots}>
				<For each={shown()} keyed={false}>
					{(status) => <span class={styles.dot} data-status={status()} />}
				</For>
			</span>
		</Show>
	);
}

function RangesText(props: { ranges: Array<TimeRange> }) {
	const rangeText = useRangeText();

	return (
		<span class={styles.ranges}>
			<For each={props.ranges} keyed={false}>
				{(range, index) => (
					<span class={styles.range}>
						{index > 0 ? "· " : null}
						{rangeText(range())}
					</span>
				)}
			</For>
		</span>
	);
}

function StatusIcon(props: { status: AvailabilityRowStatus }) {
	return (
		<span class={styles.statusCircle} data-status={props.status}>
			{statusGlyph(props.status)}
		</span>
	);
}

function statusGlyph(status: AvailabilityRowStatus) {
	switch (status) {
		case "available":
			return <Check size={15} strokeWidth={3} class={styles.iconAvailable} />;
		case "partial":
			return <Clock size={13} strokeWidth={3} class={styles.iconPartial} />;
		case "unavailable":
			return <X size={15} strokeWidth={3} class={styles.iconUnavailable} />;
		case "busy":
			return (
				<CalendarX size={13} strokeWidth={3} class={styles.iconUnavailable} />
			);
		case "unknown":
			return <Ellipsis size={15} strokeWidth={3} class={styles.iconUnknown} />;
		case "hidden":
			return <EyeOff size={13} strokeWidth={3} class={styles.iconUnknown} />;
	}
}
