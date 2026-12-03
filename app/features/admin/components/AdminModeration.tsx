import { Link } from "react-router";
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
export function AdminCancels({
	cancels,
}: {
	cancels: NonNullable<AdminLoaderData["cancels"]>;
}) {
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<div className="stack lg">
			<SendouSection
				title={seasonTitle("Most nominated in cancels", cancels.season)}
			>
				{cancels.topUsers.length === 0 ? (
					<p className="text-lighter text-sm">
						Nobody has been nominated in a cancel this season
					</p>
				) : (
					<Table noRowHover>
						<thead>
							<tr>
								<th>User</th>
								<th>Nominations</th>
								<th>Latest reason naming them</th>
							</tr>
						</thead>
						<tbody>
							{cancels.topUsers.map((user) => (
								<tr key={user.id}>
									<td>
										<UserLink user={user} to={userAdminPage(user)} />
									</td>
									<td>
										{cancels.season !== null ? (
											<Link
												to={userSeasonCanceledMatchesPage({
													user,
													season: cancels.season,
												})}
												className="font-bold"
											>
												{user.cancelCount}
											</Link>
										) : (
											user.cancelCount
										)}
									</td>
									<td>
										<div className={styles.textCell}>
											<div className={styles.clamped}>{user.latestReason}</div>
											<div className="text-lighter text-xxs">
												<Link to={sendouQMatchPage(user.latestMatchId)}>
													#{user.latestMatchId}
												</Link>{" "}
												·{" "}
												{formatDistanceToNow(user.latestReportedAt, {
													addSuffix: true,
												})}
											</div>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
			</SendouSection>
			<SendouSection title="Latest cancels">
				{cancels.recent.length === 0 ? (
					<p className="text-lighter text-sm">No canceled matches</p>
				) : (
					<ul className={styles.list}>
						{cancels.recent.map((match) => (
							<li key={match.id} className="stack sm">
								<div className="text-sm">
									<Link to={sendouQMatchPage(match.id)} className="font-bold">
										#{match.id}
									</Link>{" "}
									<span className="text-lighter">
										·{" "}
										{formatDistanceToNow(match.canceledAt, { addSuffix: true })}
									</span>
								</div>
								<CancelReportsSummary cancelReports={match.cancelReports} />
							</li>
						))}
					</ul>
				)}
			</SendouSection>
		</div>
	);
}

/** The season's most reported users and the latest reports, read-only. */
export function AdminReports({
	reports,
}: {
	reports: NonNullable<AdminLoaderData["reports"]>;
}) {
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<div className="stack lg">
			<SendouSection title={seasonTitle("Most reported", reports.season)}>
				{reports.topUsers.length === 0 ? (
					<p className="text-lighter text-sm">
						Nobody has been reported this season
					</p>
				) : (
					<Table noRowHover>
						<thead>
							<tr>
								<th>User</th>
								<th>Reports</th>
								<th>Latest report</th>
							</tr>
						</thead>
						<tbody>
							{reports.topUsers.map((user) => (
								<tr key={user.id}>
									<td>
										<UserLink user={user} to={userAdminPage(user)} />
									</td>
									<td className="font-bold">{user.reportCount}</td>
									<td>
										<div className={styles.textCell}>
											<div className="font-semi-bold">
												{
													USER_REPORT_CATEGORY_LABELS[
														user.latestReport.category
													]
												}
											</div>
											<div className={styles.clamped}>
												{user.latestReport.description}
											</div>
											<div className="text-lighter text-xxs">
												{formatDistanceToNow(user.latestReport.createdAt, {
													addSuffix: true,
												})}
											</div>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
			</SendouSection>
			<SendouSection title="Latest reports">
				{reports.recent.length === 0 ? (
					<p className="text-lighter text-sm">No reports</p>
				) : (
					<ul className={styles.list}>
						{reports.recent.map((report) => (
							<li key={report.id} className="stack sm">
								<div className={styles.reportHeader}>
									<UserLink
										user={report.reporter}
										to={userAdminPage(report.reporter)}
									/>
									<span className="text-lighter">reported</span>
									<UserLink
										user={report.reported}
										to={userAdminPage(report.reported)}
									/>
									<span className="text-lighter">
										·{" "}
										{formatDistanceToNow(report.createdAt, { addSuffix: true })}
									</span>
								</div>
								<div className="text-sm">
									<span className="font-semi-bold">
										{USER_REPORT_CATEGORY_LABELS[report.category]}
									</span>
									{report.matchId !== null ? (
										<>
											{" "}
											·{" "}
											<Link to={sendouQMatchPage(report.matchId)}>
												SendouQ match #{report.matchId}
											</Link>
										</>
									) : null}
								</div>
								<p className={styles.description}>{report.description}</p>
							</li>
						))}
					</ul>
				)}
			</SendouSection>
		</div>
	);
}

function seasonTitle(title: string, season: number | null) {
	return season === null ? title : `${title} in season ${season}`;
}
