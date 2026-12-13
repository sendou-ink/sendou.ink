import { beforeEach, describe, expect, test } from "vitest";
import * as LFGPostFactory from "~/db/seed/factories/LFGPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { SerializeFrom } from "~/utils/remix";
import { wrappedLoader } from "~/utils/Test";
import { lfgNewPostPage } from "../lfg-urls";
import { loader } from "./lfg.new.server";

const lfgNewLoader = wrappedLoader<SerializeFrom<typeof loader>>({ loader });

const users = UserFactory.pool();

const authorId = () => users.id(1);

describe("loader", () => {
	beforeEach(async () => {
		await users.create(1, null, {
			matchProfile: { languages: ["en", "de"] },
		});
	});

	test("fills in the profile's languages for a new post", async () => {
		const data = await lfgNewLoader({
			user: authorId(),
			url: lfgNewPostPage(),
		});

		expect(data.languages).toEqual(["en", "de"]);
	});

	test("leaves the languages of a post saved without any empty", async () => {
		const post = await LFGPostFactory.create({
			authorId: authorId(),
			languages: null,
		});

		const data = await lfgNewLoader({
			user: authorId(),
			url: lfgNewPostPage(post.id),
		});

		expect(data.languages).toBeNull();
	});
});
