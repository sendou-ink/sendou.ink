import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { dayToX, LineChart } from "~/components/LineChart";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { UserLink } from "~/components/UserLink";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useKeyedMutation, useMutation } from "~/hooks/useMutation";
import * as mutations from "../api/voice-dashboard-mutations";
import * as queries from "../api/voice-dashboard-queries";
import { VOICE_PLATFORMS } from "../voice-constants";
import styles from "./admin_.voice.module.css";

export const route = defineFileRoute("/admin/voice", {
	preload: () => void queries.voiceDashboard(),
});

export default function AdminVoicePage() {
	useMetaTags(() => ({ title: "Voice beta" }));
	const data = createMemo(() => queries.voiceDashboard());

	return (
		<Main class="stack xl">
			<h1>Voice beta</h1>
			<Status data={data()} />
			<Cost cost={data().cost} />
			<Features features={data().features} cost={data().cost} />
			<LiveRooms liveRooms={data().liveRooms} />
			<p class="text-lighter text-sm">
				The panels below cover the last {data().statsDays} days.
			</p>
			<PlayerAdoption playerAdoption={data().playerAdoption} />
			<Adoption adoption={data().adoption} />
			<VoiceChatPreferences
				voiceChatPreferences={data().voiceChatPreferences}
			/>
			<Platforms platforms={data().platforms} />
			<LeaveReasons leaveReasons={data().leaveReasons} />
			<Errors
				errorCounts={data().errorCounts}
				latestErrors={data().latestErrors}
			/>
			<Feedback
				ratings={data().ratings}
				feedbackComments={data().feedbackComments}
			/>
		</Main>
	);
}

function Status(props: { data: queries.VoiceDashboardData }) {
	const setVoiceDisabled = useMutation(mutations.setVoiceDisabled);

	return (
		<section class="stack sm">
			<h2>Status</h2>
			<dl class={styles.facts}>
				<dt>Daily configured</dt>
				<dd>{props.data.isConfigured ? "Yes" : "No"}</dd>
				<dt>Kill switch</dt>
				<dd>{props.data.isDisabled ? "On (voice disabled)" : "Off"}</dd>
				<dt>Available to users</dt>
				<dd>{props.data.available ? "Yes" : "No"}</dd>
			</dl>
			<div>
				{props.data.isDisabled ? (
					<SendouButton
						isPending={setVoiceDisabled.pending()}
						onClick={() => void setVoiceDisabled(false)}
					>
						Enable voice
					</SendouButton>
				) : (
					<FormWithConfirm
						dialogHeading="Disable voice for everyone?"
						description="Nobody can join a call until it is enabled again. People already in a call stay until they leave."
						submitButtonText="Disable"
						onConfirm={() => void setVoiceDisabled(true)}
					>
						<SendouButton
							variant="destructive"
							isPending={setVoiceDisabled.pending()}
						>
							Disable voice
						</SendouButton>
					</FormWithConfirm>
				)}
			</div>
		</section>
	);
}

function Cost(props: { cost: queries.VoiceDashboardData["cost"] }) {
	const usedShare = () =>
		Math.min(1, props.cost.monthCostUsd / props.cost.budgetUsd);

	return (
		<section class="stack sm">
			<h2>Cost this month</h2>
			<dl class={styles.facts}>
				<dt>Participant-minutes</dt>
				<dd>
					{formatNumber(props.cost.monthMinutes)} (
					{formatNumber(props.cost.freeMinutes)} free)
				</dd>
				<dt>Cost so far</dt>
				<dd>{formatUsd(props.cost.monthCostUsd)}</dd>
				<dt>Projected month end</dt>
				<dd>{formatUsd(props.cost.projectedCostUsd)}</dd>
				<dt>Budget</dt>
				<dd>{formatUsd(props.cost.budgetUsd)}, voice turns off once reached</dd>
			</dl>
			<meter
				class={styles.budgetMeter}
				min={0}
				max={1}
				low={0.6}
				high={0.85}
				optimum={0}
				value={usedShare()}
				aria-label="Share of the monthly budget used"
			/>
		</section>
	);
}

const FEATURE_NAMES = {
	SENDOUQ: "SendouQ",
	LOBBIES: "Lobbies",
	TOURNAMENTS: "Tournaments",
	LFG: "Tournament LFG",
} as const;

