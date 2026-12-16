import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { FormMessage } from "~/components/FormMessage";
import { Main } from "~/components/Main";
import { artPage } from "~/features/art/art-urls";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import type { CustomFieldRenderProps } from "~/form";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl } from "~/utils/urls";
import { metaTitle } from "../../../utils/remix";
import type { ArtImageValue } from "../art-image";
import { artFormSchema } from "../art-schemas";
import { ArtImageFormField } from "../components/ArtImageFormField";
import { type ArtTag, ArtTagsFormField } from "../components/ArtTagsFormField";
import type { loader } from "../loaders/art.new.server";

export const handle: SendouRouteHandle = {
	i18n: ["art"],
	breadcrumb: () => ({
		imgPath: navIconUrl("art"),
		href: artPage(),
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = () => {
	return metaTitle({
		title: "New art",
	});
};

export default function NewArtPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["art"]);
	const isArtist = useHasRole("ARTIST");

	const isCurrentlyShowcase = () => Boolean(data.art?.isShowcase);

	return (
		<Show
			when={isArtist()}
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
					defaultValues={{
						artId: data.art?.id,
						img: data.art ? { type: "EXISTING", url: data.art.url } : null,
						description: data.art?.description ?? "",
						tags: data.art?.tags ?? [],
						linkedUsers: data.art?.linkedUsers?.map((user) => user.id) ?? [],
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
										existingTags={data.tags}
									/>
								)}
							</FormField>
							<FormField name="linkedUsers" />
							{data.art ? (
								<FormField name="isShowcase" disabled={isCurrentlyShowcase()} />
							) : null}
						</>
					)}
				</SendouForm>
			</Main>
		</Show>
	);
}
