// twin-of: support.tsx@ef0b76948f9f

import { Badge } from "~/components/Badge";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Check } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import {
	PATREON_HOW_TO_CONNECT_DISCORD_URL,
	SENDOU_INK_PATREON_URL,
} from "~/utils/urls";
import styles from "./support.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Support",
		description: "Support Sendou's work on Patreon and get perks on sendou.ink",
		location: args.location,
	});
};

// 1 = support
// 2 = supporter
// 3 = supporter+
const PERKS = [
	{
		tier: 1,
		name: "supportMyWork",
		extraInfo: false,
	},
	{
		tier: 1,
		name: "adFree",
		extraInfo: false,
	},
	{
		tier: 1,
		name: "nameInFooter",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "privateDiscord",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "prioritySupport",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "tournamentsBeta",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "createLobbies",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "earlyAccess",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "previewQ",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "seasonSummaryImage",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "userShortLink",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "autoValidatePictures",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "customizedColorsUser",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "supporterWidgets",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "moreWidgets",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "customAvatar",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "favoriteBadges",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "customizedColorsTeam",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "badge",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "discordColorRole",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "chatColor",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "customChatImages",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "seePlusPercentage",
		extraInfo: true,
	},
	{
		tier: 2,
		name: "joinFive",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "joinMoreAssociations",
		extraInfo: false,
	},
	{
		tier: 2,
		name: "useBotToLogIn",
		extraInfo: true,
	},
] as const;

export default function SupportPage() {
	const { t } = useTranslation();

	return (
		<Main class="stack lg">
			<div class="stack md">
				<p>{t("support.intro.first")}</p>
				<p>{t("support.intro.second")}</p>
				<SupportTable />
			</div>
			<LinkButton
				size="big"
				to={SENDOU_INK_PATREON_URL}
				isExternal
				class="mx-auto"
			>
				{t("support.action")}
			</LinkButton>
			<p class="text-sm text-lighter">
				<Trans
					t={t as (key: string) => string}
					i18nKey="support.footer"
					components={[
						(text) => text,
						(text) => text,
						(text) => (
							<a
								href={PATREON_HOW_TO_CONNECT_DISCORD_URL}
								target="_blank"
								rel="noreferrer"
							>
								{text}
							</a>
						),
					]}
				/>
			</p>
		</Main>
	);
}

function SupportTable() {
	const { t } = useTranslation();
	return (
		<div class={styles.table}>
			<div />
			<div>Support</div>
			<div>Supporter</div>
			<div>Supporter+</div>
			{PERKS.map((perk) => {
				return (
					<>
						<div class="justify-self-start">
							{t(`support.perk.${perk.name}`)}
							{perk.extraInfo ? (
								<>
									{" "}
									<SendouPopover
										trigger={
											<SendouButton class={styles.popoverTrigger}>
												?
											</SendouButton>
										}
									>
										{t(`support.perk.${perk.name}.extra`)}
									</SendouPopover>
								</>
							) : null}
						</div>
						<div>
							{perk.tier === 1 ? <Check class={styles.checkmark} /> : null}
						</div>
						{perk.name === "badge" ? (
							<div>
								<Badge
									isAnimated
									badge={{ code: "patreon", displayName: "" }}
									size={32}
								/>
							</div>
						) : (
							<div>
								{perk.tier <= 2 ? <Check class={styles.checkmark} /> : null}
							</div>
						)}
						{perk.name === "badge" ? (
							<div>
								<Badge
									isAnimated
									badge={{
										code: "patreon_plus",
										displayName: "",
									}}
									size={32}
								/>
							</div>
						) : (
							<div>
								{perk.tier <= 3 ? <Check class={styles.checkmark} /> : null}
							</div>
						)}
					</>
				);
			})}
		</div>
	);
}
