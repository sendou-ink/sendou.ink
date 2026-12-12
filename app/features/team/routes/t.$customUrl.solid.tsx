// twin-of: t.$customUrl.tsx@11a44f42af53
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { For } from "solid-js";
import { Flag } from "~/components/Flag";
import { BskyIcon } from "~/components/icons/Bsky";
import { containerClassName, Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { bskyUrl, navIconUrl, TEAM_SEARCH_PAGE, teamPage } from "~/utils/urls";
import type { loader } from "../loaders/t.$customUrl.server";
import styles from "./t.$customUrl.module.css";

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: args.loaderData.team.name,
		description: args.loaderData.team.bio ?? undefined,
		location: args.location,
		image: args.loaderData.team.avatarUrl
			? {
					url: args.loaderData.team.avatarUrl,
					dimensions: {
						width: 124,
						height: 124,
					},
				}
			: undefined,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["team"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("t"),
				href: TEAM_SEARCH_PAGE,
				type: "IMAGE",
			},
			{
				text: data.team.name,
				href: teamPage(data.team.customUrl),
				type: "TEXT",
			},
		];
	},
};

export default function TeamPage(props: { children?: JSX.Element }) {
	// breakout container so the schedule tab's table can use the full content area
	return (
		<Main breakoutContainer>
			<div class={`${containerClassName("normal")} stack sm`}>
				<div class="stack sm">
					<TeamBanner />
				</div>
				<MobileTeamNameCountry />
				{props.children}
			</div>
		</Main>
	);
}

function useMemberCountries() {
	const data = useLoaderData<typeof loader>();

	return () =>
		R.unique(
			data.team.members
				.map((member) => member.country)
				.filter((country) => country !== null),
		);
}

function TeamBanner() {
	const data = useLoaderData<typeof loader>();
	const countries = useMemberCountries();

	return (
		<>
			<div
				class={[
					styles.banner,
					{ [styles.bannerPlaceholder]: !data.team.bannerUrl },
				]}
				style={
					data.team.bannerUrl
						? { "--team-banner-img": `url("${data.team.bannerUrl}")` }
						: undefined
				}
			>
				{data.team.avatarUrl ? (
					<div class={styles.bannerAvatar}>
						<div>
							<img src={data.team.avatarUrl} alt="" />
						</div>
					</div>
				) : null}
				<div class={styles.bannerFlags}>
					<For each={countries()}>
						{(country) => <Flag countryCode={country} />}
					</For>
				</div>
				<div class={styles.bannerName}>
					{data.team.tag ? (
						<div class={`${styles.bannerTag} ${styles.bannerTagDesktop}`}>
							{data.team.tag}
						</div>
					) : null}
					<div class={styles.bannerNameRow}>
						<span class={styles.bannerNameText}>{data.team.name}</span>
						<BskyLink />
					</div>
				</div>
			</div>
			{data.team.avatarUrl ? <div class={styles.bannerAvatarSpacer} /> : null}
		</>
	);
}

function MobileTeamNameCountry() {
	const data = useLoaderData<typeof loader>();
	const countries = useMemberCountries();

	return (
		<div class={styles.mobileNameCountry}>
			<div class="stack horizontal sm">
				<For each={countries()}>
					{(country) => <Flag countryCode={country} tiny />}
				</For>
			</div>
			<div class={styles.mobileTeamName}>
				{data.team.name}
				<BskyLink />
			</div>
			{data.team.tag ? (
				<div class={`${styles.bannerTag} ${styles.bannerTagMobile}`}>
					{data.team.tag}
				</div>
			) : null}
		</div>
	);
}

function BskyLink() {
	const data = useLoaderData<typeof loader>();

	return (
		<>
			{data.team.bsky ? (
				<a
					class={styles.bskyLink}
					data-testid="bsky-link"
					href={bskyUrl(data.team.bsky)}
					target="_blank"
					rel="noreferrer"
				>
					<BskyIcon />
				</a>
			) : null}
		</>
	);
}
