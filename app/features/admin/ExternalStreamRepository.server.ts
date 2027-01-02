import { db } from "~/db/sql";
import type { TablesInsertable } from "~/db/tables";
import { submittedImageUrl } from "~/utils/kysely.server";

const SIDEBAR_VISIBLE_HOURS = 6;
const RETENTION_HOURS = 24;

export function insert(
	args: Pick<
		TablesInsertable["ExternalStream"],
		"name" | "url" | "avatarImgId" | "startsAt"
	>,
) {
	return db.insertInto("ExternalStream").values(args).execute();
}

export function deleteById(id: number) {
	return db.deleteFrom("ExternalStream").where("id", "=", id).execute();
}

export function findAll() {
	return externalStreamsQuery()
		.orderBy("ExternalStream.startsAt", "asc")
		.execute();
}

export function findAllForSidebar() {
	return externalStreamsQuery()
		.where(
			"ExternalStream.startsAt",
			">=",
			Temporal.Now.instant().subtract({ hours: SIDEBAR_VISIBLE_HOURS }),
		)
		.execute();
}

export function deleteOld() {
	return db
		.deleteFrom("ExternalStream")
		.where(
			"startsAt",
			"<",
			Temporal.Now.instant().subtract({ hours: RETENTION_HOURS }),
		)
		.executeTakeFirst();
}

function externalStreamsQuery() {
	return db
		.selectFrom("ExternalStream")
		.select((eb) => [
			"ExternalStream.id",
			"ExternalStream.name",
			"ExternalStream.url",
			"ExternalStream.startsAt",
			submittedImageUrl(eb.ref("ExternalStream.avatarImgId")).as("avatarUrl"),
		]);
}
