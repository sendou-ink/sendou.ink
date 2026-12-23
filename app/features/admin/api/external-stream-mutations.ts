"use server";

import { reload } from "@solidjs/web";
import { clearCombinedStreamsCache } from "~/features/core/streams/streams.server";
import * as rootQueries from "~/features/layout/api/root-queries";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { id } from "~/utils/schema";
import { externalStreamSchema } from "../admin-schemas";
import * as ExternalStreamRepository from "../ExternalStreamRepository.server";
import * as queries from "./admin-queries";

/** Puts a stream outside the site in the sidebar. */
export const createExternalStream = defineFormMutation(
	externalStreamSchema,
	async (values) => {
		requireRole("ADMIN");

		const data = await resolveImageFields({
			schema: externalStreamSchema,
			data: values,
		});

		await ExternalStreamRepository.insert({
			name: data.name,
			url: data.url,
			avatarImgId: data.avatar,
			startsAt: dateToDatabaseTimestamp(data.startTime),
		});

		return streamsChanged();
	},
);

/** Takes an external stream out of the sidebar. */
export const deleteExternalStream = defineMutation(id, async (streamId) => {
	requireRole("ADMIN");

	await ExternalStreamRepository.deleteById(streamId);

	return streamsChanged();
});

function streamsChanged() {
	clearCombinedStreamsCache();

	// the sidebar lists the streams
	return reload({
		revalidate: [queries.externalStreams.key, rootQueries.layoutData.key],
	});
}
