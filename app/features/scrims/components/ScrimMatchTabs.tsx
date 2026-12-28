import { MatchResultTab } from "~/components/match-page/MatchResultTab";
import { MatchRosterTab } from "~/components/match-page/MatchRosterTab";
import { MatchTabs, TAB_KEYS } from "~/components/match-page/MatchTabs";
import type { TimelineMap } from "~/components/match-page/MatchTimeline";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToJavascriptTimestamp } from "~/utils/dates";
import { teamPage } from "~/utils/urls";
import type { ScrimMapByMapData } from "../api/scrim-match-queries";
import * as Scrim from "../core/Scrim";
import { useScrimMapByMap, useScrimMatch } from "../scrims-hooks";
import type { ScrimPost } from "../scrims-types";
import { ScrimMatchActionTab } from "./ScrimMatchActionTab";
import { ScrimMatchStatsTab } from "./ScrimMatchStatsTab";

export function ScrimMatchTabs() {
	const { t } = useTranslation(["q"]);
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();

	const acceptedRequest = () => scrim().post.requests[0];

	return (
		<MatchTabs tabs={resolveTabs(mapByMap())}>
			<MatchRosterTab
				minMembersPerTeam={4}
				teams={[
					{
						team: mapTeam(scrim().post.team),
						defaultName: t("q:match.groupAlpha"),
						members: scrim().post.users,
					},
					{
						team: mapTeam(acceptedRequest().team),
						defaultName: t("q:match.groupBravo"),
						members: acceptedRequest().users,
					},
				]}
			/>
			<ScrimMatchActionTab />
			<MatchResultTab
				teams={{
					alpha: {
						name: scrim().post.team
							? Scrim.sideDisplayName(scrim().post)
							: t("q:match.groupAlpha"),
						avatar: scrim().post.team?.avatarUrl ?? undefined,
					},
					bravo: {
						name: acceptedRequest().team
							? Scrim.sideDisplayName(acceptedRequest())
							: t("q:match.groupBravo"),
						avatar: acceptedRequest().team?.avatarUrl ?? undefined,
					},
				}}
				maps={resolveTimelineMaps(
					mapByMap().maps,
					scrim().post,
					acceptedRequest(),
				)}
				isOngoing={!mapByMap().locked && mapByMap().currentMap !== null}
			/>
			<ScrimMatchStatsTab />
		</MatchTabs>
	);
}

function resolveTabs(mapByMap: ScrimMapByMapData) {
	const tabs: Array<(typeof TAB_KEYS)[keyof typeof TAB_KEYS]> = [
		TAB_KEYS.ROSTERS,
	];

	if (!mapByMap.locked) {
		tabs.push(TAB_KEYS.ACTION);
	}

	if (mapByMap.maps.length > 0) {
		tabs.push(TAB_KEYS.RESULT);
	}

	if (
		mapByMap.maps.some((m) => m.reportedAt !== null) &&
		mapByMap.viewerSide !== null
	) {
		tabs.push(TAB_KEYS.STATS);
	}

	return tabs;
}

function mapTeam(team: ScrimPost["team"]) {
	if (!team) return undefined;
	return {
		id: 0,
		name: team.name,
		url: teamPage(team.customUrl),
		avatar: team.avatarUrl ?? undefined,
	};
}

function resolveTimelineMaps(
	maps: ScrimMapByMapData["maps"],
	post: ScrimPost,
	acceptedRequest: ScrimPost["requests"][number],
): TimelineMap[] {
	const rosters = {
		alpha: post.users,
		bravo: acceptedRequest.users,
	};

	return maps
		.filter((m) => m.winnerSide !== null && m.reportedAt !== null)
		.map((map) => ({
			stageId: map.stageId,
			mode: map.mode,
			timestamp: databaseTimestampToJavascriptTimestamp(map.reportedAt!),
			winner: map.winnerSide === "ALPHA" ? "ALPHA" : "BRAVO",
			rosters,
		}));
}
