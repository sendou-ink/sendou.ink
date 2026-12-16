import { For, Show } from "solid-js";
import { SendouSection } from "~/components/elements/Section";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import { CancelReportsSummary } from "~/features/sendouq-match/components/CancelReportsSummary";
import { userSeasonCanceledMatchesPage } from "~/features/user-page/user-page-urls";
import { USER_REPORT_CATEGORY_LABELS } from "~/features/user-report/user-report-constants";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { sendouQMatchPage, userAdminPage } from "~/utils/urls";
import type { AdminLoaderData } from "../loaders/admin.server";
import styles from "./AdminModeration.module.css";

/** The season's most nominated users in SendouQ cancels and the latest cancels, read-only. */
export function AdminCancels(props: {
	cancels: NonNullable<AdminLoaderData["cancels"]>;
}) {
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<div class="stack lg">
			<SendouSection
				title={seasonTitle("Most nominated in cancels", props.cancels.season)}
			>
				<Show
					when={props.cancels.topUsers.length > 0}
					fallback={
						<p class="text-lighter text-sm">
							Nobody has been nominated in a cancel this season
						</p>
					}
				>
					<Table noRowHover>
						<thead>
							<tr>
								<th>User</th>
								<th>Nominations</th>
								<th>Latest reason naming them</th>
							</tr>
						</thead>
						<tbody>
							<For each={props.cancels.topUsers} keyed={(user) => user.id}>
								{(user) => (
									<tr>
										<td>
											<UserLink user={user()} to={userAdminPage(user())} />
										</td>
										<td>
											{props.cancels.season !== null ? (
												<a
													href={userSeasonCanceledMatchesPage({
														user: user(),
														season: props.cancels.season,
													})}
													class="font-bold"
												>
													{user().cancelCount}
												</a>
											) : (
												user().cancelCount
											)}
										</td>
										<td>
											<div class={styles.textCell}>
												<div class={styles.clamped}>{user().latestReason}</div>
												<div class="text-lighter text-xxs">
													<a href={sendouQMatchPage(user().latestMatchId)}>
														#{user().latestMatchId}
													</a>{" "}
													·{" "}
													{formatDistanceToNow(user().latestReportedAt, {
														addSuffix: true,
													})}
												</div>
											</div>
										</td>
									</tr>
								)}
							</For>
						</tbody>
					</Table>
				</Show>
			</SendouSection>
			<SendouSection title="Latest cancels">
				<Show
					when={props.cancels.recent.length > 0}
					fallback={<p class="text-lighter text-sm">No canceled matches</p>}
				>
					<ul class={styles.list}>
						<For each={props.cancels.recent} keyed={(match) => match.id}>
							{(match) => (
								<li class="stack sm">
									<div class="text-sm">
										<a href={sendouQMatchPage(match().id)} class="font-bold">
											#{match().id}
										</a>{" "}
										<span class="text-lighter">
											·{" "}
											{formatDistanceToNow(match().canceledAt, {
												addSuffix: true,
											})}
										</span>
									</div>
									<CancelReportsSummary cancelReports={match().cancelReports} />
								</li>
							)}
						</For>
					</ul>
				</Show>
			</SendouSection>
		</div>
	);
}

/** The season's most reported users and the latest reports, read-only. */
export function AdminReports(props: {
	reports: NonNullable<AdminLoaderData["reports"]>;
}) {
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<div class="stack lg">
			<SendouSection title={seasonTitle("Most reported", props.reports.season)}>
				<Show
					when={props.reports.topUsers.length > 0}
					fallback={
						<p class="text-lighter text-sm">
							Nobody has been reported this season
						</p>
					}
				>
					<Table noRowHover>
						<thead>
							<tr>
								<th>User</th>
								<th>Reports</th>
								<th>Latest report</th>
							</tr>
						</thead>
						<tbody>
							<For each={props.reports.topUsers} keyed={(user) => user.id}>
								{(user) => (
									<tr>
										<td>
											<UserLink user={user()} to={userAdminPage(user())} />
										</td>
										<td class="font-bold">{user().reportCount}</td>
										<td>
											<div class={styles.textCell}>
												<div class="font-semi-bold">
													{
														USER_REPORT_CATEGORY_LABELS[
															user().latestReport.category
														]
													}
												</div>
												<div class={styles.clamped}>
													{user().latestReport.description}
												</div>
												<div class="text-lighter text-xxs">
													{formatDistanceToNow(user().latestReport.createdAt, {
														addSuffix: true,
													})}
												</div>
											</div>
										</td>
									</tr>
								)}
							</For>
						</tbody>
					</Table>
				</Show>
			</SendouSection>
			<SendouSection title="Latest reports">
				<Show
					when={props.reports.recent.length > 0}
					fallback={<p class="text-lighter text-sm">No reports</p>}
				>
					<ul class={styles.list}>
						<For each={props.reports.recent} keyed={(report) => report.id}>
							{(report) => (
								<li class="stack sm">
									<div class={styles.reportHeader}>
										<UserLink
											user={report().reporter}
											to={userAdminPage(report().reporter)}
										/>
										<span class="text-lighter">reported</span>
										<UserLink
											user={report().reported}
											to={userAdminPage(report().reported)}
										/>
										<span class="text-lighter">
											·{" "}
											{formatDistanceToNow(report().createdAt, {
												addSuffix: true,
											})}
										</span>
									</div>
									<div class="text-sm">
										<span class="font-semi-bold">
											{USER_REPORT_CATEGORY_LABELS[report().category]}
										</span>
										<Show when={report().matchId}>
											{(matchId) => (
												<>
													{" "}
													·{" "}
													<a href={sendouQMatchPage(matchId())}>
														SendouQ match #{matchId()}
													</a>
												</>
											)}
										</Show>
									</div>
									<p class={styles.description}>{report().description}</p>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</SendouSection>
		</div>
	);
}

function seasonTitle(title: string, season: number | null) {
	return season === null ? title : `${title} in season ${season}`;
}
