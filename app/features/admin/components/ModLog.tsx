import { For, Match, Show, Switch } from "solid-js";
import { Label } from "~/components/Label";
import { LocaleTime } from "~/components/LocaleTime";
import { Pagination } from "~/components/Pagination";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import { topSearchPlayerPage } from "~/features/top-search/top-search-urls";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useSearchParam } from "~/modules/search-params/hooks";
import { userAdminPage } from "~/utils/urls";
import type { ModActionLogType, ModActionRole } from "../admin-constants";
import { adminSearchParams } from "../admin-search-params";
import type { AdminLoaderData } from "../loaders/admin.server";
import styles from "./ModLog.module.css";

const WHEN_FORMAT_OPTIONS = {
	day: "numeric",
	month: "numeric",
	year: "numeric",
	hour: "numeric",
	minute: "numeric",
} as const;

const DATE_FORMAT_OPTIONS = {
	day: "numeric",
	month: "numeric",
	year: "numeric",
} as const;

const MONTH_FORMAT_OPTIONS = {
	month: "long",
	year: "numeric",
	timeZone: "UTC",
} as const;

const TYPE_LABELS: Record<ModActionLogType, string> = {
	BAN_USER: "Banned",
	UNBAN_USER: "Unbanned",
	ADD_MOD_NOTE: "Added mod note",
	DELETE_MOD_NOTE: "Deleted mod note",
	UPDATE_FRIEND_CODE: "Updated friend code",
	GIVE_ROLE: "Gave role",
	FORCE_PATRON: "Set patron status",
	MIGRATE_ACCOUNT: "Migrated account",
	CLAIM_PLACEHOLDER: "Claimed placeholder",
	LINK_PLAYER: "Linked X Rank player",
	TURN_OFF_NO_SCREEN: "Turned off avoiding Splattercolor Screen",
	REJECT_IMAGE: "Rejected image",
	REMOVE_CHAT_CUSTOM_IMAGE: "Removed sticker or emote",
	REFRESH_PLUS_TIERS: "Refreshed Plus tiers",
	REVOKE_HELPDESK_ACCESS: "Revoked helpdesk access while banned",
};

const ROLE_LABELS: Record<ModActionRole, string> = {
	ARTIST: "Artist",
	VIDEO_ADDER: "Video adder",
	PUBLIC_MAP_NOTE_ADDER: "Public map note adder",
	TOURNAMENT_ORGANIZER: "Tournament organizer",
	API_ACCESS: "API access",
};

type ModLogData = NonNullable<AdminLoaderData["modLog"]>;
type ModLogEntry = ModLogData["entries"][number];

/** What site staff did on the site, by month (the last 30 days by default), a page at a time. */
export function ModLog(props: { modLog: ModLogData }) {
	const pagination = useSearchParamPagination({
		definition: adminSearchParams,
		param: "modLogPage",
		currentPage: () => props.modLog.currentPage,
		pagesCount: () => props.modLog.pagesCount,
	});

	return (
		<div class="stack md">
			<PeriodSelect months={props.modLog.months} />
			<Show
				when={props.modLog.entries.length > 0}
				fallback={
					<p class="text-lighter text-sm">Nothing logged in this period</p>
				}
			>
				<Table>
					<thead>
						<tr>
							<th>When</th>
							<th>Moderator</th>
							<th>Action</th>
							<th>User</th>
							<th>Details</th>
						</tr>
					</thead>
					<tbody>
						<For each={props.modLog.entries} keyed={(entry) => entry.id}>
							{(entry) => <ModLogRow entry={entry()} />}
						</For>
					</tbody>
				</Table>
				{props.modLog.pagesCount > 1 ? (
					<Pagination
						currentPage={pagination.currentPage()}
						pagesCount={pagination.pagesCount()}
						nextPage={pagination.nextPage}
						previousPage={pagination.previousPage}
						setPage={pagination.setPage}
					/>
				) : null}
			</Show>
		</div>
	);
}

