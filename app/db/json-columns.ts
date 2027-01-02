/**
 * Which columns the dialect parses as JSON; other text stays a plain string even if JSON-shaped. The type checker keeps
 * the list in sync with `tables.ts`: a column typed as an object is an error until it is listed here, and so is a listed
 * one that isn't.
 */
import type { Tables } from "./tables";

const JSON_COLUMN_RECORD: Record<JsonColumn<Tables>, true> = {
	"AllTeam.customTheme": true,
	"AllTeam.mapModePreferences": true,
	"Build.abilities": true,
	"Build.modes": true,
	"CalendarEvent.tags": true,
	"HelpdeskPost.fields": true,
	"IngestedMatch.data": true,
	"LFGPost.languages": true,
	"LFGPost.teamMemberIds": true,
	"Lobby.mapPool": true,
	"Lobby.modes": true,
	"LobbySet.rolledWeapons": true,
	"MapNoteTab.weapons": true,
	"ModActionLog.metadata": true,
	"Notification.meta": true,
	"NotificationUserSubscription.subscription": true,
	"SplatoonPlayer.peakXp": true,
	"Team.customTheme": true,
	"Team.mapModePreferences": true,
	"Tournament.castAccounts": true,
	"Tournament.castedMatchesInfo": true,
	"Tournament.preparedMaps": true,
	"Tournament.seedingSnapshot": true,
	"Tournament.settings": true,
	"TournamentAuditLog.metadata": true,
	"TournamentBroadcast.settings": true,
	"TournamentBroadcast.state": true,
	"TournamentMatch.opponentOne": true,
	"TournamentMatch.opponentTwo": true,
	"TournamentOrganization.socials": true,
	"TournamentOrganizationSeries.substringMatches": true,
	"TournamentResult.setResults": true,
	"TournamentRound.maps": true,
	"TournamentStage.settings": true,
	"TournamentStation.castAccount": true,
	"TournamentTeam.activeRosterUserIds": true,
	"User.buildSorting": true,
	"User.customTheme": true,
	"User.hiddenCardStats": true,
	"User.languages": true,
	"User.mapModePreferences": true,
	"User.preferences": true,
	"User.pronouns": true,
	"User.unverifiedPeakXP": true,
	"User.weaponPool": true,
	"UserAvatarAccessory.placement": true,
	"UserBroadcastSetup.obsAudio": true,
	"UserWidget.widget": true,
};

/** Every JSON column as "Table.column". */
export const JSON_COLUMNS: ReadonlySet<string> = new Set(
	Object.keys(JSON_COLUMN_RECORD),
);

type JsonColumn<T> = {
	[Table in keyof T & string]: `${Table}.${JsonColumnOf<T[Table]>}`;
}[keyof T & string];

type JsonColumnOf<Row> = {
	[Column in keyof Row & string]-?: IsJson<
		NonNullable<Row[Column]>
	> extends true
		? Column
		: never;
}[keyof Row & string];

type IsJson<Value> = [Value] extends [never]
	? false
	: [Value] extends [Temporal.Instant | Uint8Array]
		? false
		: [Value] extends [object]
			? true
			: false;
