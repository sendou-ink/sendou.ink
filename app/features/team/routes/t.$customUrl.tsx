import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, For } from "solid-js";
import { Flag } from "~/components/Flag";
import { BskyIcon } from "~/components/icons/Bsky";
import { containerClassName, Main } from "~/components/Main";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { bskyUrl, navIconUrl, TEAM_SEARCH_PAGE, teamPage } from "~/utils/urls";
import * as queries from "../api/team-queries";
import { TeamContext, useTeamData } from "../team-hooks";
import styles from "./t.$customUrl.module.css";

export const route = defineFileRoute("/t/:customUrl", {
	preload: ({ params }) => void queries.teamLayout(params.customUrl),
	info: {
		customTheme: (params) =>
			queries.teamLayout(params.customUrl).then((data) => data.customTheme),
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["team"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing team), the breadcrumb just leaves it out
		const data = await queries
			.teamLayout(match.params.customUrl as string)
			.catch(() => null);
		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("t"),
				href: TEAM_SEARCH_PAGE,
				type: "IMAGE" as const,
			},
			{
				text: data.team.name,
				href: teamPage(data.team.customUrl),
				type: "TEXT" as const,
			},
		];
	},
};

export default function TeamPage(
	props: RouteProps<"/t/:customUrl"> & { children?: JSX.Element },
) {
	const data = createMemo(() => queries.teamLayout(props.params.customUrl));

	useMetaTags(() => ({
		title: data().team.name,
		description: data().team.bio ?? undefined,
		image: data().team.avatarUrl
			? {
					url: data().team.avatarUrl!,
					dimensions: {
						width: 124,
						height: 124,
					},
				}
			: undefined,
	}));

	// breakout container so the schedule tab's table can use the full content area
	return (
		<TeamContext value={data}>
			<UserCardsContext value={() => data().userCards}>
				<Main breakoutContainer>
					<div class={`${containerClassName("normal")} stack sm`}>
						<div class="stack sm">
							<TeamBanner />
						</div>
						<MobileTeamNameCountry />
						{/* the server left the page out when the team is missing */}
						{data() ? props.children : null}
					</div>
				</Main>
			</UserCardsContext>
		</TeamContext>
	);
}

function useMemberCountries() {
	const data = useTeamData();

	return () =>
		R.unique(
			data()
				.team.members.map((member) => member.country)
				.filter((country) => country !== null),
		);
}

function TeamBanner() {
	const data = useTeamData();
	const countries = useMemberCountries();

	return (
		<>
			<div
				class={[
					styles.banner,
					{ [styles.bannerPlaceholder]: !data().team.bannerUrl },
				]}
				style={
					data().team.bannerUrl
						? { "--team-banner-img": `url("${data().team.bannerUrl}")` }
						: undefined
				}
			>
				{data().team.avatarUrl ? (
					<div class={styles.bannerAvatar}>
						<div>
							<img src={data().team.avatarUrl!} alt="" />
						</div>
					</div>
				) : null}
				<div class={styles.bannerFlags}>
					<For each={countries()}>
						{(country) => <Flag countryCode={country} />}
					</For>
				</div>
				<div class={styles.bannerName}>
					{data().team.tag ? (
						<div class={`${styles.bannerTag} ${styles.bannerTagDesktop}`}>
							{data().team.tag}
						</div>
					) : null}
					<div class={styles.bannerNameRow}>
						<span class={styles.bannerNameText}>{data().team.name}</span>
						<BskyLink />
					</div>
				</div>
			</div>
			{data().team.avatarUrl ? <div class={styles.bannerAvatarSpacer} /> : null}
		</>
	);
}

function MobileTeamNameCountry() {
	const data = useTeamData();
	const countries = useMemberCountries();

	return (
		<div class={styles.mobileNameCountry}>
			<div class="stack horizontal sm">
				<For each={countries()}>
					{(country) => <Flag countryCode={country} tiny />}
				</For>
			</div>
			<div class={styles.mobileTeamName}>
				{data().team.name}
				<BskyLink />
			</div>
			{data().team.tag ? (
				<div class={`${styles.bannerTag} ${styles.bannerTagMobile}`}>
					{data().team.tag}
				</div>
			) : null}
		</div>
	);
}

function BskyLink() {
	const data = useTeamData();

	return (
		<>
			{data().team.bsky ? (
				<a
					class={styles.bskyLink}
					data-testid="bsky-link"
					href={bskyUrl(data().team.bsky!)}
					target="_blank"
					rel="noreferrer"
				>
					<BskyIcon />
				</a>
			) : null}
		</>
	);
}
