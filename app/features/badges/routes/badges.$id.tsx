import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Show } from "solid-js";
import { Badge } from "~/components/Badge";
import { LinkButton } from "~/components/elements/Button";
import { useMetaTags } from "~/hooks/useMetaTags";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { badgeEditPage, badgeUrl, userPage } from "~/utils/urls";
import * as queries from "../api/badge-queries";
import { BadgeExplanation } from "../components/BadgeExplanation";
import * as BadgeOrigin from "../core/BadgeOrigin";
import * as BadgeOwners from "../core/BadgeOwners";
import styles from "./badges.$id.module.css";

export const route = defineFileRoute("/badges/:id", {
	preload: ({ params }) => void queries.badgeDetails(params.id),
	info: { standalone: true },
});

export default function BadgeDetailsPage(props: RouteProps<"/badges/:id">) {
	const isStaff = useHasRole("STAFF");
	const badge = createMemo(() => queries.badgeDetails(props.params.id));
	const { t } = useTranslation("badges");

	const canManageBadge = useHasPermission(badge, "MANAGE");
	const ownerCount = () => BadgeOwners.total(badge().owners);

	useMetaTags(() => ({
		title: badge().displayName,
		ogTitle: `${badge().displayName} (Splatoon badge)`,
		description: `See who owns the ${badge().displayName} badge on sendou.ink. Awarded ${ownerCount()} time${ownerCount() === 1 ? "" : "s"} so far.`,
		image: {
			url: badgeUrl({ code: badge().code, extension: "gif" }),
			dimensions: { width: 200, height: 200 },
		},
	}));

	return (
		<div class="stack md items-center">
			{props.children}
			<Badge badge={badge()} isAnimated size={200} />
			<div>
				<div class={styles.explanation} data-testid="badge-explanation">
					<BadgeExplanation badge={badge()} />
				</div>
				<div class={styles.managers} data-testid="badge-credits">
					<Trans
						t={t as (key: string) => string}
						i18nKey="managedBy"
						components={[() => <BadgeManagers badge={badge()} />]}
					/>{" "}
					(
					<Trans
						t={t as (key: string) => string}
						i18nKey="madeBy"
						components={[() => <BadgeMaker badge={badge()} />]}
					/>
					)
				</div>
			</div>
			{isStaff() || canManageBadge() ? (
				<LinkButton
					to={badgeEditPage(badge().id)}
					variant="outlined"
					size="small"
				>
					Edit
				</LinkButton>
			) : null}
			<div class={styles.ownersContainer}>
				<ul class={styles.owners} data-testid="badge-owners">
					<For each={badge().owners} keyed={(owner) => owner.id}>
						{(owner) => (
							<li>
								<span
									class={[
										styles.count,
										{
											invisible: owner().count <= 1,
										},
									]}
								>
									×{owner().count}
								</span>
								<span>{owner().username}</span>
							</li>
						)}
					</For>
				</ul>
			</div>
		</div>
	);
}

function BadgeManagers(props: { badge: queries.BadgeData }) {
	return (
		<Show when={props.badge.managers.length > 0} fallback={<span>???</span>}>
			<span>
				<For each={props.badge.managers} keyed={(manager) => manager.userId}>
					{(manager, idx) => (
						<span>
							<a href={userPage(manager())}>{manager().username}</a>
							{idx() < props.badge.managers.length - 1 ? ", " : ""}
						</span>
					)}
				</For>
			</span>
		</Show>
	);
}

function BadgeMaker(props: { badge: queries.BadgeData }) {
	return (
		<Show
			when={props.badge.author}
			fallback={<span>{BadgeOrigin.legacyMakerName(props.badge)}</span>}
		>
			{(author) => <a href={userPage(author())}>{author().username}</a>}
		</Show>
	);
}
