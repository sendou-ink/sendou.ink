import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import type { Factories } from "./factories";

type User = Awaited<ReturnType<Factories["UserFactory"]["create"]>>;
type MatchOptions = NonNullable<
	Parameters<Factories["SQMatchFactory"]["create"]>[1]
>;

/**
 * Two full SendouQ groups in a match against each other. `alpha` seats the given users in the alpha group, its first
 * member being its owner, the rest of both groups are made up. Returns the members of both in their group's order.
 */
export async function createSendouQMatch(
	factories: Factories,
	{
		alpha: seatedAlpha = [],
		isMatchmade,
		...options
	}: MatchOptions & {
		alpha?: User[];
		/** Were the groups made by the matchmaking UI, so that queueing again is a vote? */
		isMatchmade?: boolean;
	} = {},
) {
	const alpha = [
		...seatedAlpha,
		...(await factories.UserFactory.createMany(
			FULL_GROUP_SIZE - seatedAlpha.length,
		)),
	];
	const bravo = await factories.UserFactory.createMany(FULL_GROUP_SIZE);

	const match = await factories.SQMatchFactory.create(
		{
			alphaUserIds: alpha.map((member) => member.id),
			bravoUserIds: bravo.map((member) => member.id),
			isMatchmade,
		},
		options,
	);

	return { match, alpha, bravo };
}
