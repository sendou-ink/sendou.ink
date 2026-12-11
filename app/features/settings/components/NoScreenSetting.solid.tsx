// twin-of: NoScreenSetting.tsx@863339aebee3
import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { FormMessage } from "~/components/FormMessage";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import { Check, X } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import {
	NO_SCREEN_RULES_ID,
	SPLATTERCOLOR_SCREEN_WEAPON_IDS,
} from "~/features/match-profile/match-profile-constants";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { SPLATTERCOLOR_SCREEN_ID } from "~/modules/in-game-lists/weapon-ids";
import { SENDOU_INK_DISCORD_URL, SENDOUQ_RULES_PAGE } from "~/utils/urls";
import { enableNoScreenSchema } from "../match-profile-schemas";
import styles from "./NoScreenSetting.module.css";

const NOT_REASONS = ["teammate", "dislike", "weapon"] as const;

/**
 * The "Avoid Splattercolor Screen" setting. Enabling it opens an acknowledgement to read and
 * confirm, which saves at once and can't be undone by the user.
 */
export function NoScreenSetting(props: { isEnabled: boolean }) {
	const { t } = useTranslation(["forms", "settings", "common"]);

	return (
		<div class="stack sm">
			<div>
				<Label spaced={false}>{t("forms:labels.noScreen")}</Label>
				<FormMessage type="info" spaced={false}>
					{t("forms:bottomTexts.noScreen")}
				</FormMessage>
			</div>
			{props.isEnabled ? (
				<div class={styles.enabled} data-testid="no-screen-enabled">
					<Check aria-hidden="true" />
					{t("settings:matchProfile.noScreen.enabled")}
				</div>
			) : (
				<AcknowledgementPopover
					trigger={
						<SendouButton
							size="small"
							variant="outlined"
							class="self-start"
							testId="no-screen-enable"
						>
							{t("common:actions.enable")}
						</SendouButton>
					}
				/>
			)}
			{props.isEnabled ? (
				<FormMessage type="info" spaced={false}>
					<Trans
						t={t as (key: string) => string}
						i18nKey="settings:matchProfile.noScreen.locked"
						components={{
							helpdeskLink: (text) => (
								<a
									href={SENDOU_INK_DISCORD_URL}
									target="_blank"
									rel="noreferrer"
								>
									{text}
								</a>
							),
						}}
					/>
				</FormMessage>
			) : null}
		</div>
	);
}

function AcknowledgementPopover(props: { trigger: JSX.Element }) {
	return (
		<SendouPopover
			trigger={props.trigger}
			placement="bottom start"
			popoverClassName={styles.popover}
		>
			<NoScreenAcknowledgement />
		</SendouPopover>
	);
}

function NoScreenAcknowledgement() {
	const { t } = useTranslation(["settings", "common"]);
	const [isAcknowledged, setIsAcknowledged] = createSignal(false);

	return (
		<div class="stack sm-plus">
			<div class={styles.effect}>
				{t("settings:matchProfile.noScreen.effect")}
			</div>
			<div class={styles.banned}>
				<div class={styles.bannedTitle}>
					<SpecialWeaponImage
						specialWeaponId={SPLATTERCOLOR_SCREEN_ID}
						size={20}
					/>
					{t("settings:matchProfile.noScreen.bannedWeapons")}
				</div>
				<div class={styles.bannedWeapons}>
					{SPLATTERCOLOR_SCREEN_WEAPON_IDS.map((weaponId) => (
						<WeaponImage weaponSplId={weaponId} variant="badge" size={32} />
					))}
				</div>
			</div>
			<div class={styles.oneWay}>
				{t("settings:matchProfile.noScreen.oneWay")}
			</div>
			<div>{t("settings:matchProfile.noScreen.accessibility")}</div>
			<div class="stack xs">
				<div>{t("settings:matchProfile.noScreen.notReasons.title")}</div>
				<ul class={styles.notReasons}>
					{NOT_REASONS.map((reason) => (
						<li class={styles.notReason}>
							<X class={styles.cross} aria-hidden="true" />
							<div>
								{t(`settings:matchProfile.noScreen.notReasons.${reason}`)}
								{reason === "teammate" ? (
									<div class={styles.notReasonHint}>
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
					t={t as (key: string) => string}
					i18nKey="settings:matchProfile.noScreen.rules"
					components={{
						rulesLink: (text) => (
							<a
								href={`${SENDOUQ_RULES_PAGE}#${NO_SCREEN_RULES_ID}`}
								target="_blank"
								rel="noreferrer"
							>
								{text}
							</a>
						),
					}}
				/>
			</div>
			<label class={styles.acknowledge}>
				<input
					type="checkbox"
					checked={isAcknowledged()}
					onChange={(event) => setIsAcknowledged(event.currentTarget.checked)}
				/>
				{t("settings:matchProfile.noScreen.acknowledge")}
			</label>
			<ActionButton
				schema={enableNoScreenSchema}
				action="ENABLE_NO_SCREEN"
				size="small"
				isDisabled={!isAcknowledged()}
			>
				{t("common:actions.confirm")}
			</ActionButton>
		</div>
	);
}