function Features(props: {
	features: queries.VoiceDashboardData["features"];
	cost: queries.VoiceDashboardData["cost"];
}) {
	const setFeatureDisabled = useKeyedMutation(
		mutations.setVoiceFeatureDisabled,
	);

	return (
		<section class="stack sm">
			<h2>Features</h2>
			<p class="text-lighter text-sm">
				Participant-minutes this month and the share of the monthly budget each
				feature has used.
			</p>
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Feature</th>
						<th>Minutes</th>
						<th>Share of budget</th>
						<th>Kill switch</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.features} keyed={(row) => row.feature}>
						{(row) => (
							<tr>
								<td>{FEATURE_NAMES[row().feature]}</td>
								<td>{formatNumber(row().monthMinutes)}</td>
								<td>
									<meter
										class={styles.featureMeter}
										min={0}
										max={1}
										low={0.3}
										high={0.6}
										optimum={0}
										value={Math.min(
											1,
											row().monthMinutes / props.cost.budgetMinutes,
										)}
										aria-label={`Share of the monthly budget used by ${FEATURE_NAMES[row().feature]}`}
									/>{" "}
									{percent(row().monthMinutes, props.cost.budgetMinutes)}
								</td>
								<td>
									{row().isDisabled ? (
										<SendouButton
											size="small"
											isPending={setFeatureDisabled.isPendingFor(row().feature)}
											onClick={() =>
												void setFeatureDisabled(row().feature, {
													feature: row().feature,
													isDisabled: false,
												})
											}
										>
											Enable
										</SendouButton>
									) : (
										<FormWithConfirm
											dialogHeading={`Disable voice in ${FEATURE_NAMES[row().feature]}?`}
											description="Nobody can join its calls until it is enabled again. People already in a call stay until they leave."
											submitButtonText="Disable"
											onConfirm={() =>
												void setFeatureDisabled(row().feature, {
													feature: row().feature,
													isDisabled: true,
												})
											}
										>
											<SendouButton
												size="small"
												variant="destructive"
												isPending={setFeatureDisabled.isPendingFor(
													row().feature,
												)}
											>
												Disable
											</SendouButton>
										</FormWithConfirm>
									)}
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function LiveRooms(props: {
	liveRooms: queries.VoiceDashboardData["liveRooms"];
}) {
	return (
		<section class="stack sm">
			<h2>Live now</h2>
			{props.liveRooms.length === 0 ? (
				<p class="text-lighter">Nobody is in a voice call.</p>
			) : (
				<table class={styles.table}>
					<thead>
						<tr>
							<th>Room</th>
							<th>Type</th>
							<th>People</th>
						</tr>
					</thead>
					<tbody>
						<For each={props.liveRooms} keyed={(room) => room.roomId}>
							{(room) => (
								<tr>
									<td>{room().roomId}</td>
									<td>{room().type ?? "?"}</td>
									<td>{room().userIds.length}</td>
								</tr>
							)}
						</For>
					</tbody>
				</table>
			)}
		</section>
	);
}

function Adoption(props: { adoption: queries.VoiceDashboardData["adoption"] }) {
	const series = () =>
		Object.entries(R.groupBy(props.adoption, (row) => row.type)).map(
			([type, rows]) => ({
				label: type,
				points: rows.map((row) => ({
					x: dayToX(Temporal.PlainDate.from(row.day)),
					y: Math.round((row.voiceRoomCount / row.roomCount) * 100),
				})),
			}),
		);
	const canChart = () => series().some((entry) => entry.points.length >= 2);

	return (
		<section class="stack sm">
			<h2>Room adoption</h2>
			<p class="text-lighter text-sm">
				Share of new rooms where at least one person connected to voice.
			</p>
			{canChart() ? (
				<LineChart
					series={series()}
					xAxis={{ type: "date" }}
					formatValue={(value) => `${value}%`}
					interactive
					ariaLabel="Share of rooms with voice per day"
				/>
			) : null}
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Day</th>
						<th>Type</th>
						<th>Rooms</th>
						<th>With voice</th>
						<th>2+ connected</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.adoption} keyed={(row) => `${row.day}-${row.type}`}>
						{(row) => (
							<tr>
								<td>{row().day}</td>
								<td>{row().type}</td>
								<td>{row().roomCount}</td>
								<td>
									{row().voiceRoomCount} (
									{percent(row().voiceRoomCount, row().roomCount)})
								</td>
								<td>
									{row().conversationRoomCount} (
									{percent(row().conversationRoomCount, row().roomCount)})
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function PlayerAdoption(props: {
	playerAdoption: queries.VoiceDashboardData["playerAdoption"];
}) {
	const series = () => {
		const willing = props.playerAdoption.filter((row) => row.vc !== "NO");

		return Object.entries(R.groupBy(willing, (row) => row.roomType)).map(
			([type, rows]) => ({
				label: type,
				points: Object.entries(R.groupBy(rows, (row) => row.day)).map(
					([day, dayRows]) => ({
						x: dayToX(Temporal.PlainDate.from(day)),
						y: Math.round(
							(R.sumBy(dayRows, (row) => row.connectedCount) /
								R.sumBy(dayRows, (row) => row.playerCount)) *
								100,
						),
					}),
				),
			}),
		);
	};
	const canChart = () => series().some((entry) => entry.points.length >= 2);
	const totals = () =>
		R.sortBy(
			Object.values(
				R.groupBy(props.playerAdoption, (row) => `${row.roomType}-${row.vc}`),
			).map((rows) => ({
				roomType: rows[0].roomType,
				vc: rows[0].vc,
				playerCount: R.sumBy(rows, (row) => row.playerCount),
				connectedCount: R.sumBy(rows, (row) => row.connectedCount),
			})),
			(row) => row.roomType,
			(row) => row.vc,
		);

	return (
		<section class="stack sm">
			<h2>Player adoption</h2>
			<p class="text-lighter text-sm">
				Share of players in new rooms who connected to voice, counting only
				those whose voice chat setting is "yes" or "listen only". Uses the
				players' current setting, which may have changed since the match.
			</p>
			{canChart() ? (
				<LineChart
					series={series()}
					xAxis={{ type: "date" }}
					formatValue={(value) => `${value}%`}
					interactive
					ariaLabel="Share of willing players who connected to voice per day"
				/>
			) : null}
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Type</th>
						<th>Voice chat setting</th>
						<th>Players</th>
						<th>Connected</th>
					</tr>
				</thead>
				<tbody>
					<For each={totals()} keyed={(row) => `${row.roomType}-${row.vc}`}>
						{(row) => (
							<tr>
								<td>{row().roomType}</td>
								<td>{row().vc}</td>
								<td>{row().playerCount}</td>
								<td>
									{row().connectedCount} (
									{percent(row().connectedCount, row().playerCount)})
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function VoiceChatPreferences(props: {
	voiceChatPreferences: queries.VoiceDashboardData["voiceChatPreferences"];
}) {
	return (
		<section class="stack sm">
			<h2>Joins by voice chat setting</h2>
			<p class="text-lighter text-sm">
				The joiner's own setting at the time they joined.
			</p>
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Setting</th>
						<th>Joins</th>
						<th>Connected</th>
						<th>Users</th>
						<th>Turned mic on</th>
						<th>Mic-on time</th>
					</tr>
				</thead>
				<tbody>
					<For
						each={props.voiceChatPreferences}
						keyed={(row) => row.vcPreference}
					>
						{(row) => (
							<tr>
								<td>{row().vcPreference}</td>
								<td>{row().joinCount}</td>
								<td>{percent(row().connectedCount, row().joinCount)}</td>
								<td>{row().uniqueUserCount}</td>
								<td>{percent(row().talkedCount, row().connectedCount)}</td>
								<td>{formatMinutes(row().talkSeconds)}</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function Platforms(props: {
	platforms: queries.VoiceDashboardData["platforms"];
}) {
	return (
		<section class="stack sm">
			<h2>Join funnel and quality</h2>
			<div class="overflow-x-auto">
				<table class={styles.table}>
					<thead>
						<tr>
							<th>Platform</th>
							<th>Joins</th>
							<th>Connected</th>
							<th>Stayed &gt; 1 min</th>
							<th>Users</th>
							<th>Avg length</th>
							<th>Low quality</th>
							<th>Bad network</th>
							<th>Push-to-talk</th>
						</tr>
					</thead>
					<tbody>
						<For each={props.platforms} keyed={(row) => row.platform}>
							{(row) => (
								<tr>
									<td>{row().platform}</td>
									<td>{row().joinCount}</td>
									<td>{percent(row().connectedCount, row().joinCount)}</td>
									<td>{percent(row().stayedCount, row().joinCount)}</td>
									<td>{row().uniqueUserCount}</td>
									<td>{formatMinutes(row().averageSeconds)}</td>
									<td>{formatMinutes(row().lowQualitySeconds)}</td>
									<td>
										{percent(row().badNetworkCount, row().connectedCount)}
									</td>
									<td>
										{percent(row().pushToTalkCount, row().connectedCount)}
									</td>
								</tr>
							)}
						</For>
					</tbody>
				</table>
			</div>
		</section>
	);
}

function LeaveReasons(props: {
	leaveReasons: queries.VoiceDashboardData["leaveReasons"];
}) {
	const reasons = () =>
		R.unique(props.leaveReasons.map((row) => row.leaveReason));
	const countOf = (reason: string | null, platform: string) =>
		props.leaveReasons.find(
			(row) => row.leaveReason === reason && row.platform === platform,
		)?.count ?? 0;

	return (
		<section class="stack sm">
			<h2>Leave reasons</h2>
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Reason</th>
						{VOICE_PLATFORMS.map((platform) => (
							<th>{platform}</th>
						))}
					</tr>
				</thead>
				<tbody>
					<For each={reasons()}>
						{(reason) => (
							<tr>
								<td>{reason}</td>
								{VOICE_PLATFORMS.map((platform) => (
									<td>{countOf(reason, platform)}</td>
								))}
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

function Errors(props: {
	errorCounts: queries.VoiceDashboardData["errorCounts"];
	latestErrors: queries.VoiceDashboardData["latestErrors"];
}) {
	return (
		<section class="stack sm">
			<h2>Client errors</h2>
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Kind</th>
						<th>Platform</th>
						<th>Count</th>
					</tr>
				</thead>
				<tbody>
					<For
						each={props.errorCounts}
						keyed={(row) => `${row.kind}-${row.platform}`}
					>
						{(row) => (
							<tr>
								<td>{row().kind}</td>
								<td>{row().platform}</td>
								<td>{row().count}</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
			<h3>Latest</h3>
			<ul class="stack sm">
				<For each={props.latestErrors} keyed={(error) => error.id}>
					{(error) => (
						<li class={styles.listRow}>
							<UserLink user={error().user} />
							<span>
								{error().kind} · {error().platform}
							</span>
							<span class="text-lighter text-xs">
								<LocaleTime
									date={error().createdAt}
									inline
									options={{
										month: "numeric",
										day: "numeric",
										hour: "numeric",
										minute: "numeric",
									}}
								/>
							</span>
							{error().detail ? (
								<span class="text-lighter text-xs">{error().detail}</span>
							) : null}
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

function Feedback(props: {
	ratings: queries.VoiceDashboardData["ratings"];
	feedbackComments: queries.VoiceDashboardData["feedbackComments"];
}) {
	const total = () => R.sumBy(props.ratings, (row) => row.count);
	const averageText = () =>
		total() === 0
			? null
			: `, average ${(R.sumBy(props.ratings, (row) => row.rating * row.count) / total()).toFixed(2)} / 5`;

	return (
		<section class="stack sm">
			<h2>Feedback</h2>
			<p>
				{total()} answers
				{averageText()}
			</p>
			<table class={styles.table}>
				<thead>
					<tr>
						<th>Rating</th>
						<th>Answers</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.ratings} keyed={(row) => row.rating}>
						{(row) => (
							<tr>
								<td>{row().rating}</td>
								<td>{row().count}</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
			<h3>Latest comments</h3>
			<ul class="stack sm">
				<For each={props.feedbackComments} keyed={(feedback) => feedback.id}>
					{(feedback) => (
						<li class="stack xs">
							<div class={styles.listRow}>
								<UserLink user={feedback().user} />
								<span>
									{feedback().rating} / 5 · {feedback().roomType} ·{" "}
									{feedback().platform}
								</span>
							</div>
							<p class="whitespace-pre-wrap">{feedback().comment}</p>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

function percent(count: number, total: number) {
	if (total === 0) return "-";

	return `${Math.round((count / total) * 100)}%`;
}

function formatMinutes(seconds: number | null) {
	if (seconds === null) return "-";

	return `${(seconds / 60).toFixed(1)} min`;
}

function formatNumber(value: number) {
	return String(Math.round(value));
}

function formatUsd(value: number) {
	return `$${value.toFixed(2)}`;
}
