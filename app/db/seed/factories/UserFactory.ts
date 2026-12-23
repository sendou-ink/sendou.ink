import { add } from "date-fns";
import { db } from "~/db/sql";
import type { Tables } from "~/db/tables";
import type { CustomTheme, Pronouns, UserPreferences } from "~/db/tables-json";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import * as DiscordAvatar from "~/features/auth/core/DiscordAvatar.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import {
	DEFAULT_WIDGETS,
	withTrophyWidget,
} from "~/features/user-page/core/widgets/portfolio";
import type { StoredWidget } from "~/features/user-page/core/widgets/types";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { isSupporter } from "~/modules/permissions/utils";
import { invariant } from "~/utils/invariant";
import {
	DEV_TEST_ID,
	ORG_ADMIN_TEST_ID,
	REGULAR_USER_TEST_ID,
	STAFF_TEST_ID,
} from "../constants";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";
import { faker, unique } from "../core/faker";
import { pinUserId } from "../core/pinUserId";
import * as SplatoonFaker from "../core/SplatoonFaker";

type UpsertArgs = Parameters<typeof UserRepository.upsert>[0] & {
	/** Discord avatar hash, stored as a synced avatar without copying any files to S3. */
	discordAvatar?: string | null;
	/** Profile fields, saved as the profile page saves them. `null` for a bare profile. */
	profile?: Partial<ProfileArgs> | null;
	/** Nintendo friend code, `null` for a user who never submitted one. */
	friendCode?: string | null;
};

type ProfileArgs = Parameters<typeof UserRepository.updateOwnProfile>[0];

type MatchProfileArgs = Parameters<
	typeof MatchProfileRepository.updateOwnMatchProfile
>[0];

type Role =
	| "ARTIST"
	| "VIDEO_ADDER"
	| "TOURNAMENT_ORGANIZER"
	| "API_ACCESSER"
	| "PUBLIC_MAP_NOTE_ADDER";

type Options = {
	plusTier?: Tables["PlusTier"]["tier"];
	/** Patron who started supporting now and has a year left of it. */
	patronTier?: NonNullable<Tables["User"]["patronTier"]>;
	roles?: Array<Role>;
	/** SendouQ match profile, submitted as the user themselves. */
	matchProfile?: Partial<MatchProfileArgs>;
	/** Avoids Splattercolor Screen: enabled the way the settings do it, or `OLD` for the setting it replaces left on. */
	noScreen?: "ENABLED" | "OLD";
	/** Ban as an admin lays one down: `1` for good, or the date it lifts on. */
	ban?: Omit<Parameters<typeof AdminRepository.banUser>[0], "userId">;
	/** With `ban`: staff revoked the banned user's access to the site helpdesk. */
	isHelpdeskRevoked?: boolean;
	/** Division the user played their last season in. */
	div?: NonNullable<Tables["User"]["div"]>;
	/** LUTI season `div` is from, only applied together with it. */
	divSeason?: number;
	/** User card fields, submitted as the user themselves. */
	card?: Partial<CardArgs>;
	/** Replaces the user's widgets, i.e. their profile layout, in place of the default one. */
	widgets?: Parameters<typeof UserRepository.upsertWidgets>[1];
	/** Preferences, merged into the ones the user has, as the settings pages save them. */
	preferences?: UserPreferences;
	/** Custom theme, saved as the settings page saves it. Only shown to a supporter. */
	customTheme?: CustomTheme;
};

type CardArgs = Parameters<typeof UserCardRepository.updateOwnCard>[0];

const EMPTY_CARD: CardArgs = {
	shortBio: null,
	bannerPresetImg: null,
	bannerImgId: null,
	unverifiedPeakXP: null,
	xpDivision: null,
	hiddenCardStats: [],
};

const PATRONAGE_LENGTH = { years: 1 };

const DISCORD_EPOCH_MS = 1420070400000n;
/** Old enough for the roles an aged Discord account gets, e.g. `CALENDAR_EVENT_ADDER`. */
const FAKE_DISCORD_ACCOUNT_CREATED_AT = new Date("2023-06-01T00:00:00Z");

const EMPTY_MATCH_PROFILE: MatchProfileArgs = {
	mapModePreferences: { modes: [], pool: [] },
	vc: "NO",
	languages: [],
	weaponPool: [],
};

