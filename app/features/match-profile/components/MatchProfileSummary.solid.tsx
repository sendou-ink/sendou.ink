// twin-of: MatchProfileSummary.tsx@b687cbfcae19
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { WeaponImage } from "~/components/Image";
import { Mic, Pencil } from "~/components/icons/lucide";
import type { UserVoiceChat } from "~/db/tables";
import { MATCH_PROFILE_WEAPON_POOL_ID } from "~/features/settings/settings-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { MATCH_PROFILE_PAGE } from "~/utils/urls";
import styles from "./MatchProfileSummary.module.css";

/** Read-only line of the user's match profile values with a link to edit them. Omitted values are not shown. */
export function MatchProfileSummary(props: {
	vc?: UserVoiceChat;
	languages?: string[];
	weaponPool: Array<{
		weaponSplId: MainWeaponId;
		isFavorite: boolean | number;
		isTenStar: boolean | number;
	}>;
}) {
	const { t } = useTranslation(["common"]);

	const items = () => {
		const result: Array<{ key: string; element: () => JSX.Element }> = [];
		const vc = props.vc;
		if (vc) {
			result.push({ key: "vc", element: () => <VcStatus vc={vc} /> });
		}
		const languages = props.languages;
		if (languages && languages.length > 0) {
			result.push({
				key: "languages",
				element: () => <div>{languages.join(" / ").toUpperCase()}</div>,
			});
		}
		if (props.weaponPool.length > 0) {
			result.push({
				key: "weapons",
				element: () => (
					<div class="stack horizontal xxs">
						<For each={props.weaponPool} keyed={(weapon) => weapon.weaponSplId}>
							{(weapon) => <WeaponImage weapon={weapon()} size={26} />}
						</For>
					</div>
				),
			});
		}
		return result;
	};

	return (
		<div class="stack xs" data-testid="match-profile-summary">
			{items().length > 0 ? (
				<div class={styles.values}>
					<For each={items()} keyed={(item) => item.key}>
						{(item, i) => (
							<>
								{i() > 0 ? "·" : null}
								{item().element()}
							</>
						)}
					</For>
				</div>
			) : null}
			<div class="stack horizontal sm items-center text-xs text-lighter">
				{t("common:matchProfile.from")}
				<LinkButton
					to={`${MATCH_PROFILE_PAGE}#${MATCH_PROFILE_WEAPON_POOL_ID}`}
					size="miniscule"
					icon={<Pencil />}
				>
					{t("common:actions.edit")}
				</LinkButton>
			</div>
		</div>
	);
}

export function VcStatus(props: { vc: UserVoiceChat }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.vc}>
			<Mic
				class={
					props.vc === "YES"
						? "text-success"
						: props.vc === "LISTEN_ONLY"
							? "text-warning"
							: "text-error"
				}
			/>
			{t(`common:vc.${props.vc}`)}
		</div>
	);
}
