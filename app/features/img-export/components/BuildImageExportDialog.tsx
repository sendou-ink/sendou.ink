import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import { SendouSwitch } from "~/components/elements/Switch";
import { analyzerPage } from "~/features/build-analyzer/analyzer-urls";
import { BUILD } from "~/features/builds/builds-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { weaponSlug } from "~/utils/english-weapon-names";
import { mySlugify } from "~/utils/slugify";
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
export function BuildImageExportDialog(props: {
	trigger: JSX.Element;
	build: BuildGraphicBuild;
	owner?: BuildGraphicOwner;
}) {
	const { t } = useTranslation(["common"]);
	const [showTitle, setShowTitle] = createSignal(true);
	const [showAbilityPoints, setShowAbilityPoints] = createSignal(true);
	const [showAbilityChunks, setShowAbilityChunks] = createSignal(false);
	const [typedTitle, setTypedTitle] = createSignal("");

	const isTitleEditable = () => !props.build.title;
	const title = () =>
		isTitleEditable() ? typedTitle().trim() : props.build.title;
	const mainWeaponId = () => props.build.weapons[0].weaponSplId;
	const filenameSlug = () => {
		const currentTitle = title();
		return currentTitle
			? mySlugify(currentTitle)
			: weaponSlug({ type: "MAIN", id: mainWeaponId() });
	};

	return (
		<ImageExportDialog
			trigger={props.trigger}
			heading={t("common:imageExport.export")}
			filename={`build-${filenameSlug()}`}
			qrCodePath={analyzerPage({
				weaponId: mainWeaponId(),
				abilities: props.build.abilities.flat(),
			})}
			settings={
				<>
					{isTitleEditable() ? (
						<input
							type="text"
							value={typedTitle()}
							onInput={(e) => setTypedTitle(e.currentTarget.value)}
							maxlength={BUILD.TITLE_MAX_LENGTH}
							placeholder={t("common:imageExport.buildTitle")}
							aria-label={t("common:imageExport.buildTitle")}
						/>
					) : (
						<SendouSwitch isSelected={showTitle()} onChange={setShowTitle}>
							{t("common:imageExport.buildTitle")}
						</SendouSwitch>
					)}
					<SendouSwitch
						isSelected={showAbilityPoints()}
						onChange={setShowAbilityPoints}
					>
						{t("common:imageExport.abilityPoints")}
					</SendouSwitch>
					<SendouSwitch
						isSelected={showAbilityChunks()}
						onChange={setShowAbilityChunks}
					>
						{t("common:imageExport.abilityChunks")}
					</SendouSwitch>
				</>
			}
		>
			<BuildGraphic
				build={{ ...props.build, title: title() || undefined }}
				owner={props.owner}
				showTitle={showTitle()}
				showAbilityPoints={showAbilityPoints()}
				showAbilityChunks={showAbilityChunks()}
			/>
		</ImageExportDialog>
	);
}
