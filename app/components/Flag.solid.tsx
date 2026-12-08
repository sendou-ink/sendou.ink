// twin-of: Flag.tsx@897691eebb25
import { useTranslation } from "~/modules/i18n/useTranslation";
import { countryCodeToTranslatedName } from "~/utils/i18n";

export function Flag(props: { countryCode: string; tiny?: boolean }) {
	const { i18n } = useTranslation();

	return (
		<span
			class={[
				`twf twf-${props.countryCode.toLowerCase()}`,
				{ "twf-s": props.tiny },
			]}
			data-testid={`flag-${props.countryCode}`}
			title={countryCodeToTranslatedName({
				countryCode: props.countryCode,
				language: i18n.language,
			})}
		/>
	);
}
