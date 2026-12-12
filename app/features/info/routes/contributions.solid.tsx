// twin-of: contributions.tsx@0bbea36009d0

import { Main } from "~/components/Main";
import { type LanguageCode, languages } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	GITHUB_CONTRIBUTORS_URL,
	RHODESMAS_FREESOUND_PROFILE_URL,
	SPLATOON_3_INK,
	TRANSLATE_PAGE,
} from "~/utils/urls";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Contributions",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "contributions",
};

const PROGRAMMERS = [
	"hfcRed",
	"DoubleCookies",
	"ElementUser",
	"remmycat",
	"zenpk",
	"KaiserOfNone",
	"ximk",
	"rikipls",
] as const;

const TRANSLATORS: Array<{
	translators: Array<string>;
	language: LanguageCode;
}> = [
	{
		translators: ["NoAim™bUrn", "Alice", "jgiefer"],
		language: "de",
	},
	{
		translators: ["KaiserOfNone", "Mario64iscool2", "Lasky"],
		language: "es-ES",
	},
	{
		translators: ["Hachi Shibaru", "KaiserOfNone", "Mario64iscool2", "Lasky"],
		language: "es-US",
	},
	{
		translators: [
			"Charakiga",
			"marie-maxime",
			"Filuz",
			"julufm",
			"IKEI",
			"mewpower",
			"Babagass",
		],
		language: "fr-EU",
	},
	{
		translators: ["funyaaa", "taqm", "yutarour", "Koreki"],
		language: "ja",
	},
	{
		translators: [
			"たここ",
			"ShanglinMo",
			"gellneko",
			"zenpk",
			"chenyenru",
			"Inkorest",
		],
		language: "zh",
	},
];

export default function ContributionsPage() {
	const { t } = useTranslation(["common", "contributions"]);

	return (
		<Main>
			<p>{t("contributions:project")}</p>
			<ul class="mt-2">
				<li>
					{PROGRAMMERS.join(", ")} -{" "}
					<a href={GITHUB_CONTRIBUTORS_URL} target="_blank" rel="noreferrer">
						{t("contributions:code")}
					</a>
				</li>
				<li>Lean - {t("contributions:lean")}</li>
				<li>BUGSLAP - {t("contributions:bugslap")}</li>
				<li>borzoic - {t("contributions:borzoic")}</li>
				<li>TORIPNG - {t("contributions:toripng")}</li>
				<li>uberu - {t("contributions:uberu")}</li>
				<li>yaga - {t("contributions:yaga")}</li>
				<li>Centritide - {t("contributions:centritide")}</li>
				<li>Antariska, yaga & harryXYZ - {t("contributions:antariska")}</li>
				<li>aza & marcus - {t("contributions:stageVideos")}</li>
				<li>ely - {t("contributions:ely")}</li>
				<li>
					<a href={SPLATOON_3_INK} target="_blank" rel="noreferrer">
						splatoon3.ink
					</a>{" "}
					- {t("contributions:splatoon3ink")}
				</li>
				{TRANSLATORS.map(({ translators, language }) => (
					<li>
						{translators.map((element, i, arr) => (
							<>
								{element}
								{i !== arr.length - 1 ? ", " : null}
							</>
						))}{" "}
						- {t("contributions:translation")} (
						{languages.find((lang) => lang.code === language)!.name})
					</li>
				))}
				<li>
					<a
						href={RHODESMAS_FREESOUND_PROFILE_URL}
						target="_blank"
						rel="noreferrer"
					>
						Andy Rhode
					</a>{" "}
					- {t("contributions:sounds")}
				</li>
			</ul>
			<p class="mt-4">
				<a href={TRANSLATE_PAGE}>
					Want to see sendou.ink in your language? Help translate it!
				</a>
			</p>
		</Main>
	);
}
