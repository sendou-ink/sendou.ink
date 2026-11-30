import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { BackLink } from "~/components/BackLink";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { UserLink } from "~/components/UserLink";
import { useUser } from "~/features/auth/core/user";
import { useHasPermission } from "~/modules/permissions/hooks";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";
import { action } from "../actions/helpdesk.$id.server";
import { HelpdeskCategoryIcon } from "../components/HelpdeskCategoryIcon";
import { HelpdeskConversation } from "../components/HelpdeskConversation";
import { HelpdeskPostStatusBadge } from "../components/HelpdeskPostStatusBadge";
import type { HelpdeskPostFact } from "../core/HelpdeskCategory";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { loader } from "../loaders/helpdesk.$id.server";
import styles from "./helpdesk.$id.module.css";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function HelpdeskPostPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const canCancel = useHasPermission(data.post, "CANCEL");
	const canHandle = useHasPermission(data.post, "HANDLE");
	const { post } = data;

	return (
		<Main halfWidth className="stack lg">
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={HELPDESK_PAGE} />}
			/>
			<article className={styles.post}>
				<header className={styles.header}>
					<HelpdeskCategoryIcon category={post.category} />
					<h2 className={styles.title}>
						{t(`helpdesk:categories.${post.category}.name`)}
					</h2>
					<HelpdeskPostStatusBadge
						status={post.status}
						outcome={post.outcome}
					/>
				</header>
				{post.status === "ASSIGNED" && post.assignedUser ? (
					<div className={styles.handledBy}>
						{t("helpdesk:post.handledBy", {
							user: post.assignedUser.username,
						})}
					</div>
				) : null}
				<dl className={styles.facts}>
					{post.author.id !== user?.id ? (
						<Fact label={t("helpdesk:post.requestedBy")}>
							<UserLink user={post.author} />
						</Fact>
					) : null}
					{data.facts.map((fact) => (
						<PostFact key={fact.label} fact={fact} />
					))}
					{post.message ? (
						<Fact label={t("helpdesk:post.message")}>
							<span className={styles.message}>{post.message}</span>
						</Fact>
					) : null}
					<Fact label={t("helpdesk:post.opened")}>
						<LocaleTime
							date={post.createdAt}
							options={{
								day: "numeric",
								month: "short",
								year: "numeric",
								hour: "numeric",
								minute: "numeric",
							}}
							inline
						/>
					</Fact>
				</dl>
			</article>
			{data.threadRoomId !== null ? (
				<HelpdeskConversation
					threadRoomId={data.threadRoomId}
					notesRoomId={data.notesRoomId}
					canHandle={canHandle}
					isResolved={post.status === "RESOLVED"}
				/>
			) : null}
			{canCancel ? (
				<ActionButton
					schema={helpdeskPostActionSchema}
					action="CANCEL"
					variant="minimal-destructive"
					size="small"
					formClassName="self-center"
					testId="helpdesk-cancel-button"
					confirm={{
						dialogHeading: t("helpdesk:post.cancel.confirm"),
						description: t("helpdesk:post.cancel.description"),
						submitButtonText: t("helpdesk:post.cancel"),
						submitButtonVariant: "destructive",
					}}
				>
					{t("helpdesk:post.cancel")}
				</ActionButton>
			) : null}
		</Main>
	);
}

function PostFact({ fact }: { fact: HelpdeskPostFact }) {
	const { t } = useTranslation(["forms"]);
	const data = useLoaderData<typeof loader>();

	const label = t(fact.label as never);

	switch (fact.type) {
		case "USER": {
			const user = data.users.find((candidate) => candidate.id === fact.userId);
			return (
				<Fact label={label}>
					{user ? <UserLink user={user} /> : `#${fact.userId}`}
				</Fact>
			);
		}
		case "OPTION":
			return <Fact label={label}>{t(fact.labelKey as never)}</Fact>;
		case "URL":
			return (
				<Fact label={label}>
					<a href={fact.value} target="_blank" rel="noreferrer nofollow">
						{fact.value}
					</a>
				</Fact>
			);
		case "TEXT":
			return <Fact label={label}>{fact.value}</Fact>;
	}
}

function Fact({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className={styles.fact}>
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	);
}
