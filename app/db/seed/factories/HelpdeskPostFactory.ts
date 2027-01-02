import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import type { HelpdeskOutcome } from "~/features/helpdesk/helpdesk-constants";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";
import { faker } from "../core/faker";

type Options = {
	/** When the post was filed, for one that should look older than now. */
	createdAt?: Temporal.Instant;
	/** Resolves the post with this outcome, as the user `resolvedByUserId` (the author by default), `at` backdating it. */
	resolved?: {
		outcome: HelpdeskOutcome;
		resolvedByUserId?: number;
		at?: Temporal.Instant;
	};
	/** Gives the post its internal notes room, as a handler's first note does. */
	notes?: boolean;
	/** Assigns the post to this handler. */
	assignedUserId?: number;
	/** Marks the post as escalated to the admin. */
	escalated?: boolean;
};

/** Creates helpdesk posts, on the site helpdesk unless given a `tournamentId`. Defaults to a "Something else" post. */
export const { create, createMany } = defineFactory({
	defaults: () => ({
		tournamentId: null,
		tournamentTeamId: null,
		category: "OTHER" as const,
		fields: {},
		message: faker.lorem.sentences({ min: 1, max: 3 }),
	}),
	insert: async (args: Parameters<typeof HelpdeskRepository.insert>[0]) => ({
		...(await HelpdeskRepository.insert(args)),
		authorId: args.authorId,
		/** Set by the `notes` option. */
		internalChatRoomId: null as number | null,
	}),
	applyOptions: async (
		post,
		{ createdAt, resolved, notes, assignedUserId, escalated }: Options,
	) => {
		await backdate("HelpdeskPost", post.id, { createdAt });

		if (assignedUserId !== undefined) {
			await HelpdeskRepository.assign({ id: post.id, userId: assignedUserId });
		}

		if (escalated) {
			await HelpdeskRepository.updateIsEscalated({
				id: post.id,
				isEscalated: true,
			});
		}

		if (notes) {
			post.internalChatRoomId = await HelpdeskRepository.insertInternalChatRoom(
				post.id,
			);
		}

		if (resolved) {
			await actAs(resolved.resolvedByUserId ?? post.authorId, () =>
				HelpdeskRepository.resolve({ id: post.id, outcome: resolved.outcome }),
			);
			await backdate("HelpdeskPost", post.id, { resolvedAt: resolved.at });
		}
	},
});
