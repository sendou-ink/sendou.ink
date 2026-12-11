// twin-of: SubPageHeader.tsx@f3ecd4e55ea4
import type { JSX } from "@solidjs/web";
import { Avatar } from "~/components/Avatar";
import { BackLink } from "~/components/BackLink";
import { PageHeader } from "~/components/PageHeader";
import type { CommonUser } from "~/utils/kysely.server";
import { userPage } from "~/utils/urls";
import styles from "./SubPageHeader.module.css";

export function SubPageHeader(props: {
	user: CommonUser;
	title: JSX.Element;
	subtitle?: JSX.Element;
	children?: JSX.Element;
}) {
	return (
		<PageHeader
			title={props.title}
			subtitle={props.subtitle}
			back={
				<BackLink to={userPage(props.user)} aria-label="Back to profile">
					<Avatar user={props.user} size="xxs" class={styles.avatar} />
					<span class={[styles.username, "truncate"]}>
						{props.user.username}
					</span>
				</BackLink>
			}
		>
			{props.children}
		</PageHeader>
	);
}
