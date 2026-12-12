// twin-of: trophies.$id.tsx@2a0db6f5644a

import { For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { WeaponImage } from "~/components/Image";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { useLoaderData } from "~/glue/matches";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import { userPage } from "~/utils/urls";
import { TrophyShowcase } from "../components/TrophyShowcase";
import { TrophyTournamentHistory } from "../components/TrophyTournamentHistory";
import * as XpTrophy from "../core/XpTrophy";
import type { loader } from "../loaders/trophies.$id.server";
import styles from "./trophies.$id.module.css";

export const meta: MetaFunction = (args) => {
	const data = args.loaderData as SerializeFrom<typeof loader> | null;

	if (!data) return [];

	const ownerCount = data.trophy.owners.reduce(
		(sum, owner) => sum + owner.count,
		0,
	);

	return metaTags({
		title: data.trophy.name,
		ogTitle: `${data.trophy.name} (Splatoon trophy)`,
		description: `See who owns the ${data.trophy.name} trophy on sendou.ink. Awarded ${ownerCount} time${ownerCount === 1 ? "" : "s"} so far.`,
		image: ogPageImage("trophies"),
		location: args.location,
	});
};

export default function TrophyDetailsPage() {
	const { t } = useTranslation(["trophies", "common"]);
	const data = useLoaderData<typeof loader>();
	const translate = t as unknown as (
		key: string,
		options?: Record<string, unknown>,
	) => string;

	const xpVariant = () => XpTrophy.parseCode(data.trophy.code);

	return (
		<TrophyShowcase
			model={data.trophy.model}
			code={data.trophy.code}
			class={styles.trophyDetailsContainer}
			detailsClassName={styles.trophyDetails}
		>
			<div class="stack xxs">
				<p class={styles.trophyName}>{data.trophy.name}</p>
				<Show when={data.trophy.organization}>
					{(organization) => (
						<p class={styles.trophyMeta}>
							<Trans
								t={translate}
								i18nKey="trophies:details.organization"
								values={{ name: organization().name }}
								components={{
									1: (text) => (
										<a
											href={tournamentOrganizationPage({
												organizationSlug: organization().slug,
											})}
										>
											{text}
										</a>
									),
								}}
							/>
						</p>
					)}
				</Show>
				<Show when={data.trophy.creator}>
					{(creator) => (
						<p class={styles.trophyMeta}>
							<Trans
								t={translate}
								i18nKey="trophies:details.createdBy"
								values={{ name: creator().username }}
								components={{
									1: (text) => <a href={userPage(creator())}>{text}</a>,
								}}
							/>
						</p>
					)}
				</Show>
				<Show when={data.trophy.manager}>
					{(manager) => (
						<p class={styles.trophyMeta}>
							<Trans
								t={translate}
								i18nKey="trophies:details.managedBy"
								values={{ name: manager().username }}
								components={{
									1: (text) => <a href={userPage(manager())}>{text}</a>,
								}}
							/>
						</p>
					)}
				</Show>
				<Show when={xpVariant()}>
					{(variant) => (
						<p class={styles.trophyMeta}>
							{t("trophies:special.xp.categoryDescription", {
								value: variant().milestone,
								category: t(
									`common:weapon.category.${XpTrophy.categoryKey(variant().category)}`,
								),
							})}
						</p>
					)}
				</Show>
			</div>
			{data.xpWeapons ? (
				data.xpWeapons.length > 0 ? (
					<div class="stack xs">
						<Divider class={styles.divider} smallText>
							{t("trophies:details.weapons")}
						</Divider>
						<ul class={styles.weapons} data-testid="trophy-weapons">
							<For each={data.xpWeapons} keyed={(weapon) => weapon.weaponSplId}>
								{(weapon) => (
									<li>
										<WeaponImage
											weaponSplId={weapon().weaponSplId}
											variant="badge"
											width={32}
											height={32}
										/>
										<span class={styles.weaponCount}>
											×{weapon().ownerCount}
										</span>
									</li>
								)}
							</For>
						</ul>
					</div>
				) : null
			) : (
				<div class="stack xs">
					<Divider class={styles.divider} smallText>
						{t("trophies:details.tournamentHistory")}
					</Divider>
					{data.tournaments.length > 0 ? (
						<TrophyTournamentHistory tournaments={data.tournaments} />
					) : (
						<p class="text-center text-lighter text-xxs">
							{t("trophies:details.noTournamentHistory")}
						</p>
					)}
				</div>
			)}
			<div class="stack xs">
				<Divider class={styles.divider} smallText>
					{t("trophies:details.owners")}
				</Divider>
				{data.trophy.owners.length > 0 ? (
					<ul class={styles.owners} data-testid="trophy-owners">
						<For each={data.trophy.owners} keyed={(owner) => owner.id}>
							{(owner) => (
								<li>
									<a href={userPage(owner())}>{owner().username}</a>
									<span
										class={[styles.ownerCount, { hidden: owner().count <= 1 }]}
									>
										×{owner().count}
									</span>
								</li>
							)}
						</For>
					</ul>
				) : (
					<p class="text-center text-lighter text-xxs">
						{t("trophies:details.noOwners")}
					</p>
				)}
			</div>
		</TrophyShowcase>
	);
}