function PeriodSelect(props: { months: string[] }) {
	const [month, setMonth] = useSearchParam(adminSearchParams, "modLogMonth");
	const { formatter } = useDateTimeFormat(MONTH_FORMAT_OPTIONS);
	const options = () => {
		const selected = month();

		return selected && !props.months.includes(selected)
			? [...props.months, selected].sort((a, b) => b.localeCompare(a))
			: props.months;
	};

	return (
		<div>
			<Label for="modLogMonth">Period</Label>
			<select
				id="modLogMonth"
				class={styles.periodSelect}
				value={month() ?? ""}
				onChange={(e) => setMonth(e.currentTarget.value || null)}
			>
				<option value="" selected={!month()}>
					Last 30 days
				</option>
				<For each={options()}>
					{(value) => (
						<option value={value} selected={month() === value}>
							{formatter().format(monthMidpoint(value))}
						</option>
					)}
				</For>
			</select>
		</div>
	);
}

function monthMidpoint(yearMonth: string) {
	const [year, monthNumber] = yearMonth.split("-").map(Number);

	return new Date(Date.UTC(year, monthNumber - 1, 15));
}

function ModLogRow(props: { entry: ModLogEntry }) {
	return (
		<tr>
			<td>
				<LocaleTime
					date={props.entry.createdAt}
					options={WHEN_FORMAT_OPTIONS}
					inline
				/>
			</td>
			<td>
				<Show when={props.entry.actor} fallback="-">
					{(actor) => <UserLink user={actor()} class="whitespace-nowrap" />}
				</Show>
			</td>
			<td>{TYPE_LABELS[props.entry.type]}</td>
			<td>
				<Show when={props.entry.target} fallback="-">
					{(target) => (
						<UserLink
							user={target()}
							to={userAdminPage(target())}
							class="whitespace-nowrap"
						/>
					)}
				</Show>
			</td>
			<td>
				<div class={styles.details}>
					<ModLogDetails entry={props.entry} />
				</div>
			</td>
		</tr>
	);
}

function ModLogDetails(props: { entry: ModLogEntry }) {
	const metadata = () => props.entry.metadata;

	return (
		<Switch>
			<Match when={props.entry.type === "BAN_USER"}>
				<div>
					<Show when={metadata()?.expiresAt} fallback="No end date">
						{(expiresAt) => (
							<>
								Until{" "}
								<LocaleTime
									date={expiresAt()}
									options={WHEN_FORMAT_OPTIONS}
									inline
								/>
							</>
						)}
					</Show>
				</div>
				<Show when={metadata()?.reason}>
					{(reason) => <div class="text-lighter">{reason()}</div>}
				</Show>
			</Match>
			<Match when={props.entry.type === "FORCE_PATRON"}>
				Tier {metadata()?.patronTier}
				<Show when={metadata()?.expiresAt}>
					{(expiresAt) => (
						<>
							{" "}
							until{" "}
							<LocaleTime
								date={expiresAt()}
								options={DATE_FORMAT_OPTIONS}
								inline
							/>
						</>
					)}
				</Show>
			</Match>
			<Match when={props.entry.type === "GIVE_ROLE"}>
				<Show when={metadata()?.role}>
					{(role) => <>{ROLE_LABELS[role()]}</>}
				</Show>
			</Match>
			<Match when={props.entry.type === "UPDATE_FRIEND_CODE"}>
				{metadata()?.friendCode ?? null}
			</Match>
			<Match when={props.entry.type === "MIGRATE_ACCOUNT"}>
				Merged in {metadata()?.mergedUsername}
			</Match>
			<Match when={props.entry.type === "CLAIM_PLACEHOLDER"}>
				Placeholder {metadata()?.mergedUsername}
			</Match>
			<Match when={props.entry.type === "LINK_PLAYER"}>
				<Show when={metadata()?.playerId}>
					{(playerId) => (
						<a href={topSearchPlayerPage(playerId())}>Player #{playerId()}</a>
					)}
				</Show>
			</Match>
			<Match when={props.entry.type === "REMOVE_CHAT_CUSTOM_IMAGE"}>
				<Show
					when={metadata()?.customImage}
					fallback={metadata()?.text ?? null}
				>
					{(customImage) => (
						<>
							{customImage().kind === "EMOTE" ? "Emote" : "Sticker"} "
							{customImage().name}" (#{customImage().id})
						</>
					)}
				</Show>
			</Match>
			<Match
				when={
					props.entry.type === "ADD_MOD_NOTE" ||
					props.entry.type === "DELETE_MOD_NOTE"
				}
			>
				<div class={styles.clamped}>{metadata()?.text}</div>
			</Match>
		</Switch>
	);
}
