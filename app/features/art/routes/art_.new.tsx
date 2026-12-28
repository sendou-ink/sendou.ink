import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { FormMessage } from "~/components/FormMessage";
import { Main } from "~/components/Main";
import { artPage } from "~/features/art/art-urls";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import type { CustomFieldRenderProps } from "~/form";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl } from "~/utils/urls";
import * as mutations from "../api/art-mutations";
import * as queries from "../api/art-queries";
import type { ArtImageValue } from "../art-image";
import { artFormSchema } from "../art-schemas";
import { artNewSearchParams } from "../art-search-params";
import { ArtImageFormField } from "../components/ArtImageFormField";
import { type ArtTag, ArtTagsFormField } from "../components/ArtTagsFormField";

export const route = defineFileRoute("/art/new", {
	preload: ({ location }) =>
		void queries.artForm(
			artNewSearchParams.parse(new URLSearchParams(location.search)),
		),
});

export const handle: SendouRouteHandle = {
	i18n: ["art"],
	breadcrumb: () => ({
		imgPath: navIconUrl("art"),
		href: artPage(),
		type: "IMAGE",
	}),
};

export default function NewArtPage() {
	const searchParams = useLocationSearchParams(artNewSearchParams);
	const data = createMemo(() => queries.artForm(searchParams()));
	const { t } = useTranslation(["art"]);
	const isArtist = useHasRole("ARTIST");

	useMetaTags(() => ({ title: "New art" }));

	const isCurrentlyShowcase = () => Boolean(data().art?.isShowcase);

	return (
		<Show
			// the query is read first, so that a logged out visitor gets its 401 and not the missing role text
			when={data() && isArtist()}
			fallback={
				<Main class="stack items-center">
					<Alert variation="WARNING">
						<Trans
							t={t as (key: string) => string}
							i18nKey="art:gainPerms"
							components={{
								helpdeskLink: (text) => (
									<a href={helpdeskNewPage({ category: "REQUEST_ROLE" })}>
										{text}
									</a>
								),
							}}
						/>
					</Alert>
				</Main>
			}
		>
			<Main halfWidth>
				<SendouForm
					schema={artFormSchema}
					mutation={mutations.saveArt}
					defaultValues={{
						artId: data().art?.id,
						img: data().art ? { type: "EXISTING", url: data().art!.url } : null,
						description: data().art?.description ?? "",
						tags: data().art?.tags ?? [],
						linkedUsers: data().art?.linkedUsers?.map((user) => user.id) ?? [],
						isShowcase: isCurrentlyShowcase(),
					}}
				>
					{({ FormField }) => (
						<>
							<FormMessage type="info">{t("art:forms.caveats")}</FormMessage>
							<FormField name="img">
								{(fieldProps: CustomFieldRenderProps) => (
									<ArtImageFormField
										value={fieldProps.value as ArtImageValue}
										onChange={
											fieldProps.onChange as (value: ArtImageValue) => void
										}
										error={fieldProps.error}
									/>
								)}
							</FormField>
							<FormField name="description" />
							<FormField name="tags">
								{(fieldProps: CustomFieldRenderProps) => (
									<ArtTagsFormField
										value={fieldProps.value as ArtTag[]}
										onChange={fieldProps.onChange as (value: ArtTag[]) => void}
										error={fieldProps.error}
										existingTags={data().tags}
									/>
								)}
							</FormField>
							<FormField name="linkedUsers" />
							{data().art ? (
								<FormField name="isShowcase" disabled={isCurrentlyShowcase()} />
							) : null}
						</>
					)}
				</SendouForm>
			</Main>
		</Show>
	);
}
