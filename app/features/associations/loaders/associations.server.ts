import type { LoaderFunctionArgs } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import type { SerializeFrom } from "~/utils/remix";
import * as AssociationRepository from "../AssociationRepository.server";
import { associationsSearchParams } from "../associations-search-params";

export type AssociationsLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const user = requireUser();

	const associations = await AssociationRepository.findAllWithMembersByUserId(
		user.id,
	);

	const associationsWithManagerData: Array<
		(typeof associations)[number] & {
			inviteCode: string | undefined;
			upcomingLimitedContentCount: number | undefined;
		}
	> = [];
	for (const association of associations) {
		associationsWithManagerData.push({
			...association,
			inviteCode: association.permissions.MANAGE_INVITE_LINK.includes(user.id)
				? await AssociationRepository.findInviteCodeById(association.id)
				: undefined,
			upcomingLimitedContentCount: association.permissions.MANAGE.includes(
				user.id,
			)
				? await AssociationRepository.countUpcomingContentLimitedTo(
						association.id,
					)
				: undefined,
		});
	}

	const { inviteCode } = associationsSearchParams.parse(request);
	const associationByInviteCode = inviteCode
		? await AssociationRepository.findByInviteCode(inviteCode)
		: null;
	const isAlreadyMember =
		associationByInviteCode?.members.some((member) => member.id === user.id) ??
		false;

	return {
		associations: associationsWithManagerData,
		toJoin:
			inviteCode && associationByInviteCode && !isAlreadyMember
				? { association: associationByInviteCode, inviteCode }
				: null,
		isInviteCodeInvalid: Boolean(inviteCode) && !associationByInviteCode,
	};
};
