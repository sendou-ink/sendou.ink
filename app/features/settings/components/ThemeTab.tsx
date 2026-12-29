import { CustomThemeSelector } from "~/components/CustomThemeSelector";
import { FormMessage } from "~/components/FormMessage";
import { useOwnCustomTheme } from "~/features/auth/core/user";
import { Theme, useTheme } from "~/features/theme/core/provider";
import type { ThemeInput } from "~/features/theme/core/ThemePalette";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import { SelectFormField } from "~/form/fields/SelectFormField";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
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
	const ownCustomTheme = useOwnCustomTheme();
	const isSupporter = useHasRole("SUPPORTER");
	const updateCustomTheme = useMutation(mutations.updateCustomTheme);
	const refreshOwnCard = useRefreshOwnUserCard();

	const handleSave = (themeInput: ThemeInput) => {
		void updateCustomTheme(themeInput).then(refreshOwnCard);
	};

	const handleReset = () => {
		void updateCustomTheme(null).then(refreshOwnCard);
	};

	return (
		<CustomThemeSelector
			isPersonalTheme
			initialTheme={ownCustomTheme()}
			isSupporter={isSupporter()}
			onSave={handleSave}
			onReset={handleReset}
			isPending={updateCustomTheme.pending()}
		/>
	);
}