const GRANT_ROLE: Record<Role, (userId: number) => Promise<unknown>> = {
	ARTIST: AdminRepository.makeArtistByUserId,
	VIDEO_ADDER: AdminRepository.makeVideoAdderByUserId,
	TOURNAMENT_ORGANIZER: AdminRepository.makeTournamentOrganizerByUserId,
	API_ACCESSER: AdminRepository.makeApiAccesserByUserId,
	PUBLIC_MAP_NOTE_ADDER: AdminRepository.makePublicMapNoteAdderByUserId,
};

/** Columns outside `UserRepository.upsert` (patron status, plus tier, match profile) are set by their owning repository function. */
export const { create, createMany } = defineFactory({
	defaults: ({ seq }) => ({
		discordId: fakeDiscordId(seq),
		defaultName: unique(() => faker.internet.username()),
		discordUniqueName: null,
		discordAvatar: null,
		twitch: null,
		youtubeId: null,
		youtubeName: null,
		bsky: null,
		profile: fakeProfile(),
		friendCode: fakeFriendCode(),
	}),
	insert: async ({
		profile,
		friendCode,
		discordAvatar,
		...args
	}: UpsertArgs) => {
		const user = await UserRepository.upsert(args);

		if (discordAvatar) {
			await insertSyncedAvatar(user.id, discordAvatar);
		}

		if (profile && Object.keys(profile).length > 0) {
			await updateProfile(user.id, profile);
		}

		if (friendCode) {
			await setFriendCode(user.id, friendCode);
		}

		return user;
	},
	applyOptions: (user, options: Options) => grant(user.id, options),
});

/** A player without an account an organizer added to a LAN tournament, see `User.isPlaceholder`. Add it to a team with `TournamentTeamFactory`. */
export const { create: createPlaceholder } = defineFactory({
	defaults: () => ({
		name: unique(() => faker.internet.username()),
		inGameName: null,
	}),
	insert: TournamentTeamRepository.insertPlaceholderPlayer,
});

/** The fake players of test tournaments (`User.isFakePlayer`), which a migration creates in production. Add them to teams with `TournamentTeamFactory.createFakeTeams`. */
export function createFakePlayerPool() {
	return TournamentTeamRepository.insertFakePlayerPool();
}

/** Sets the user's friend code as submitted by themselves. */
export function setFriendCode(userId: number, friendCode = fakeFriendCode()) {
	return UserRepository.insertFriendCode({
		userId,
		submitterUserId: userId,
		friendCode,
	});
}

function fakeFriendCode() {
	return `${faker.string.numeric(4)}-${faker.string.numeric(4)}-${faker.string.numeric(4)}`;
}

function fakeDiscordId(seq: number) {
	return discordIdCreatedAt(FAKE_DISCORD_ACCOUNT_CREATED_AT, seq);
}

/**
 * Discord id (snowflake) of an account created at `date`: 42 bits of timestamp, `seq` in the low 22. Pass a recent
 * date for an account too new for the aged account roles. Must stay 10+ chars or `userByIdentifierQuery` reads it as a row id.
 */
export function discordIdCreatedAt(date: Date, seq = 0) {
	return String(
		((BigInt(date.getTime()) - DISCORD_EPOCH_MS) << 22n) + BigInt(seq),
	);
}

/** Saves profile fields as the user; like the profile page, fields left out keep their current value. */
export async function updateProfile(
	userId: number,
	profile: Partial<ProfileArgs>,
) {
	const current = await currentProfile(userId);

	return actAs(userId, () =>
		UserRepository.updateOwnProfile({ ...current, ...profile }),
	);
}

async function currentProfile(userId: number): Promise<ProfileArgs> {
	const user = await db
		.selectFrom("User")
		.select([
			"country",
			"customUrl",
			"customName",
			"pronouns",
			"inGameName",
			"commissionText",
			"commissionsOpen",
			"customAvatarImgId",
		])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();

	return {
		...user,
		pronouns: user.pronouns ? JSON.stringify(user.pronouns) : null,
	};
}

/** Links the Twitch account the way logging in with it connected on Discord does. */
export function linkTwitch(userId: number, twitch: string | null) {
	return linkConnections(userId, { twitch });
}

/** Links the YouTube channel the way logging in with it connected on Discord does. */
export function linkYoutube(userId: number, youtubeId: string | null) {
	return linkConnections(userId, { youtubeId });
}

/** Subject and object forms as one JSON object, as the profile page saves them. */
export function fakePronouns() {
	return JSON.stringify(
		faker.helpers.arrayElement([
			{ subject: "he", object: "him" },
			{ subject: "she", object: "her" },
			{ subject: "they", object: "them" },
		] satisfies Pronouns[]),
	);
}

