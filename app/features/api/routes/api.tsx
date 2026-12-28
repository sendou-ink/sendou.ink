import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { CopyToClipboardPopover } from "~/components/CopyToClipboardPopover";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Eye, RefreshCcw } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { API_DOC_LINK } from "~/utils/urls";
import * as mutations from "../api/api-token-mutations";
import * as queries from "../api/api-token-queries";
import type { ApiTokenType } from "../api-types";

export const route = defineFileRoute("/api", {
	preload: () => void queries.apiTokens(),
});

export default function ApiPage() {
	useMetaTags(() => ({ title: "API Access" }));
	const tokens = createMemo(() => queries.apiTokens());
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

			{!tokens().hasAccess ? (
				<div>
					<FormMessage type="info">{t("common:api.noAccess")}</FormMessage>
				</div>
			) : (
				<div class="stack lg">
					<TokenSection token={tokens().readToken} tokenType="read" />
					<TokenSection token={tokens().writeToken} tokenType="write" />
				</div>
			)}
		</Main>
	);
}

function TokenSection(props: {
	token: string | null;
	tokenType: ApiTokenType;
}) {
	const { t } = useTranslation(["common"]);
	const generateApiToken = useMutation(mutations.generateApiToken);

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
			{props.token ? (
				<FormWithConfirm
					dialogHeading={t("common:api.regenerate.heading")}
					submitButtonText={t("common:api.regenerate.confirm")}
					onConfirm={() => void generateApiToken(props.tokenType)}
				>
					<SendouButton
						variant="outlined"
						icon={<RefreshCcw />}
						isPending={generateApiToken.pending()}
					>
						{t("common:api.regenerate.button")}
					</SendouButton>
				</FormWithConfirm>
			) : (
				<div>
					<SendouButton
						isPending={generateApiToken.pending()}
						onClick={() => void generateApiToken(props.tokenType)}
					>
						{t("common:api.generate")}
					</SendouButton>
				</div>
			)}
		</div>
	);
}
