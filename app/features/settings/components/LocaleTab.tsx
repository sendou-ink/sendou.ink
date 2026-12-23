import { createMemo, Show } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import * as rootQueries from "~/features/layout/api/root-queries";
import { SelectFormField } from "~/form/fields/SelectFormField";
import { SendouForm } from "~/form/SendouForm";
import {
	type GameLanguageCode,
	gameLanguages,
	type LanguageCode,
	languages,
} from "~/modules/i18n/config";
import { languageSearchParams } from "~/modules/i18n/i18n-search-params";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import { TRANSLATE_PAGE, translatePage } from "~/utils/urls";
import * as mutations from "../api/settings-mutations";
import * as queries from "../api/settings-queries";
import { clockFormatSchema } from "../settings-schemas";
import styles from "./LocaleTab.module.css";

export function LocaleTab() {
	const user = useUser();

	return (
		<div class="stack md">
			<LanguageSelector />
			<GameLanguageSelector />
			<Show when={user()}>
				{(loggedInUser) => (
					<SendouForm
						schema={clockFormatSchema}
						mutation={mutations.updateClockFormat}
						defaultValues={{
							newValue: loggedInUser().preferences.clockFormat ?? "auto",
						}}
						mode="autoSubmit"
						fullWidth
					>
						{({ FormField }) => <FormField name="newValue" />}
					</SendouForm>
				)}
			</Show>
		</div>
	);
}

function LanguageSelector() {
	const { t, i18n } = useTranslation(["common", "settings"]);
	const [, setLng] = useSearchParam(languageSearchParams, "lng");

	const languageItems = languages.map((lang) => ({
		value: lang.code,
		label: lang.name,
	}));

	const handleLanguageChange = (newLang: LanguageCode | null) => {
		if (!newLang) return;
		setLng(newLang, { replace: false });
	};

	return (
		<div class="stack xs">
			<SelectFormField
				label={t("common:header.language")}
				items={languageItems}
				value={i18n.language as LanguageCode}
				onChange={handleLanguageChange}
			/>
			<TranslationProgress language={i18n.language} />
		</div>
	);
}

function TranslationProgress(props: { language: string }) {
	const { t } = useTranslation(["settings"]);
	const translationProgress = createMemo(() => queries.translationProgress());

	const progress = () =>
		translationProgress().find(
			(languageProgress) => languageProgress.language === props.language,
		);

	return (
		<Show
			when={progress()}
			fallback={
				<a href={TRANSLATE_PAGE} class="text-xs font-semi-bold">
					{t("settings:locale.helpTranslate")}
				</a>
			}
		>
			{(languageProgress) => (
				<div class={styles.translationProgress}>
					<progress
						value={languageProgress().translated}
						max={languageProgress().total}
					/>
					<span class="text-lighter">
						{t("settings:locale.translatedPercentage", {
							percentage:
								languageProgress().total === 0
									? 100
									: Math.floor(
											(languageProgress().translated /
												languageProgress().total) *
												100,
										),
						})}
					</span>
					<a href={translatePage(props.language)} class="font-semi-bold">
						{t("settings:locale.helpTranslate")}
					</a>
				</div>
			)}
		</Show>
	);
}

function GameLanguageSelector() {
	const { t } = useTranslation(["settings"]);
	const pickedLanguages = useLocationSearchParams(languageSearchParams);
	const sitePreferences = createMemo(() =>
		rootQueries.sitePreferences(pickedLanguages()),
	);
	const [, setGameLng] = useSearchParam(languageSearchParams, "gameLng");

	const languageItems = gameLanguages.map((lang) => ({
		value: lang.code,
		label: lang.name,
	}));

	const handleLanguageChange = (newLang: GameLanguageCode | null) => {
		if (!newLang) return;
		setGameLng(newLang, { replace: false });
	};

	return (
		<SelectFormField
			label={t("settings:locale.gameLanguage")}
			bottomText={t("settings:locale.gameLanguage.bottomText")}
			items={languageItems}
			value={sitePreferences().gameLanguage}
			onChange={handleLanguageChange}
		/>
	);
}
