import clsx from "clsx";
import type * as React from "react";
import { Link } from "react-router";
import type { CommonUser } from "~/utils/kysely.server";
import { smallImageUrl } from "~/utils/urls";
import { Avatar } from "./Avatar";
import styles from "./ListItem.module.css";

export function ListLink({
	children,
	to,
	isActive,
	icon,
	imageUrl,
	overlayIconUrl,
	user,
	subtitle,
	badge,
	badgeVariant,
}: {
	children: React.ReactNode;
	to: string;
	isActive?: boolean;
	icon?: React.ReactNode;
	imageUrl?: string;
	overlayIconUrl?: string;
	user?: Pick<CommonUser, "id" | "avatar">;
	subtitle?: React.ReactNode;
	badge?: React.ReactNode;
	badgeVariant?: "default" | "warning";
}) {
	return (
		<Link
			to={to}
			prefetch="intent"
			className={styles.listLink}
			aria-current={isActive ? "page" : undefined}
		>
			<ListItemContent
				icon={icon}
				user={user}
				imageUrl={imageUrl}
				overlayIconUrl={overlayIconUrl}
				subtitle={subtitle}
				badge={badge}
				badgeVariant={badgeVariant}
				suppressSubtitleHydrationWarning
			>
				{children}
			</ListItemContent>
		</Link>
	);
}

export function ListButton({
	children,
	icon,
	user,
	subtitle,
	badge,
	badgeVariant,
	cornerIcon,
	...rest
}: {
	children: React.ReactNode;
	icon?: React.ReactNode;
	user?: Pick<CommonUser, "id" | "avatar">;
	subtitle?: string | null;
	badge?: string | null;
	badgeVariant?: "default" | "warning";
	/** Small icon in the top right corner, at the end of the title's line, marking the item */
	cornerIcon?: React.ReactNode;
} & Omit<React.ComponentProps<"button">, "children">) {
	return (
		<button type="button" className={styles.listButton} {...rest}>
			<ListItemContent
				icon={icon}
				user={user}
				subtitle={subtitle}
				badge={badge}
				badgeVariant={badgeVariant}
				cornerIcon={cornerIcon}
			>
				{children}
			</ListItemContent>
		</button>
	);
}

export function ListItemButton({
	children,
	className,
	onClick,
}: {
	children: React.ReactNode;
	className?: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			className={clsx(styles.listButton, className)}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

export function ListItemImage({ src }: { src: string }) {
	return (
		<img
			src={smallImageUrl(src)}
			alt=""
			className={styles.listLinkImage}
			loading="lazy"
		/>
	);
}

export function ListItemTexts({ children }: { children: React.ReactNode }) {
	return <div className={styles.listLinkContent}>{children}</div>;
}

export function ListItemTitle({
	children,
	className,
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<span className={clsx(styles.listLinkTitle, "truncate", className)}>
			{children}
		</span>
	);
}

export function ListItemSubtitle({ children }: { children: React.ReactNode }) {
	return (
		<span className={clsx(styles.listLinkSubtitle, "truncate")}>
			{children}
		</span>
	);
}

function ListItemContent({
	children,
	icon,
	user,
	imageUrl,
	overlayIconUrl,
	subtitle,
	badge,
	badgeVariant,
	cornerIcon,
	suppressSubtitleHydrationWarning,
}: {
	children: React.ReactNode;
	/** Custom leading visual, takes precedence over `user` and `imageUrl` */
	icon?: React.ReactNode;
	user?: Pick<CommonUser, "id" | "avatar">;
	imageUrl?: string;
	overlayIconUrl?: string;
	subtitle?: React.ReactNode;
	badge?: React.ReactNode;
	badgeVariant?: "default" | "warning";
	cornerIcon?: React.ReactNode;
	suppressSubtitleHydrationWarning?: boolean;
}) {
	const title = (
		<span className={clsx(styles.listLinkTitle, "truncate")}>{children}</span>
	);

	return (
		<>
			{icon ? (
				icon
			) : user ? (
				<Avatar user={user} size="xxsm" />
			) : imageUrl ? (
				<div className={styles.listLinkImageContainer}>
					<img
						src={smallImageUrl(imageUrl)}
						alt=""
						className={styles.listLinkImage}
						loading="lazy"
					/>
					{overlayIconUrl ? (
						<img
							src={overlayIconUrl}
							alt=""
							className={styles.listLinkOverlayIcon}
							loading="lazy"
						/>
					) : null}
				</div>
			) : null}
			<div className={styles.listLinkContent}>
				{cornerIcon ? (
					<div className={styles.listLinkTitleRow}>
						{title}
						<span className={styles.listLinkCornerIcon}>{cornerIcon}</span>
					</div>
				) : (
					title
				)}
				{subtitle || badge ? (
					<div className={styles.listLinkSubtitleRow}>
						{subtitle ? (
							<span
								className={clsx(styles.listLinkSubtitle, "truncate")}
								suppressHydrationWarning={suppressSubtitleHydrationWarning}
							>
								{subtitle}
							</span>
						) : null}
						{typeof badge === "string" ? (
							<span
								className={clsx(styles.listLinkBadge, {
									[styles.listLinkBadgeWarning]: badgeVariant === "warning",
								})}
							>
								{badge}
							</span>
						) : (
							badge
						)}
					</div>
				) : null}
			</div>
		</>
	);
}
