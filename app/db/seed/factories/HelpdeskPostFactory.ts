import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import type { HelpdeskOutcome } from "~/features/helpdesk/helpdesk-constants";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";
import { faker } from "../core/faker";

type Options = {
	/** When the post was filed, for one that should look older than now. */
	createdAt?: Date;
	/** Resolves the post with this outcome, as the user `resolvedByUserId` (the author by default). */
	resolved?: { outcome: HelpdeskOutcome; resolvedByUserId?: number };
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
		id: await HelpdeskRepository.insert(args),
		authorId: args.authorId,
	}),
	applyOptions: async (post, { createdAt, resolved }: Options) => {
		await backdate("HelpdeskPost", post.id, { createdAt });

		if (resolved) {
			await actAs(resolved.resolvedByUserId ?? post.authorId, () =>
				HelpdeskRepository.resolve({ id: post.id, outcome: resolved.outcome }),
			);
		}
	},
});
