// twin-of: useCountryOptions.ts@961fb7e7e7d6
import { createMemo } from "solid-js";
import { COUNTRY_CODES } from "~/features/user-page/user-page-constants";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { countryCodeToTranslatedName } from "~/utils/i18n";

/** Every country as a select option (an accessor of them), labelled in the user's language once hydrated and sorted by it. */
export function useCountryOptions() {
	const { i18n } = useTranslation();
	const isHydrated = useHydrated();

	return createMemo(() => {
		const language = i18n.language;
		const collator = new Intl.Collator(language, { sensitivity: "base" });

		return COUNTRY_CODES.map((countryCode) => ({
			value: countryCode,
			label: isHydrated()
				? countryCodeToTranslatedName({ countryCode, language })
				: countryCode,
		})).sort((a, b) => collator.compare(a.label, b.label));
	});
}
