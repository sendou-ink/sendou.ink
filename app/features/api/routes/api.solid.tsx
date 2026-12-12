// twin-of: api.tsx@d4344fcdbee3

import { ActionButton } from "~/components/ActionButton";
import { CopyToClipboardPopover } from "~/components/CopyToClipboardPopover";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Eye, RefreshCcw } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import { API_DOC_LINK } from "~/utils/urls";
import { apiActionSchema } from "../api-schemas";
import type { loader } from "../loaders/api.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "API Access",
		location: args.location,
	});
};

export default function ApiPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common"]);

	return (
		<Main class="stack lg">
			<div>
				<h1 class="text-lg">{t("common:api.title")}</h1>
				<p class="text-sm">
					<Trans
						t={t as (key: string) => string}
						i18nKey="common:api.description"
						components={{
							1: (text) => (
								<a href={API_DOC_LINK} class="text-theme">
									{text}
								</a>
							),
						}}
					/>
				</p>
			</div>

			{!data.hasAccess ? (
				<div>
					<FormMessage type="info">{t("common:api.noAccess")}</FormMessage>
				</div>
			) : (
				<div class="stack lg">
					<TokenSection
						token={data.readToken}
						tokenType="read"
						generateAction="GENERATE_READ"
					/>
					<TokenSection
						token={data.writeToken}
						tokenType="write"
						generateAction="GENERATE_WRITE"
					/>
				</div>
			)}
		</Main>
	);
}

function TokenSection(props: {
	token: string | null;
	tokenType: "read" | "write";
	generateAction: "GENERATE_READ" | "GENERATE_WRITE";
}) {
	const { t } = useTranslation(["common"]);

	const isWriteToken = () => props.tokenType === "write";
	const labelKey = () =>
		isWriteToken() ? "common:api.writeTokenLabel" : "common:api.readTokenLabel";
	const descriptionKey = () =>
		isWriteToken()
			? "common:api.writeTokenDescription"
			: "common:api.readTokenDescription";

	return (
		<div class="stack md">
			<div>
				<h2 class="text-md">{t(labelKey())}</h2>
				<p class="text-xs text-lighter">{t(descriptionKey())}</p>
			</div>

			{props.token ? (
				<div>
					<CopyToClipboardPopover
						url={props.token}
						trigger={
							<SendouButton icon={<Eye />}>
								{t("common:api.revealButton")}
							</SendouButton>
						}
					/>
				</div>
			) : null}
			<ActionButton
				schema={apiActionSchema}
				action={props.generateAction}
				variant={props.token ? "outlined" : undefined}
				icon={props.token ? <RefreshCcw /> : undefined}
				confirm={
					props.token
						? {
								dialogHeading: t("common:api.regenerate.heading"),
								submitButtonText: t("common:api.regenerate.confirm"),
							}
						: undefined
				}
			>
				{props.token
					? t("common:api.regenerate.button")
					: t("common:api.generate")}
			</ActionButton>
		</div>
	);
}
