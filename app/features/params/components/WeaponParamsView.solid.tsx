// twin-of: WeaponParamsView.tsx@be34b3dad27b
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Main } from "~/components/Main";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { useSearchParam } from "~/modules/search-params/hooks";
import { weaponParamsSearchParams } from "../params-search-params";
import type {
	DamageMultiplierWithHistory,
	KitPatchHistory,
	ParsedWeaponParams,
	SpecialPointWithHistory,
	WeaponKitInfo,
	WeaponParamKind,
	WeaponPatch,
} from "../weapon-params-types";
import { WeaponKits } from "./WeaponKits";
import { WeaponParamsTable } from "./WeaponParamsTable";
import styles from "./WeaponParamsView.module.css";
import {
	WeaponPatchHistory,
	WeaponPatchHistoryByKit,
} from "./WeaponPatchHistory";

export function WeaponParamsView(props: {
	kind: WeaponParamKind;
	weaponId: number;
	categoryWeaponIds: number[];
	weaponParams: Record<string, ParsedWeaponParams>;
	specialPoints?: Record<string, SpecialPointWithHistory[]>;
	damageMultipliers?: Record<string, DamageMultiplierWithHistory[]>;
	versions: string[];
	patchHistory: WeaponPatch[];
	kitPatchHistories?: KitPatchHistory[];
	kits?: WeaponKitInfo[];
}) {
	const { t } = useTranslation(["params"]);

	const [tab, setTab] = useSearchParam(weaponParamsSearchParams, "tab");

	const viewedKitPatchCount = () =>
		props.kitPatchHistories?.find((kit) => kit.weaponId === props.weaponId)
			?.patches.length ?? props.patchHistory.length;

	return (
		<Main class={styles.container} bigger>
			{props.kits ? <WeaponKits kits={props.kits} /> : null}
			<SendouTabs
				selectedKey={tab()}
				onSelectionChange={(key) =>
					setTab(key === "patches" ? "patches" : "params")
				}
				class={styles.tabs}
			>
				<SendouTabList>
					<SendouTab id="params">{t("params:tab.params")}</SendouTab>
					<SendouTab id="patches" number={viewedKitPatchCount()}>
						{t("params:tab.patches")}
					</SendouTab>
				</SendouTabList>
				<SendouTabPanel id="params">
					<WeaponParamsTable
						kind={props.kind}
						currentWeaponId={props.weaponId}
						categoryWeaponIds={props.categoryWeaponIds}
						weaponParams={props.weaponParams}
						specialPoints={props.specialPoints}
						damageMultipliers={props.damageMultipliers}
						versions={props.versions}
					/>
				</SendouTabPanel>
				<SendouTabPanel id="patches">
					{props.kitPatchHistories && props.kitPatchHistories.length > 0 ? (
						<WeaponPatchHistoryByKit
							kits={props.kitPatchHistories}
							defaultWeaponId={props.weaponId as MainWeaponId}
						/>
					) : (
						<WeaponPatchHistory patches={props.patchHistory} />
					)}
				</SendouTabPanel>
			</SendouTabs>
			<a
				href="https://leanny.github.io/"
				target="_blank"
				rel="noopener noreferrer"
				class={styles.dataCredit}
			>
				{t("params:dataCredit.lean")}
			</a>
		</Main>
	);
}
