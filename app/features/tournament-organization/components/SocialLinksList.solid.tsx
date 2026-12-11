// twin-of: SocialLinksList.tsx@0f3d7074699f
import { For, Match, Switch } from "solid-js";
import { BskyIcon } from "~/components/icons/Bsky";
import { Link } from "~/components/icons/lucide";
import { TwitchIcon } from "~/components/icons/Twitch";
import { YouTubeIcon } from "~/components/icons/YouTube";
import styles from "./SocialLinksList.module.css";

export function SocialLinksList(props: { links: string[] }) {
	return (
		<div class="stack sm text-sm">
			<For each={props.links}>{(url) => <SocialLink url={url} />}</For>
		</div>
	);
}

function SocialLink(props: { url: string }) {
	const type = () => urlToLinkType(props.url);

	return (
		<a
			href={props.url}
			target="_blank"
			rel="noreferrer"
			class={styles.socialLink}
		>
			<div
				class={[
					styles.socialLinkIconContainer,
					{
						[styles.socialLinkYoutube]: type() === "youtube",
						[styles.socialLinkTwitch]: type() === "twitch",
						[styles.socialLinkBsky]: type() === "bsky",
					},
				]}
			>
				<SocialLinkIcon url={props.url} />
			</div>
			<span class="truncate">{props.url}</span>
		</a>
	);
}

function SocialLinkIcon(props: { url: string }) {
	const type = () => urlToLinkType(props.url);

	return (
		<Switch fallback={<Link />}>
			<Match when={type() === "twitch"}>
				<TwitchIcon />
			</Match>
			<Match when={type() === "youtube"}>
				<YouTubeIcon />
			</Match>
			<Match when={type() === "bsky"}>
				<BskyIcon />
			</Match>
		</Switch>
	);
}

const urlToLinkType = (url: string) => {
	if (url.includes("twitch.tv")) {
		return "twitch";
	}

	if (url.includes("youtube.com")) {
		return "youtube";
	}

	if (url.includes("bsky.app")) {
		return "bsky";
	}

	return null;
};
