import type { JSX } from "@solidjs/web";
import { children, omit } from "solid-js";
import type { CommonUser } from "~/utils/kysely.server";
import { smallImageUrl } from "~/utils/urls";
import { Avatar } from "./Avatar";
import styles from "./ListItem.module.css";

export function ListLink(props: {
	children: JSX.Element;
	to: string;
	isActive?: boolean;
	icon?: JSX.Element;
	imageUrl?: string;
	overlayIconUrl?: string;
	user?: Pick<CommonUser, "id" | "avatar">;
	subtitle?: JSX.Element;
	badge?: JSX.Element;
	badgeVariant?: "default" | "warning";
}) {
	return (
		<a
			href={props.to}
			class={styles.listLink}
			// authored, so the router leaves it: React's Link doesn't mark a link to the current page as current
			aria-current={props.isActive ? "page" : "false"}
		>
			<ListItemContent
				icon={props.icon}
				user={props.user}
				imageUrl={props.imageUrl}
				overlayIconUrl={props.overlayIconUrl}
				subtitle={props.subtitle}
				badge={props.badge}
				badgeVariant={props.badgeVariant}
			>
				{props.children}
			</ListItemContent>
		</a>
	);
}

export function ListButton(
	props: {
		children: JSX.Element;
		icon?: JSX.Element;
		user?: Pick<CommonUser, "id" | "avatar">;
		subtitle?: string | null;
		badge?: string | null;
		badgeVariant?: "default" | "warning";
		/** Small icon in the top right corner, at the end of the title's line, marking the item */
		cornerIcon?: JSX.Element;
	} & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
) {
	const rest = omit(
		props,
		"children",
		"icon",
		"user",
		"subtitle",
		"badge",
		"badgeVariant",
		"cornerIcon",
	);

	return (
		<button type="button" class={styles.listButton} {...rest}>
			<ListItemContent
				icon={props.icon}
				user={props.user}
				subtitle={props.subtitle}
				badge={props.badge}
				badgeVariant={props.badgeVariant}
				cornerIcon={props.cornerIcon}
			>
				{props.children}
			</ListItemContent>
		</button>
	);
}

export function ListItemButton(props: {
	children: JSX.Element;
	class?: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			class={[styles.listButton, props.class]}
			onClick={() => props.onClick()}
		>
			{props.children}
		</button>
	);
}

export function ListItemImage(props: { src: string }) {
	return (
		<img
			src={smallImageUrl(props.src)}
			alt=""
			class={styles.listLinkImage}
			loading="lazy"
		/>
	);
}

export function ListItemTexts(props: { children: JSX.Element }) {
	return <div class={styles.listLinkContent}>{props.children}</div>;
}

export function ListItemTitle(props: {
	children: JSX.Element;
	class?: string;
}) {
	return (
		<span class={[styles.listLinkTitle, "truncate", props.class]}>
			{props.children}
		</span>
	);
}

export function ListItemSubtitle(props: { children: JSX.Element }) {
	return (
		<span class={[styles.listLinkSubtitle, "truncate"]}>{props.children}</span>
	);
}

function ListItemContent(props: {
	children: JSX.Element;
	/** Custom leading visual, takes precedence over `user` and `imageUrl` */
	icon?: JSX.Element;
	user?: Pick<CommonUser, "id" | "avatar">;
	imageUrl?: string;
	overlayIconUrl?: string;
	subtitle?: JSX.Element;
	badge?: JSX.Element;
	badgeVariant?: "default" | "warning";
	cornerIcon?: JSX.Element;
}) {
	const icon = children(() => props.icon);
	const cornerIcon = children(() => props.cornerIcon);
	const subtitle = children(() => props.subtitle);
	const badge = children(() => props.badge);

	return (
		<>
			{icon() ? (
				icon()
			) : props.user ? (
				<Avatar user={props.user} size="xxsm" />
			) : props.imageUrl ? (
				<div class={styles.listLinkImageContainer}>
					<img
						src={smallImageUrl(props.imageUrl)}
						alt=""
						class={styles.listLinkImage}
						loading="lazy"
					/>
					{props.overlayIconUrl ? (
						<img
							src={props.overlayIconUrl}
							alt=""
							class={styles.listLinkOverlayIcon}
							loading="lazy"
						/>
					) : null}
				</div>
			) : null}
			<div class={styles.listLinkContent}>
				{cornerIcon() ? (
					<div class={styles.listLinkTitleRow}>
						<span class={[styles.listLinkTitle, "truncate"]}>
							{props.children}
						</span>
						<span class={styles.listLinkCornerIcon}>{cornerIcon()}</span>
					</div>
				) : (
					<span class={[styles.listLinkTitle, "truncate"]}>
						{props.children}
					</span>
				)}
				{subtitle() || badge() ? (
					<div class={styles.listLinkSubtitleRow}>
						{subtitle() ? (
							<span class={[styles.listLinkSubtitle, "truncate"]}>
								{subtitle()}
							</span>
						) : null}
						{typeof badge() === "string" ? (
							<span
								class={[
									styles.listLinkBadge,
									{
										[styles.listLinkBadgeWarning]:
											props.badgeVariant === "warning",
									},
								]}
							>
								{badge()}
							</span>
						) : (
							badge()
						)}
					</div>
				) : null}
			</div>
		</>
	);
}
