import { revalidate } from "@solidjs/router";
import { Show } from "solid-js";
import { MatchNotesTab } from "~/components/match-page/MatchNotesTab";
import { MatchResultTab } from "~/components/match-page/MatchResultTab";
import { MatchRosterTab } from "~/components/match-page/MatchRosterTab";
import { MatchTabs } from "~/components/match-page/MatchTabs";
import { useUser } from "~/features/auth/core/user";
import { ACTION_TAB_AFTER_MATCH_MADE_SECONDS } from "~/features/sendouq/q-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { databaseTimestampNow } from "~/utils/dates";
import { teamPage } from "~/utils/urls";
import type { SendouQMatchData } from "../api/q-match-queries";
import * as queries from "../api/q-match-queries";
import {
	resolveTimelineMaps,
	resolveTimelineSpChanges,
	resolveTimelineTeams,
} from "../core/match-timeline";
import * as SendouQMatch from "../core/SendouQMatch";
import {
	useSendouQMatch,
	useSendouQMatchReportedWeapons,
} from "../q-match-hooks";
import { SendouQMatchActionTab } from "./SendouQMatchActionTab";

export function SendouQMatchTabs() {
	const user = useUser();
	const data = useSendouQMatch();
	const reportedWeapons = useSendouQMatchReportedWeapons();
	const isStaff = useHasRole("STAFF");
	const { t } = useTranslation(["q"]);

	const match = () => data.match;
	const currentMap = () => SendouQMatch.currentMap(match());

	const userSide = () =>
		SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: user()?.id,
		});
	const isStaffOnly = () => isStaff() && !userSide();
	const ownTeamId = () =>
		userSide() === "ALPHA"
			? match().groupAlpha.id
			: userSide() === "BRAVO"
				? match().groupBravo.id
				: isStaffOnly()
					? null
					: match().groupAlpha.id;

	const score = () => SendouQMatch.score(match());
	const isLocked = () => Boolean(match().isLocked);
	const awaitingConfirmation = () => !isLocked() && score().isDecisive;

	const isParticipant = () => Boolean(userSide());

	const lockedActionTabVisible = () =>
		databaseTimestampNow() <
		match().createdAt + ACTION_TAB_AFTER_MATCH_MADE_SECONDS;

	const matchInProgress = () =>
		!isLocked() && !awaitingConfirmation() && Boolean(currentMap());

	const showActionTab = () =>
		(isParticipant() ||
			(isStaffOnly() && (matchInProgress() || awaitingConfirmation()))) &&
		(matchInProgress() ||
			awaitingConfirmation() ||
			(isLocked() && lockedActionTabVisible()));

	const hasReportedMaps = () =>
		match().mapList.some((m) => m.winnerGroupId !== null);

	const viewerMustConfirmScore = () => {
		const decidingReportedByUserId = [...match().mapList]
			.reverse()
			.find((m) => m.winnerGroupId !== null)?.reportedByUserId;
		const reporterSide = SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: decidingReportedByUserId,
		});

		return (
			awaitingConfirmation() &&
			isParticipant() &&
			reporterSide !== null &&
			reporterSide !== userSide()
		);
	};

	const notesMap = () => {
		const map = currentMap();

		return map && !isLocked() && data.stageIdsWithMapNotes.includes(map.stageId)
			? map
			: undefined;
	};

	const tabs = () => {
		const result: Array<"rosters" | "action" | "notes" | "result"> = [
			"rosters",
		];
		if (showActionTab()) result.push("action");
		if (notesMap()) result.push("notes");
		if (isLocked() || hasReportedMaps()) result.push("result");

		return result;
	};

	const alertTabs = (): Array<"action"> | undefined =>
		viewerMustConfirmScore() ? ["action"] : undefined;

	return (
		<MatchTabs tabs={tabs()} alertTabs={alertTabs()}>
			<MatchRosterTab
				minMembersPerTeam={4}
				canEditSubbedOut={[false, false]}
				teams={[
					{
						team: mapRosterTeam(match().groupAlpha.team),
						defaultName: t("q:match.groupAlpha"),
						members: mapRosterMembers(match().groupAlpha.members),
						tier: match().groupAlpha.tier ?? undefined,
					},
					{
						team: mapRosterTeam(match().groupBravo.team),
						defaultName: t("q:match.groupBravo"),
						members: mapRosterMembers(match().groupBravo.members),
						tier: match().groupBravo.tier ?? undefined,
					},
				]}
			/>
			{showActionTab() ? (
				<SendouQMatchActionTab
					currentMap={currentMap() ?? undefined}
					ownTeamId={ownTeamId()}
					reportedCount={
						match().mapList.filter((m) => m.winnerGroupId !== null).length
					}
					viewerSide={userSide()}
				/>
			) : null}
			<Show when={notesMap()}>
				{(map) => (
					<MatchNotesTab
						stageId={map().stageId}
						// the tab is only shown while the stage has notes
						onDeleted={() => void revalidate(queries.sqMatchDetails.key)}
					/>
				)}
			</Show>
			{isLocked() || hasReportedMaps() ? (
				<MatchResultTab
					teams={resolveTimelineTeams(match(), t)}
					score={{ alpha: score().alphaWins, bravo: score().bravoWins }}
					maps={resolveTimelineMaps(
						match(),
						reportedWeapons(),
						data.ingestedScoreboards,
					)}
					spChanges={resolveTimelineSpChanges(match())}
					isOngoing={!isLocked() && hasReportedMaps()}
				>
					{match().isCanceled && match().cancelAcceptedByUserId ? (
						<p class="text-lighter text-xxs text-center mt-4">
							{t("q:match.canceled.detail", {
								requester: resolveCancelRequesterUsername(match()),
								accepter: resolveCancelAccepterUsername(match()),
							})}
						</p>
					) : null}
				</MatchResultTab>
			) : null}
		</MatchTabs>
	);
}

type MatchData = SendouQMatchData["match"];

function resolveCancelRequesterUsername(match: MatchData) {
	const allMembers = SendouQMatch.allMembers(match);
	return (
		allMembers.find((m) => m.id === match.cancelRequestedByUserId)?.username ??
		"?"
	);
}

function resolveCancelAccepterUsername(match: MatchData) {
	const allMembers = SendouQMatch.allMembers(match);
	return (
		allMembers.find((m) => m.id === match.cancelAcceptedByUserId)?.username ??
		"?"
	);
}

function mapRosterMembers(members: MatchData["groupAlpha"]["members"]) {
	return members.map((member) => ({
		...member,
		weaponPool: member.weapons?.map((w) => w.weaponSplId),
	}));
}

function mapRosterTeam(
	team: {
		id: number;
		name: string;
		customUrl: string;
		avatarUrl: string | null;
	} | null,
) {
	if (!team) return undefined;
	return {
		id: team.id,
		name: team.name,
		url: teamPage(team.customUrl),
		avatar: team.avatarUrl ?? undefined,
	};
}
