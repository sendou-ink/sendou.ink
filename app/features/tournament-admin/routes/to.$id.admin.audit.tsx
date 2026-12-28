import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { Label } from "~/components/Label";
import { LocaleTime } from "~/components/LocaleTime";
import { Pagination } from "~/components/Pagination";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import {
	TOURNAMENT_AUDIT_LOG_TYPES,
	type TournamentAuditLogType,
} from "~/features/tournament/tournament-constants";
import { useTournament } from "~/features/tournament/tournament-context";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { CommonUser } from "~/utils/kysely.server";
import { tournamentTeamPage } from "~/utils/urls";
import * as queries from "../api/tournament-admin-queries";
import { tournamentAuditSearchParams } from "../tournament-admin-search-params";
import styles from "./to.$id.admin.audit.module.css";

export const route = defineFileRoute("/to/:id/admin/audit", {
	preload: ({ params, location }) =>
		void queries.tournamentAuditLog(
			params.id,
			tournamentAuditSearchParams.parse(new URLSearchParams(location.search)),
		),
});

const WHEN_FORMAT_OPTIONS = {
	day: "numeric",
	month: "numeric",
	year: "numeric",
	hour: "numeric",
	minute: "numeric",
} as const;

export default function TournamentAdminAuditLog(
	props: RouteProps<"/to/:id/admin/audit">,
) {
	const { t } = useTranslation(["tournament"]);
	const filters = useLocationSearchParams(tournamentAuditSearchParams);
	const log = createMemo(() =>
		queries.tournamentAuditLog(props.params.id, filters()),
	);

	const pagination = useSearchParamPagination({
		definition: tournamentAuditSearchParams,
		currentPage: () => log().currentPage,
		pagesCount: () => log().pagesCount,
	});

	return (
		<div class="stack md">
			<AuditLogFilters teams={log().teams} />
			{log().events.length === 0 ? (
				<div class="text-lighter text-sm">
					{t("tournament:admin.audit.empty")}
				</div>
			) : (
				<>
					<Table>
						<thead>
							<tr>
								<th>{t("tournament:admin.audit.column.when")}</th>
								<th>{t("tournament:admin.audit.column.event")}</th>
								<th>{t("tournament:admin.audit.column.team")}</th>
								<th>{t("tournament:admin.audit.column.actor")}</th>
								<th>{t("tournament:admin.audit.column.subject")}</th>
							</tr>
						</thead>
						<tbody>
							<For each={log().events} keyed={(event) => event.id}>
								{(event) => <AuditLogRow event={event()} />}
							</For>
						</tbody>
					</Table>
					{log().pagesCount > 1 ? (
						<Pagination
							currentPage={pagination.currentPage()}
							pagesCount={pagination.pagesCount()}
							nextPage={pagination.nextPage}
							previousPage={pagination.previousPage}
							setPage={pagination.setPage}
						/>
					) : null}
				</>
			)}
		</div>
	);
}

type AuditLogEvent = queries.TournamentAuditLogData["events"][number];

function AuditLogRow(props: { event: AuditLogEvent }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const detail = () => {
		const event = props.event;
		const waiting = t("tournament:stations.board.waiting");

		return typeof event.metadata?.bracketIdx === "number"
			? tournament().bracketsMeta[event.metadata.bracketIdx]?.name
			: event.type === "UPDATE_TOURNAMENT_NAME"
				? (event.metadata?.tournamentName ??
					t("tournament:admin.audit.detail.tournamentNameCleared"))
				: event.type === "MATCH_STATION_CHANGED"
					? t("tournament:admin.audit.detail.stationChange", {
							match: event.metadata?.matchName,
							from: event.metadata?.fromStationName ?? waiting,
							to: event.metadata?.toStationName ?? waiting,
						})
					: event.metadata?.inGameName;
	};

	return (
		<tr>
			<td>
				<LocaleTime
					date={props.event.createdAt}
					options={WHEN_FORMAT_OPTIONS}
					inline
				/>
			</td>
			<td>
				{t(`tournament:admin.audit.event.${props.event.type}`)}
				{detail() ? <div class="text-lighter text-xs">{detail()}</div> : null}
			</td>
			<td>
				{props.event.team ? (
					tournament().teamById(props.event.team.tournamentTeamId) ? (
						<a
							href={tournamentTeamPage({
								tournamentId: tournament().ctx.id,
								tournamentTeamId: props.event.team.tournamentTeamId,
							})}
						>
							{props.event.team.name}
						</a>
					) : (
						props.event.team.name
					)
				) : (
					"-"
				)}
			</td>
			<td>
				<UserCell user={props.event.actor} />
			</td>
			<td>
				<UserCell user={props.event.subject} />
			</td>
		</tr>
	);
}

function UserCell(props: { user: CommonUser | null }) {
	return (
		<Show when={props.user} fallback="-">
			{(user) => <UserLink user={user()} class={styles.userCell} />}
		</Show>
	);
}

function AuditLogFilters(props: {
	teams: Array<{ id: number; name: string }>;
}) {
	const { t } = useTranslation(["tournament"]);
	const [params, setParams] = useSearchParamsTyped(tournamentAuditSearchParams);

	return (
		<div class="stack horizontal sm flex-wrap">
			<div>
				<Label for="auditType">
					{t("tournament:admin.audit.filter.event")}
				</Label>
				<select
					id="auditType"
					value={params().auditType ?? ""}
					onChange={(e) =>
						setParams({
							auditType: e.currentTarget.value
								? (e.currentTarget.value as TournamentAuditLogType)
								: null,
						})
					}
				>
					<option value="" selected={!params().auditType}>
						{t("tournament:admin.audit.filter.allEvents")}
					</option>
					<For each={TOURNAMENT_AUDIT_LOG_TYPES}>
						{(type) => (
							<option value={type} selected={params().auditType === type}>
								{t(`tournament:admin.audit.event.${type}`)}
							</option>
						)}
					</For>
				</select>
			</div>
			<div>
				<Label for="auditTeam">{t("tournament:admin.audit.filter.team")}</Label>
				<select
					id="auditTeam"
					value={params().auditTeam ?? ""}
					onChange={(e) =>
						setParams({
							auditTeam: e.currentTarget.value
								? Number(e.currentTarget.value)
								: null,
						})
					}
				>
					<option value="" selected={!params().auditTeam}>
						{t("tournament:admin.audit.filter.allTeams")}
					</option>
					<For each={props.teams} keyed={(team) => team.id}>
						{(team) => (
							<option
								value={team().id}
								selected={params().auditTeam === team().id}
							>
								{team().name}
							</option>
						)}
					</For>
				</select>
			</div>
		</div>
	);
}
