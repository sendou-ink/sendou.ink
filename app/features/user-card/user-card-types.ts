import type { Tables } from "~/db/tables";
import type { CustomTheme, Pronouns } from "~/db/tables-json";
import type { StreamPlatform } from "~/features/live-streams/live-streams-constants";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import type { StageId } from "~/modules/in-game-lists/types";
import type { CommonUser } from "~/utils/kysely.server";
import type { TieredSkill } from "../mmr/tiered.server";

export interface UserCardData extends CommonUser {
	banner: UserCarBannerData;
	shortBio: string | null;
	pronouns: Pronouns | null;
	/** Player without an account, who can't be befriended, see `User.isPlaceholder`. */
	isPlaceholder: boolean;
	customTheme: CustomTheme | null;
	/** Added by the page showing the card, for who may see it, see `useUserCardFriendCodes`. */
	friendCode?: string;
	freeAgentPostId: number | null;
	/** The user's most viewed live stream on their connected accounts, `null` when they aren't live. */
	stream: { platform: StreamPlatform; url: string } | null;
	privateNote: Pick<
		Tables["PrivateUserNote"],
		"text" | "sentiment" | "updatedAt"
	> | null;
	stats: Array<UserCardStat>;
}

/** User cards keyed by user id, a plain object so queries can return it. */
export type UserCardsById = Partial<Record<number, UserCardData>>;

/** Friend codes keyed by user id. */
export type FriendCodesByUserId = Partial<Record<number, string | null>>;

/** Viewer-relative fields loaded by `userCardFriendship` when a card opens. */
export interface UserCardFriendship {
	isFriend: boolean;
	sentFriendRequest: boolean;
	incomingFriendRequestId: number | null;
	mutualFriends: Array<CommonUser>;
}

type UserCarBannerData =
	| {
			type: "URL";
			url: string;
	  }
	| {
			type: "COLOR";
			hexCode: string;
	  }
	| {
			type: "STAGE";
			stageId: StageId;
	  };

export type UserCardStat =
	| {
			type: "XP";
			values: Array<UserCardStatXPValue>;
	  }
	| {
			type: "DIV";
			value: string;
	  }
	| {
			type: "PLUS";
			value: number;
	  }
	| {
			type: "SEASON";
			value: TieredSkill["tier"];
			top: number | null;
	  };

export type HideableUserCardStat = Extract<UserCardStat["type"], "XP" | "DIV">;

export interface UserCardStatXPValue {
	isVerified: boolean;
	region: XRankPlacementRegion;
	points: number;
}
