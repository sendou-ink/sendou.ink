import { useTranslation } from "~/modules/i18n/useTranslation";
import { countryCodeToTranslatedName } from "~/utils/i18n";
import styles from "./Flag.module.css";

const TWEMOJI_URL =
	"https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72";

const REGIONAL_INDICATOR_OFFSET = 0x1f1e6 - "A".charCodeAt(0);

const SUBDIVISION_CODE_POINTS: Record<string, string> = {
	"GB-ENG": "1f3f4-e0067-e0062-e0065-e006e-e0067-e007f",
	"GB-SCT": "1f3f4-e0067-e0062-e0073-e0063-e0074-e007f",
	"GB-WLS": "1f3f4-e0067-e0062-e0077-e006c-e0073-e007f",
	// no emoji of its own
	"GB-NIR": "1f1ec-1f1e7",
};

export function Flag(props: { countryCode: string; tiny?: boolean }) {
	const { i18n } = useTranslation();

	return (
		<span
			class={[styles.flag, { [styles.tiny]: props.tiny }]}
			style={{
				"background-image": `url("${flagImageUrl(props.countryCode)}")`,
			}}
			data-testid={`flag-${props.countryCode}`}
			title={countryCodeToTranslatedName({
				countryCode: props.countryCode,
				language: i18n.language,
			})}
		/>
	);
}

function flagImageUrl(countryCode: string) {
	const upperCased = countryCode.toUpperCase();
	const codePoints =
		SUBDIVISION_CODE_POINTS[upperCased] ??
		Array.from(upperCased, (letter) =>
			(letter.charCodeAt(0) + REGIONAL_INDICATOR_OFFSET).toString(16),
		).join("-");

	return `${TWEMOJI_URL}/${codePoints}.png`;
}
