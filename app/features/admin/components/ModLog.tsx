import { Link } from "react-router";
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
export function ModLog({ modLog }: { modLog: ModLogData }) {
	const pagination = useSearchParamPagination({
		definition: adminSearchParams,
		param: "modLogPage",
		currentPage: modLog.currentPage,
		pagesCount: modLog.pagesCount,
	});

	return (
		<div className="stack md">
			<PeriodSelect months={modLog.months} />
			{modLog.entries.length === 0 ? (
				<p className="text-lighter text-sm">Nothing logged in this period</p>
			) : (
				<>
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
							{modLog.entries.map((entry) => (
								<ModLogRow key={entry.id} entry={entry} />
							))}
						</tbody>
					</Table>
					{modLog.pagesCount > 1 ? <Pagination {...pagination} /> : null}
				</>
			)}
		</div>
	);
}

function PeriodSelect({ months }: { months: string[] }) {
	const [month, setMonth] = useSearchParam(adminSearchParams, "modLogMonth");
	const { formatter } = useDateTimeFormat({
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
	const options =
		month && !months.includes(month)
			? [...months, month].sort((a, b) => b.localeCompare(a))
			: months;

	return (
		<div>
			<Label htmlFor="modLogMonth">Period</Label>
			<select
				id="modLogMonth"
				className={styles.periodSelect}
				value={month ?? ""}
				onChange={(e) => setMonth(e.target.value || null)}
			>
				<option value="">Last 30 days</option>
				{options.map((value) => {
					const [year, monthNumber] = value.split("-").map(Number);

					return (
						<option key={value} value={value}>
							{formatter.format(new Date(Date.UTC(year, monthNumber - 1, 15)))}
						</option>
					);
				})}
			</select>
		</div>
	);
}

function ModLogRow({ entry }: { entry: ModLogEntry }) {
	return (
		<tr>
			<td>
				<LocaleTime
					date={entry.createdAt}
					options={WHEN_FORMAT_OPTIONS}
					inline
				/>
			</td>
			<td>
				{entry.actor ? (
					<UserLink user={entry.actor} className="whitespace-nowrap" />
				) : (
					"-"
				)}
			</td>
			<td>{TYPE_LABELS[entry.type]}</td>
			<td>
				{entry.target ? (
					<UserLink
						user={entry.target}
						to={userAdminPage(entry.target)}
						className="whitespace-nowrap"
					/>
				) : (
					"-"
				)}
			</td>
			<td>
				<div className={styles.details}>
					<ModLogDetails entry={entry} />
				</div>
			</td>
		</tr>
	);
}

function ModLogDetails({ entry }: { entry: ModLogEntry }) {
	const metadata = entry.metadata;

	switch (entry.type) {
		case "BAN_USER":
			return (
				<>
					<div>
						{metadata?.expiresAt ? (
							<>
								Until{" "}
								<LocaleTime
									date={metadata.expiresAt}
									options={WHEN_FORMAT_OPTIONS}
									inline
								/>
							</>
						) : (
							"No end date"
						)}
					</div>
					{metadata?.reason ? (
						<div className="text-lighter">{metadata.reason}</div>
					) : null}
				</>
			);
		case "FORCE_PATRON":
			return (
				<>
					Tier {metadata?.patronTier}
					{metadata?.expiresAt ? (
						<>
							{" "}
							until{" "}
							<LocaleTime
								date={metadata.expiresAt}
								options={DATE_FORMAT_OPTIONS}
								inline
							/>
						</>
					) : null}
				</>
			);
		case "GIVE_ROLE":
			return metadata?.role ? ROLE_LABELS[metadata.role] : null;
		case "UPDATE_FRIEND_CODE":
			return metadata?.friendCode ?? null;
		case "MIGRATE_ACCOUNT":
			return <>Merged in {metadata?.mergedUsername}</>;
		case "CLAIM_PLACEHOLDER":
			return <>Placeholder {metadata?.mergedUsername}</>;
		case "LINK_PLAYER":
			return metadata?.playerId ? (
				<Link to={topSearchPlayerPage(metadata.playerId)}>
					Player #{metadata.playerId}
				</Link>
			) : null;
		case "REMOVE_CHAT_CUSTOM_IMAGE":
			return metadata?.customImage ? (
				<>
					{metadata.customImage.kind === "EMOTE" ? "Emote" : "Sticker"} "
					{metadata.customImage.name}" (#{metadata.customImage.id})
				</>
			) : (
				(metadata?.text ?? null)
			);
		case "ADD_MOD_NOTE":
		case "DELETE_MOD_NOTE":
			return <div className={styles.clamped}>{metadata?.text}</div>;
		default:
			return null;
	}
}
