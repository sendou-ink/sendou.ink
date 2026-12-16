/**
 * Avatar accessories users have put on (`UserAvatarAccessory`), one per user: the placement they
 * picked and the composited avatar image `userAvatar()` shows instead of the plain avatar until the
 * accessory's season ends. Every write returns the file names it made obsolete, so the caller can
 * delete them from storage.
 */
import { db } from "~/db/sql";
import type { Tables } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import type * as AvatarAccessory from "~/features/avatar-accessory/core/AvatarAccessory";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { userAvatar, userAvatarImgId } from "~/utils/kysely.server";

/**
 * The logged in user's plain avatar (without any accessory) and the accessory they've put on, if any.
 * `isShown` is false once the accessory expired or the avatar it was drawn on was replaced,
 * `fileName` is the avatar with the accessory drawn on it.
 */
export async function findOwn() {
	const row = await db
		.selectFrom("User")
		.leftJoin("UserAvatarAccessory", "UserAvatarAccessory.userId", "User.id")
		.leftJoin(
			"UnvalidatedUserSubmittedImage",
			"UnvalidatedUserSubmittedImage.id",
			"UserAvatarAccessory.imgId",
		)
		.select((eb) => [
			userAvatar(eb, "User", { withAccessory: false }).as("avatar"),
			userAvatarImgId(eb).as("avatarImgId"),
			"UserAvatarAccessory.accessory",
			"UserAvatarAccessory.placement",
			"UserAvatarAccessory.baseImgId",
			"UserAvatarAccessory.expiresAt",
			"UnvalidatedUserSubmittedImage.url as fileName",
		])
		.where("User.id", "=", actorId())
		.executeTakeFirstOrThrow();

	return {
		avatar: row.avatar,
		avatarImgId: row.avatarImgId,
		wearing:
			row.accessory && row.placement && row.expiresAt && row.fileName
				? {
						accessory: row.accessory,
						placement: row.placement,
						fileName: row.fileName,
						isShown:
							row.expiresAt > databaseTimestampNow() &&
							row.baseImgId !== null &&
							row.baseImgId === row.avatarImgId,
					}
				: null,
	};
}

/**
 * Puts an accessory on the logged in user's avatar, replacing the one they wore. `fileName` is the
 * already stored composited avatar, drawn on the avatar image `baseImgId`. Returns the replaced
 * composite's file name, `null` if there was none.
 */
export function upsertOwn(
	args: Pick<
		Tables["UserAvatarAccessory"],
		"accessory" | "baseImgId" | "expiresAt"
	> & {
		placement: AvatarAccessory.Placement;
		fileName: string;
	},
) {
	const userId = actorId();

	return db.transaction().execute(async (trx) => {
		const previous = await trx
			.selectFrom("UserAvatarAccessory")
			.innerJoin(
				"UnvalidatedUserSubmittedImage",
				"UnvalidatedUserSubmittedImage.id",
				"UserAvatarAccessory.imgId",
			)
			.select([
				"UnvalidatedUserSubmittedImage.id",
				"UnvalidatedUserSubmittedImage.url",
			])
			.where("UserAvatarAccessory.userId", "=", userId)
			.executeTakeFirst();

		const image = await ImageRepository.insert(
			{
				submitterUserId: userId,
				url: args.fileName,
				validatedAt: databaseTimestampNow(),
			},
			trx,
		);

		const values = {
			accessory: args.accessory,
			placement: JSON.stringify(args.placement),
			imgId: image.id,
			baseImgId: args.baseImgId,
			expiresAt: args.expiresAt,
		};

		await trx
			.insertInto("UserAvatarAccessory")
			.values({ userId, ...values })
			.onConflict((oc) => oc.column("userId").doUpdateSet(values))
			.execute();

		if (previous) {
			await trx
				.deleteFrom("UnvalidatedUserSubmittedImage")
				.where("id", "=", previous.id)
				.execute();
		}

		return previous?.url ?? null;
	});
}

/** Takes off the logged in user's accessory. Returns its composite's file names (none if they wore none). */
export function deleteOwn() {
	return deleteByUserIds([actorId()]);
}

/** Deletes the accessories whose season has ended. Returns their composites' file names. */
export async function deleteExpired() {
	const expired = await db
		.selectFrom("UserAvatarAccessory")
		.select("UserAvatarAccessory.userId")
		.where("UserAvatarAccessory.expiresAt", "<=", databaseTimestampNow())
		.execute();

	return deleteByUserIds(expired.map((row) => row.userId));
}

async function deleteByUserIds(userIds: number[]) {
	if (userIds.length === 0) return [];

	return db.transaction().execute(async (trx) => {
		const images = await trx
			.selectFrom("UserAvatarAccessory")
			.innerJoin(
				"UnvalidatedUserSubmittedImage",
				"UnvalidatedUserSubmittedImage.id",
				"UserAvatarAccessory.imgId",
			)
			.select([
				"UnvalidatedUserSubmittedImage.id",
				"UnvalidatedUserSubmittedImage.url",
			])
			.where("UserAvatarAccessory.userId", "in", userIds)
			.execute();

		if (images.length > 0) {
			// the accessory rows go with their images (ON DELETE CASCADE)
			await trx
				.deleteFrom("UnvalidatedUserSubmittedImage")
				.where(
					"id",
					"in",
					images.map((image) => image.id),
				)
				.execute();
		}

		return images.map((image) => image.url);
	});
}
