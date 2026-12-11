// twin-of: ScrimAvailability.tsx@5497248beafd
import { type Accessor, createMemo, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	AvailabilityMemberRow,
	AvailabilityMemberRows,
	type AvailabilityPanelUser,
	AvailabilityStatusDots,
	AvailabilitySummary,
	AvailabilityWindowText,
	availabilityRowStatus,
} from "~/features/availability/components/RegistrationAvailabilityPanel";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Scrim from "../core/Scrim";
import type { loader as scrimsLoader } from "../loaders/scrims.server";
import type { ScrimPost } from "../scrims-types";
import { requestStarts } from "../scrims-utils";
import styles from "./ScrimAvailability.module.css";

export interface ScrimRosterFit {
	team: { id: number; name: string };
	roster: Array<AvailabilityPanelUser>;
	fit: Scrim.RosterFit;
}

/**
 * How one of the viewer's teams (`teamId`, main by default) fits a post, from the schedules the
 * page loaded; `at` narrows the fit to one start instead of the best on offer. Null when there
 * is nothing to show: no team, a post past the reportable horizon, or a week nobody filled in.
 * Takes its arguments as accessors and returns an accessor of the fit.
 */
export function useRosterFit(options: {
	post: Accessor<ScrimPost>;
	teamId?: Accessor<number | undefined>;
	at?: Accessor<number | null>;
}): Accessor<ScrimRosterFit | null> {
	const data = useLoaderData<typeof scrimsLoader>();

	return createMemo(() => {
		const post = options.post();
		const teamId = options.teamId?.();
		const at = options.at?.();

		const team =
			teamId !== undefined
				? data.teams.find((candidate) => candidate.id === teamId)
				: (data.teams.find((candidate) => candidate.isMainTeam) ??
					data.teams[0]);
		const schedules = data.availability.windows.find(
			(window) => window.id === post.id,
		);
		if (!team || !schedules) return null;

		const roster = Scrim.teamPlayers(team.members);
		const fit = Scrim.rosterFit({
			starts: at ? [at] : requestStarts({ post, now: data.availability.now }),
			members: roster.flatMap((member) => {
				const schedule = schedules.members.find(
					(candidate) => candidate.userId === member.id,
				);

				return schedule ? [schedule] : [];
			}),
		});
		if (!fit) return null;

		return { team, roster, fit };
	});
}

/** The post card's fit stripe: how much of the viewer's roster could play it, details a click away. Left out when none could — a row of zeroes down the page is noise. */
export function ScrimFitStripe(props: { post: ScrimPost }) {
	const { t } = useTranslation(["schedule"]);
	const rosterFit = useRosterFit({ post: () => props.post });

	const shownFit = () => {
		const fit = rosterFit();
		return fit && fit.fit.availableCount !== 0 ? fit : null;
	};

	return (
		<Show when={shownFit()}>
			{(fit) => (
				<SendouPopover
					trigger={
						<SendouButton
							variant="minimal"
							class={styles.stripe}
							testId="scrim-fit-indicator"
						>
							<span class={[styles.stripeTeam, "truncate"]}>
								{fit().team.name}
							</span>
							<AvailabilityStatusDots statuses={rosterStatuses(fit())} />
							<span class={styles.stripeCount}>
								{t("schedule:scrims.availableOfRoster", {
									amount: fit().fit.availableCount,
									total: fit().roster.length,
								})}
							</span>
						</SendouButton>
					}
				>
					<div class={styles.popover}>
						<AvailabilityWindowText window={fit().fit.window} />
						<ScrimAvailabilityRows fit={fit()} />
					</div>
				</SendouPopover>
			)}
		</Show>
	);
}

/** The roster's members and how each of them relates to the scrim being requested. */
export function ScrimAvailabilityRows(props: { fit: ScrimRosterFit }) {
	const entryByUserId = createMemo(
		() => new Map(props.fit.fit.entries.map((entry) => [entry.userId, entry])),
	);

	return (
		<div class={styles.rowsSection}>
			<AvailabilityMemberRows>
				<For each={props.fit.roster} keyed={(member) => member.id}>
					{(member) => (
						<AvailabilityMemberRow
							user={member()}
							entry={entryByUserId().get(member().id)}
						/>
					)}
				</For>
			</AvailabilityMemberRows>
			<AvailabilitySummary statuses={rosterStatuses(props.fit)} />
		</div>
	);
}

/** How each of the roster relates to the scrim, in roster order. */
function rosterStatuses(fit: ScrimRosterFit) {
	const entryByUserId = new Map(
		fit.fit.entries.map((entry) => [entry.userId, entry]),
	);

	return fit.roster.map((member) =>
		availabilityRowStatus(entryByUserId.get(member.id)),
	);
}
