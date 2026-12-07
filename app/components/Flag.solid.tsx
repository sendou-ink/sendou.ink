import clsx from "clsx";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { countryCodeToTranslatedName } from "~/utils/i18n";

export function Flag(props: { countryCode: string; tiny?: boolean }) {
	const { i18n } = useTranslation();

	return (
		<span
			class={clsx(`twf twf-${props.countryCode.toLowerCase()}`, {
				"twf-s": props.tiny ?? false,
			})}
			data-testid={`flag-${props.countryCode}`}
			title={countryCodeToTranslatedName({
				countryCode: props.countryCode,
				language: i18n.language,
			})}
		/>
	);
}
