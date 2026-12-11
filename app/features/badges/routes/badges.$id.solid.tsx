// twin-of: badges.$id.tsx@67f14a14f549
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { For, Show } from "solid-js";
import { Badge } from "~/components/Badge";
import { LinkButton } from "~/components/elements/Button";
import { useLoaderData } from "~/glue/matches";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { metaTags, type SerializeFrom } from "~/utils/remix";
import { badgeEditPage, badgeUrl, userPage } from "~/utils/urls";
import { BadgeExplanation } from "../components/BadgeExplanation";
import * as BadgeOrigin from "../core/BadgeOrigin";
import * as BadgeOwners from "../core/BadgeOwners";
import type { loader } from "../loaders/badges.$id.server";
import styles from "./badges.$id.module.css";

export const meta: MetaFunction = (args) => {
	const data = args.loaderData as SerializeFrom<typeof loader> | null;

	if (!data) return [];

	const ownerCount = BadgeOwners.total(data.badge.owners);

	return metaTags({
		title: data.badge.displayName,
		ogTitle: `${data.badge.displayName} (Splatoon badge)`,
		description: `See who owns the ${data.badge.displayName} badge on sendou.ink. Awarded ${ownerCount} time${ownerCount === 1 ? "" : "s"} so far.`,
		image: {
			url: badgeUrl({ code: data.badge.code, extension: "gif" }),
			dimensions: { width: 200, height: 200 },
		},
		location: args.location,
	});
};

export interface BadgeDetailsContext {
	badge: SerializeFrom<typeof loader>["badge"];
}

export default function BadgeDetailsPage(props: { children?: JSX.Element }) {
	const isStaff = useHasRole("STAFF");
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation("badges");

	const canManageBadge = useHasPermission(() => data.badge, "MANAGE");

	return (
		<div class="stack md items-center">
			{props.children}
			<Badge badge={data.badge} isAnimated size={200} />
			<div>
				<div class={styles.explanation} data-testid="badge-explanation">
					<BadgeExplanation badge={data.badge} />
				</div>
				<div class={styles.managers} data-testid="badge-credits">
					<Trans
						t={t as (key: string) => string}
						i18nKey="managedBy"
						components={[
							() => (
								<span>
									<Show
										when={data.badge.managers.length > 0}
										fallback={<span>???</span>}
									>
										<For each={data.badge.managers}>
											{(manager, idx) => (
												<span>
													<a href={userPage(manager)}>{manager.username}</a>
													{idx() < data.badge.managers.length - 1 ? ", " : ""}
												</span>
											)}
										</For>
									</Show>
								</span>
							),
						]}
					/>{" "}
					(
					<Trans
						t={t as (key: string) => string}
						i18nKey="madeBy"
						components={[() => <BadgeMaker badge={data.badge} />]}
					/>
					)
				</div>
			</div>
			{isStaff() || canManageBadge() ? (
				<LinkButton
					to={badgeEditPage(data.badge.id)}
					variant="outlined"
					size="small"
				>
					Edit
				</LinkButton>
			) : null}
			<div class={styles.ownersContainer}>
				<ul class={styles.owners} data-testid="badge-owners">
					<For each={data.badge.owners}>
						{(owner) => (
							<li>
								<span
									class={[
										styles.count,
										{
											invisible: owner.count <= 1,
										},
									]}
								>
									×{owner.count}
								</span>
								<span>{owner.username}</span>
							</li>
						)}
					</For>
				</ul>
			</div>
		</div>
	);
}

function BadgeMaker(props: { badge: SerializeFrom<typeof loader>["badge"] }) {
	return (
		<Show
			when={props.badge.author}
			fallback={<span>{BadgeOrigin.legacyMakerName(props.badge)}</span>}
		>
			{(author) => <a href={userPage(author())}>{author().username}</a>}
		</Show>
	);
}
