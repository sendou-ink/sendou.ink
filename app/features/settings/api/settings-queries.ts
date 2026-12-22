import { query } from "@solidjs/router";
import { getUser } from "~/features/auth/core/user.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as PlayerStatRepository from "~/features/sendouq-match/PlayerStatRepository.server";
import * as TranslationCatalog from "~/features/translate/core/TranslationCatalog.server";
import type { NoArgsQueryData } from "~/utils/types";

const WIN_RATE_SEASONS_COUNT = 4;

export type OwnChatImagesData = NoArgsQueryData<typeof ownChatImages>;

/** The viewer's match profile with their map results of the latest seasons, `null` when logged out. */
export const matchProfile = query(async () => {
	"use server";

	const user = getUser();
	if (!user) return null;

	return {
		matchProfile: await MatchProfileRepository.findSettingsByUserId(user.id),
		mapResults: await PlayerStatRepository.findMapResultsByUserId({
			userId: user.id,
			seasons: Seasons.allStarted().slice(0, WIN_RATE_SEASONS_COUNT),
		}),
	};
}, "matchProfile");

/** The viewer's custom chat stickers and emotes, none when logged out. */
export const ownChatImages = query(async () => {
	"use server";

	const user = getUser();
	if (!user) return { stickers: [], emotes: [] };

	return {
		stickers: await ChatCustomImageRepository.findAllByUserId({
			userId: user.id,
			kind: "STICKER",
		}),
		emotes: await ChatCustomImageRepository.findAllByUserId({
			userId: user.id,
			kind: "EMOTE",
		}),
	};
}, "ownChatImages");

/** How much of the site is translated to each language. */
export const translationProgress = query(async () => {
	"use server";

	return TranslationCatalog.progressByLanguage();
}, "translationProgress");