/** Biased like the player base: US and big European scenes first, anything possible. */
export function fakeCountry() {
	return faker.helpers.weightedArrayElement([
		{ value: "US", weight: 30 },
		{ value: "FR", weight: 8 },
		{ value: "DE", weight: 8 },
		{ value: "GB", weight: 7 },
		{ value: "ES", weight: 5 },
		{ value: "IT", weight: 5 },
		{ value: "NL", weight: 4 },
		{ value: faker.location.countryCode(), weight: 33 },
	]);
}

function fakeProfile(): Partial<ProfileArgs> | null {
	if (faker.number.float(1) < 0.2) return null;

	const chance = (probability: number) => faker.number.float(1) < probability;

	return {
		country: fakeCountry(),
		inGameName: chance(0.5) ? SplatoonFaker.inGameName() : undefined,
		pronouns: chance(0.2) ? fakePronouns() : undefined,
	};
}

/** The admin id user, who the helpers of `~/utils/Test` act as with `user: "admin"`. Create before any other user, see {@link pinUserId}. */
export const createAdmin = (
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) => createPinned(ADMIN_ID, overrides, options);

/**
 * Who the helpers of `~/utils/Test` act as with `user: "regular"`; no permissions unless `options` gives some.
 * Create before any user without a pinned id, see {@link pinUserId}.
 */
export const createRegular = (
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) => createPinned(REGULAR_USER_TEST_ID, overrides, options);

/** Creates the user on the id org permission checks treat as an org admin. */
export const createOrgAdmin = (
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) => createPinned(ORG_ADMIN_TEST_ID, overrides, options);

/** The staff id user. Create after every unpinned user so the ids in between stay free. */
export const createStaff = (
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) => createPinned(STAFF_TEST_ID, overrides, options);

/** The dev id user. Create after every unpinned user so the ids in between stay free. */
export const createDev = (
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) => createPinned(DEV_TEST_ID, overrides, options);

function insertSyncedAvatar(userId: number, discordAvatar: string) {
	return UserRepository.replaceSyncedAvatar({
		userId,
		discordAvatar,
		fileName: DiscordAvatar.fileNameOf({ userId, hash: discordAvatar }),
	});
}

async function createPinned(
	pinnedId: number,
	overrides?: Partial<UpsertArgs> | null,
	options?: Options,
) {
	// rows keyed by the user id have to wait until after the pinning changes it
	const { profile, friendCode, discordAvatar, ...upsertOverrides } =
		overrides ?? {};
	const user = await create({
		...upsertOverrides,
		discordAvatar: null,
		profile: null,
		friendCode: null,
	});
	const id = await pinUserId(user.id, pinnedId);

	if (discordAvatar) {
		await insertSyncedAvatar(id, discordAvatar);
	}

	if (profile && Object.keys(profile).length > 0) {
		await updateProfile(id, profile);
	}

	if (friendCode) {
		await setFriendCode(id, friendCode);
	}

	if (options) {
		await grant(id, options);
	}

	return { id };
}

/**
 * Interchangeable users referred to by creation order, for tests needing more users than it makes
 * sense to name. Declare at module scope, fill in `beforeEach` with `users.create(20)`, read with `users.id(1)`.
 */
export function pool() {
	let created: Array<{ id: number }> = [];

	return {
		/** Creates `count` users, replacing the ones the pool held before. */
		create: async (...args: Parameters<typeof createMany>) => {
			created = await createMany(...args);
		},
		/** Id of the `position`th user of the pool, counting from one. */
		id: (position: number) => {
			const user = created[position - 1];
			invariant(user, `No user at position ${position} in the pool`);

			return user.id;
		},
		/** Ids of the first `count` users of the pool, all of them by default. */
		ids: (count = created.length) => {
			invariant(
				created.length >= count,
				`Pool has ${created.length} users, ${count} asked for`,
			);

			return created.slice(0, count).map((user) => user.id);
		},
	};
}

