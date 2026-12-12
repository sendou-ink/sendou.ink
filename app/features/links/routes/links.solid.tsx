// twin-of: links.tsx@b5aa5618bf63

import { DiscordIcon } from "~/components/icons/Discord";
import { YouTubeIcon } from "~/components/icons/YouTube";
import { Main } from "~/components/Main";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { LINKS_PAGE, navIconUrl } from "~/utils/urls";
import links from "../links.json";
import styles from "./links.module.css";

export const handle: SendouRouteHandle = {
	breadcrumb: () => ({
		imgPath: navIconUrl("links"),
		href: LINKS_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Links",
		ogTitle: "Splatoon link collection",
		description:
			"Collection of useful Splatoon guides, Discord servers and other resources.",
		image: ogPageImage("links"),
		location: args.location,
	});
};

export default function LinksPage() {
	return (
		<Main>
			<div class="stack md">
				{links
					.toSorted((a, b) => a.title.localeCompare(b.title))
					.map((link) => {
						const isDiscord = link.url.includes("discord");
						const isYoutube = link.url.includes("youtube");

						return (
							<div>
								<h2 class="text-sm">
									<a
										href={link.url}
										target="_blank"
										rel="noopener noreferrer"
										class="stack sm horizontal items-center"
									>
										{link.title}
										{isDiscord ? (
											<DiscordIcon class={styles.discordIcon} />
										) : null}
										{isYoutube ? (
											<YouTubeIcon class={styles.youtubeIcon} />
										) : null}
									</a>
								</h2>
								<div class="text-sm text-lighter">{link.description}</div>
							</div>
						);
					})}
			</div>
		</Main>
	);
}
