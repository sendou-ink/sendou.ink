import { Check, X } from "lucide-react";
import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { FormMessage } from "~/components/FormMessage";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import { Label } from "~/components/Label";
import {
	NO_SCREEN_RULES_ID,
	SPLATTERCOLOR_SCREEN_WEAPON_IDS,
} from "~/features/match-profile/match-profile-constants";
import { SPLATTERCOLOR_SCREEN_ID } from "~/modules/in-game-lists/weapon-ids";
import { SENDOU_INK_DISCORD_URL, SENDOUQ_RULES_PAGE } from "~/utils/urls";
import { enableNoScreenSchema } from "../match-profile-schemas";
import styles from "./NoScreenSetting.module.css";

const NOT_REASONS = ["teammate", "dislike", "weapon"] as const;

/**
 * The "Avoid Splattercolor Screen" setting. Enabling it opens an acknowledgement to read and
 * confirm, which saves at once and can't be undone by the user.
 */
export function NoScreenSetting({ isEnabled }: { isEnabled: boolean }) {
	const { t } = useTranslation(["forms", "settings", "common"]);

	return (
		<div className="stack sm">
			<div>
				<Label spaced={false}>{t("forms:labels.noScreen")}</Label>
				<FormMessage type="info" spaced={false}>
					{t("forms:bottomTexts.noScreen")}
				</FormMessage>
			</div>
			{isEnabled ? (
				<div className={styles.enabled} data-testid="no-screen-enabled">
					<Check aria-hidden />
					{t("settings:matchProfile.noScreen.enabled")}
				</div>
			) : (
				<AcknowledgementPopover
					trigger={
						<SendouButton
							size="small"
							variant="outlined"
							className="self-start"
							testId="no-screen-enable"
						>
							{t("common:actions.enable")}
						</SendouButton>
					}
				/>
			)}
			{isEnabled ? (
				<FormMessage type="info" spaced={false}>
					<Trans
						t={t}
						i18nKey="settings:matchProfile.noScreen.locked"
						components={{
							helpdeskLink: (
								// biome-ignore lint/a11y/useAnchorContent: the translation is the content
								<a
									href={SENDOU_INK_DISCORD_URL}
									target="_blank"
									rel="noreferrer"
								/>
							),
						}}
					/>
				</FormMessage>
			) : null}
		</div>
	);
}

function AcknowledgementPopover({
	trigger,
}: {
	trigger: React.ComponentProps<typeof SendouPopover>["trigger"];
}) {
	return (
		<SendouPopover
			trigger={trigger}
			placement="bottom start"
			popoverClassName={styles.popover}
		>
			<NoScreenAcknowledgement />
		</SendouPopover>
	);
}

function NoScreenAcknowledgement() {
	const { t } = useTranslation(["settings", "common"]);
	const [isAcknowledged, setIsAcknowledged] = React.useState(false);

	return (
		<div className="stack sm-plus">
			<div className={styles.effect}>
				{t("settings:matchProfile.noScreen.effect")}
			</div>
			<div className={styles.banned}>
				<div className={styles.bannedTitle}>
					<SpecialWeaponImage
						specialWeaponId={SPLATTERCOLOR_SCREEN_ID}
						size={20}
					/>
					{t("settings:matchProfile.noScreen.bannedWeapons")}
				</div>
				<div className={styles.bannedWeapons}>
					{SPLATTERCOLOR_SCREEN_WEAPON_IDS.map((weaponId) => (
						<WeaponImage
							key={weaponId}
							weaponSplId={weaponId}
							variant="badge"
							size={32}
						/>
					))}
				</div>
			</div>
			<div className={styles.oneWay}>
				{t("settings:matchProfile.noScreen.oneWay")}
			</div>
			<div>{t("settings:matchProfile.noScreen.accessibility")}</div>
			<div className="stack xs">
				<div>{t("settings:matchProfile.noScreen.notReasons.title")}</div>
				<ul className={styles.notReasons}>
					{NOT_REASONS.map((reason) => (
						<li key={reason} className={styles.notReason}>
							<X className={styles.cross} aria-hidden />
							<div>
								{t(`settings:matchProfile.noScreen.notReasons.${reason}`)}
								{reason === "teammate" ? (
									<div className={styles.notReasonHint}>
										{t(
											"settings:matchProfile.noScreen.notReasons.teammateHint",
										)}
									</div>
								) : null}
							</div>
						</li>
					))}
				</ul>
			</div>
			<div>
				<Trans
					t={t}
					i18nKey="settings:matchProfile.noScreen.rules"
					components={{
						rulesLink: (
							<Link
								to={`${SENDOUQ_RULES_PAGE}#${NO_SCREEN_RULES_ID}`}
								target="_blank"
								rel="noreferrer"
							/>
						),
					}}
				/>
			</div>
			<label className={styles.acknowledge}>
				<input
					type="checkbox"
					checked={isAcknowledged}
					onChange={(event) => setIsAcknowledged(event.currentTarget.checked)}
				/>
				{t("settings:matchProfile.noScreen.acknowledge")}
			</label>
			<ActionButton
				schema={enableNoScreenSchema}
				action="ENABLE_NO_SCREEN"
				size="small"
				isDisabled={!isAcknowledged}
			>
				{t("common:actions.confirm")}
			</ActionButton>
		</div>
	);
}