/** `create`'s second argument applied to an existing user. */
export async function grant(
	userId: number,
	{
		plusTier,
		patronTier,
		roles,
		matchProfile,
		noScreen,
		ban,
		isHelpdeskRevoked,
		div,
		divSeason,
		card,
		widgets,
		preferences,
		customTheme,
	}: Options,
) {
	if (card) {
		await actAs(userId, () =>
			UserCardRepository.updateOwnCard({ ...EMPTY_CARD, ...card }),
		);
	}

	if (typeof plusTier === "number") {
		await setPlusTier(userId, plusTier);
	}

	if (typeof patronTier === "number") {
		await AdminRepository.forcePatron({
			id: userId,
			patronTier,
			patronStartedAt: new Date(),
			patronExpiresAt: add(new Date(), PATRONAGE_LENGTH),
		});
	}

	for (const role of roles ?? []) {
		await GRANT_ROLE[role](userId);
	}

	if (matchProfile) {
		await actAs(userId, () =>
			MatchProfileRepository.updateOwnMatchProfile({
				...EMPTY_MATCH_PROFILE,
				...matchProfile,
			}),
		);
	}

	if (noScreen === "ENABLED") {
		await actAs(userId, () => MatchProfileRepository.enableOwnNoScreen());
	} else if (noScreen === "OLD") {
		// nothing in the app writes the old setting anymore
		await db
			.updateTable("User")
			.set({ noScreen: 1 })
			.where("User.id", "=", userId)
			.execute();
	}

	if (ban) {
		await AdminRepository.banUser({ userId, ...ban });
	}

	if (isHelpdeskRevoked) {
		await AdminRepository.revokeHelpdeskAccess(userId);
	}

	if (div) {
		await UserRepository.updateManyDivs([
			{ userId, div, divSeason: divSeason ?? null },
		]);
	}

	if (widgets) {
		await UserRepository.upsertWidgets(userId, widgets);
	}

	if (preferences) {
		await actAs(userId, () => UserRepository.updateOwnPreferences(preferences));
	}

	if (customTheme) {
		await actAs(userId, () => UserRepository.updateOwnCustomTheme(customTheme));
	}
}

/** The default layout from before trophies took the badge widget's place, which badge owners keep. */
export function defaultWidgetsWithBadges(): StoredWidget[] {
	return DEFAULT_WIDGETS.map((widget) =>
		widget.id === "trophies-owned"
			? { id: "badges-owned", settings: { favoriteBadgeIds: [] } }
			: widget,
	);
}

/**
 * Writes out the layout of every badge owner still on the default layout like the
 * `20261129204500-trophy-profile-widget` migration does: the old default, with the trophy
 * widget above badges for trophy winners, in place of the bio when the main slot is full.
 */
export async function keepBadgeWidgetForDefaultLayout() {
	const badgeOwners = await db
		.selectFrom("User")
		.select(["User.id", "User.patronTier"])
		.where(({ exists, selectFrom }) =>
			exists(
				selectFrom("BadgeOwner")
					.select("BadgeOwner.userId")
					.whereRef("BadgeOwner.userId", "=", "User.id"),
			),
		)
		.where(({ exists, not, selectFrom }) =>
			not(
				exists(
					selectFrom("UserWidget")
						.select("UserWidget.userId")
						.whereRef("UserWidget.userId", "=", "User.id"),
				),
			),
		)
		.execute();

	const trophyOwnerIds = new Set(
		[
			...(await db.selectFrom("TrophyOwner").select("userId").execute()),
			...(await db.selectFrom("SpecialTrophyOwner").select("userId").execute()),
		].map((row) => row.userId),
	);

	for (const owner of badgeOwners) {
		const widgets = defaultWidgetsWithBadges();
		const supporter = isSupporter(owner);

		await UserRepository.upsertWidgets(
			owner.id,
			trophyOwnerIds.has(owner.id)
				? (withTrophyWidget(widgets, supporter) ??
						withTrophyWidget(
							widgets.filter((widget) => widget.id !== "bio"),
							supporter,
						) ??
						widgets)
				: widgets,
		);
	}
}

async function setPlusTier(userId: number, plusTier: number) {
	// `replacePlusTiers` replaces every row (monthly recount), so earlier grants are read back and sent along
	const others = await db
		.selectFrom("PlusTier")
		.select(["userId", "tier"])
		.where("userId", "!=", userId)
		.execute();

	await AdminRepository.replacePlusTiers([
		...others.map((other) => ({ userId: other.userId, plusTier: other.tier })),
		{ userId, plusTier },
	]);
}

async function linkConnections(
	userId: number,
	connections: { twitch: string | null } | { youtubeId: string | null },
) {
	const user = await db
		.selectFrom("User")
		.select([
			"discordId",
			"defaultName",
			"discordUniqueName",
			"twitch",
			"youtubeId",
			"youtubeName",
			"bsky",
		])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();
	invariant(user.discordId, "A placeholder player has no connections");

	await UserRepository.upsert({
		...user,
		discordId: user.discordId,
		...connections,
	});
}
