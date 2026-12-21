import { CustomThemeSelector } from "~/components/CustomThemeSelector";
import { FormMessage } from "~/components/FormMessage";
import { Theme, useTheme } from "~/features/theme/core/provider";
import type { ThemeInput } from "~/features/theme/core/ThemePalette";
import { SelectFormField } from "~/form/fields/SelectFormField";
import { useRouteLoaderData } from "~/glue/matches";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { RootLoaderData } from "~/root-loader.server";
import * as mutations from "../api/settings-mutations";

export function ThemeTab() {
	const { t } = useTranslation(["common"]);

	return (
		<div class="stack md">
			<ThemeSelector />
			<CustomColorSelector />
			<FormMessage type="info">{t("common:settings.themeInfo")}</FormMessage>
		</div>
	);
}

function ThemeSelector() {
	const { t } = useTranslation(["common"]);
	const { userTheme, setUserTheme } = useTheme();

	const themeItems = () =>
		(["auto", Theme.DARK, Theme.LIGHT] as const).map((theme) => ({
			value: theme,
			label: t(`common:theme.${theme}`),
		}));

	const handleThemeChange = (newTheme: string | null) => {
		if (!newTheme) return;
		setUserTheme(newTheme as Theme);
	};

	return (
		<SelectFormField
			label={t("common:header.theme")}
			items={themeItems()}
			value={userTheme() ?? "auto"}
			onChange={handleThemeChange}
		/>
	);
}

function CustomColorSelector() {
	const rootData = useRouteLoaderData<RootLoaderData>("root") as
		| RootLoaderData
		| undefined;
	const isSupporter = useHasRole("SUPPORTER");
	const updateCustomTheme = useMutation(mutations.updateCustomTheme);

	const handleSave = (themeInput: ThemeInput) => {
		void updateCustomTheme(themeInput);
	};

	const handleReset = () => {
		void updateCustomTheme(null);
	};

	return (
		<CustomThemeSelector
			isPersonalTheme
			initialTheme={rootData?.customTheme}
			isSupporter={isSupporter()}
			onSave={handleSave}
			onReset={handleReset}
			fetcherState={updateCustomTheme.pending() ? "submitting" : "idle"}
		/>
	);
}
