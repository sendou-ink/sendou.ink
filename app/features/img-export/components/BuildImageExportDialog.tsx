import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouSwitch } from "~/components/elements/Switch";
import { analyzerPage } from "~/features/build-analyzer/analyzer-urls";
import { BUILD } from "~/features/builds/builds-constants";
import { weaponSlug } from "~/utils/english-weapon-names";
import { mySlugify } from "~/utils/urls";
import {
	BuildGraphic,
	type BuildGraphicBuild,
	type BuildGraphicOwner,
} from "./BuildGraphic";
import { ImageExportDialog } from "./ImageExportDialog";

/**
 * Exports a build as a {@link BuildGraphic}, with settings for which parts of it are shown.
 * A build without a title of its own (e.g. the analyzer's) gets one typed in the dialog.
 */
export function BuildImageExportDialog({
	trigger,
	build,
	owner,
}: {
	trigger: React.ComponentProps<typeof ImageExportDialog>["trigger"];
	build: BuildGraphicBuild;
	owner?: BuildGraphicOwner;
}) {
	const { t } = useTranslation(["common"]);
	const [showTitle, setShowTitle] = React.useState(true);
	const [showAbilityPoints, setShowAbilityPoints] = React.useState(true);
	const [showAbilityChunks, setShowAbilityChunks] = React.useState(false);
	const [typedTitle, setTypedTitle] = React.useState("");

	const isTitleEditable = !build.title;
	const title = isTitleEditable ? typedTitle.trim() : build.title;
	const mainWeaponId = build.weapons[0].weaponSplId;

	return (
		<ImageExportDialog
			trigger={trigger}
			heading={t("common:imageExport.export")}
			filename={`build-${title ? mySlugify(title) : weaponSlug({ type: "MAIN", id: mainWeaponId })}`}
			qrCodePath={analyzerPage({
				weaponId: mainWeaponId,
				abilities: build.abilities.flat(),
			})}
			settings={
				<>
					{isTitleEditable ? (
						<input
							type="text"
							value={typedTitle}
							onChange={(e) => setTypedTitle(e.target.value)}
							maxLength={BUILD.TITLE_MAX_LENGTH}
							placeholder={t("common:imageExport.buildTitle")}
							aria-label={t("common:imageExport.buildTitle")}
						/>
					) : (
						<SendouSwitch isSelected={showTitle} onChange={setShowTitle}>
							{t("common:imageExport.buildTitle")}
						</SendouSwitch>
					)}
					<SendouSwitch
						isSelected={showAbilityPoints}
						onChange={setShowAbilityPoints}
					>
						{t("common:imageExport.abilityPoints")}
					</SendouSwitch>
					<SendouSwitch
						isSelected={showAbilityChunks}
						onChange={setShowAbilityChunks}
					>
						{t("common:imageExport.abilityChunks")}
					</SendouSwitch>
				</>
			}
		>
			<BuildGraphic
				build={{ ...build, title: title || undefined }}
				owner={owner}
				showTitle={showTitle}
				showAbilityPoints={showAbilityPoints}
				showAbilityChunks={showAbilityChunks}
			/>
		</ImageExportDialog>
	);
}
