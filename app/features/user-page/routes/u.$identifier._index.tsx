import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton } from "~/components/elements/Button";
import { Flag } from "~/components/Flag";
import {
	Pencil as EditIcon,
	Puzzle as PuzzleIcon,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import {
	UserCard,
	UserCardsContext,
} from "~/features/user-card/components/UserCard";
import { useRomanizedName } from "~/hooks/useRomanizedName";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { countryCodeToTranslatedName } from "~/utils/i18n";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/user-page-queries";
import { MutualFriends } from "../components/MutualFriends";
import { UserPageIconNav } from "../components/UserPageIconNav";
import { Widget } from "../components/Widget";
import { useUserPageLayoutData, useUserPageNavItems } from "../user-page-hooks";
import styles from "./u.$identifier._index.module.css";

export const route = defineFileRoute("/u/:identifier", {
	preload: ({ params }) => {
		void queries.userWidgets(params.identifier);
	},
});

export const handle: SendouRouteHandle = {
	i18n: [
		"badges",
		"team",
		"org",
		"vods",
		"lfg",
		"builds",
		"weapons",
		"gear",
		"analyzer",
		"trophies",
	],
};

export default function UserInfoPage(props: RouteProps<"/u/:identifier">) {
	const { t, i18n } = useTranslation(["user"]);
	const data = createMemo(() => queries.userWidgets(props.params.identifier));
	const user = useUser();
	const layoutData = useUserPageLayoutData();
	const navItems = useUserPageNavItems();

	const mainWidgets = () => data().widgets.filter((w) => w.slot === "main");
	const sideWidgets = () => data().widgets.filter((w) => w.slot === "side");

	const isOwnPage = () => layoutData().user.id === user()?.id;
	const romanizedUsername = useRomanizedName(() => layoutData().user.username);
	const identifier = () =>
		layoutData().user.customUrl ?? String(layoutData().user.id);

	return (
		<UserCardsContext value={() => data().userCards}>
			<div class={styles.container}>
				<div class="stack sm">
					<div class={styles.header}>
						<UserCard userId={layoutData().user.id}>
							<Avatar
								user={layoutData().user}
								size="xmd"
								loading="eager"
								withStatus
							/>
						</UserCard>
						<div class={styles.userInfo}>
							<div class={styles.nameGroup}>
								{romanizedUsername() ? (
									<div class={styles.reading}>{romanizedUsername()}</div>
								) : null}
								<h1 class={styles.username}>
									<UserCard userId={layoutData().user.id}>
										{layoutData().user.username}
									</UserCard>
								</h1>
								<ProfileSubtitle
									inGameName={layoutData().user.inGameName}
									pronouns={layoutData().user.pronouns}
									plusTier={layoutData().user.plusTier}
									country={layoutData().user.country}
									language={i18n.language}
								/>
							</div>
						</div>
						<div class={styles.desktopIconNav}>
							<UserPageIconNav items={navItems()} />
						</div>
					</div>
					<MutualFriends mutualFriends={layoutData().mutualFriends} />
				</div>
				{isOwnPage() ? (
					<div class={styles.editButtons}>
						<LinkButton
							to={`/u/${identifier()}/edit-widgets`}
							variant="outlined"
							size="small"
							icon={<PuzzleIcon />}
						>
							{t("user:widgets.edit")}
						</LinkButton>
						<LinkButton
							to={`/u/${identifier()}/edit`}
							variant="outlined"
							size="small"
							icon={<EditIcon />}
						>
							{t("user:widgets.editProfile")}
						</LinkButton>
					</div>
				) : null}

				<div class={styles.mobileIconNav}>
					<UserPageIconNav items={navItems()} />
				</div>

				<div class={styles.widgets}>
					<div class={styles.side}>
						<For each={sideWidgets()} keyed={(widget) => widget.id}>
							{(widget) => (
								<Widget
									widget={widget()}
									user={layoutData().user}
									gameBadgeNames={data().gameBadgeNames}
								/>
							)}
						</For>
					</div>
					<div class={styles.main}>
						<For each={mainWidgets()} keyed={(widget) => widget.id}>
							{(widget) => (
								<Widget
									widget={widget()}
									user={layoutData().user}
									gameBadgeNames={data().gameBadgeNames}
								/>
							)}
						</For>
					</div>
				</div>
			</div>
		</UserCardsContext>
	);
}

type SubtitlePart = { type: "text"; text: string } | { type: "country" };

function ProfileSubtitle(props: {
	inGameName: string | null;
	pronouns: { subject: string; object: string } | null;
	plusTier: number | null;
	country: string | null;
	language: string;
}) {
	const parts = (): SubtitlePart[] => {
		const result: SubtitlePart[] = [];

		if (props.inGameName) {
			result.push({ type: "text", text: props.inGameName });
		}

		if (props.plusTier) {
			result.push({ type: "text", text: `+${props.plusTier}` });
		}

		if (props.pronouns) {
			result.push({
				type: "text",
				text: `${props.pronouns.subject}/${props.pronouns.object}`,
			});
		}

		if (props.country) {
			result.push({ type: "country" });
		}

		return result;
	};

	return (
		<>
			{parts().length === 0 ? null : (
				<div class={styles.subtitle}>
					<For each={parts()} keyed={false}>
						{(part, i) => (
							<span class="stack horizontal xs items-center">
								{i > 0 ? <span>·</span> : null}
								{part().type === "country" ? (
									<span class="stack horizontal xs items-center">
										<Flag countryCode={props.country!} tiny />
										{countryCodeToTranslatedName({
											countryCode: props.country!,
											language: props.language,
										})}
									</span>
								) : (
									(part() as Extract<SubtitlePart, { type: "text" }>).text
								)}
							</span>
						)}
					</For>
				</div>
			)}
		</>
	);
}
