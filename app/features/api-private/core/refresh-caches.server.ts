import { refreshApiTokensCache } from "~/features/api-public/api-public-utils.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as FeedCache from "~/features/feed/core/FeedCache.server";
import { clearParticipationInfoMap } from "~/features/front-page/core/ShowcaseTournaments.server";
import * as LobbyActivity from "~/features/lobbies/core/LobbyActivity.server";
import * as PresenceEvents from "~/features/presence/core/PresenceEvents.server";
import { clearDefaultMapWeightsCache } from "~/features/sendouq/core/default-maps.server";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { clearSeasonSkillsCache } from "~/features/sendouq/q-utils.server";
import * as SplatoonRotationRepository from "~/features/splatoon-rotations/SplatoonRotationRepository.server";
import {
	clearAllTournamentDataCache,
	refreshRunningTournaments,
} from "~/features/tournament-bracket/core/Tournament.server";
import { refreshTentativeTiersCache } from "~/features/tournament-organization/core/tentativeTiers.server";
import { clearUserCardCache } from "~/features/user-card/UserCardRepository.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { cache } from "~/utils/cache.server";

/** Clears and refreshes every in-process cache; E2E workers call this (via the route) after writing test data straight into the database file. */
export async function refreshCaches() {
	clearAllTournamentDataCache();
	clearParticipationInfoMap();
	clearSeasonSkillsCache();
	clearUserCardCache();
	clearDefaultMapWeightsCache();
	SplatoonRotationRepository.clearCache();
	UserRepository.clearFriendCodesCache();
	clearXPLeaderboardCaches();
	cache.clear();
	FeedCache.clear();
	await Bans.refresh();
	await refreshSendouQInstance();
	await refreshTentativeTiersCache();
	await refreshApiTokensCache();
	await refreshRunningTournaments();
	await LobbyActivity.refresh();
	await PresenceEvents.refreshStreaming();
}
