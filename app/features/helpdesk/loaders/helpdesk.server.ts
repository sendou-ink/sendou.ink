import { requireUser } from "~/features/auth/core/user.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async () => {
	const user = requireUser();

	const posts = await HelpdeskRepository.findAllByAuthorId(user.id);

	return {
		posts: posts.map((post) => ({
			...post,
			status: HelpdeskPost.statusOf(post),
		})),
	};
};
