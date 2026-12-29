import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Main } from "~/components/Main";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/organization-mutations";
import * as queries from "../api/organization-queries";
import { breadcrumb } from "../routes/org.$slug";
import { organizationEditFormSchema } from "../tournament-organization-schemas";

export const route = defineFileRoute("/org/:slug/edit", {
	preload: ({ params }) => void queries.organizationEditForm(params.slug),
});

export { breadcrumb };

export default function TournamentOrganizationEditPage(
	props: RouteProps<"/org/:slug/edit">,
) {
	const data = createMemo(() =>
		queries.organizationEditForm(props.params.slug),
	);
	const { t } = useTranslation(["org"]);

	useMetaTags(() => ({
		title: data().organization.name,
		description: data().organization.description ?? undefined,
		image: data().organization.avatarUrl
			? {
					url: data().organization.avatarUrl!,
					dimensions: { width: 124, height: 124 },
				}
			: undefined,
	}));

	return (
		<Main>
			<SendouForm
				title={t("org:edit.form.title")}
				schema={organizationEditFormSchema}
				mutation={mutations.editOrganization}
				defaultValues={{
					organizationSlug: data().organization.slug,
					name: data().organization.name,
					logo: existingImage(
						data().organization.avatarImgId,
						data().organization.avatarUrl,
					),
					description: data().organization.description ?? "",
					socials: data().organization.socials ?? [],
					members: data().organization.members.map((member) => ({
						userId: member.id,
						role: member.role,
						roleDisplayName: member.roleDisplayName ?? "",
					})),
					series: data().organization.series.map((series) => ({
						seriesId: series.id,
						name: series.name,
						description: series.description ?? "",
						showLeaderboard: Boolean(series.showLeaderboard),
						helpdeskWebhookUrl:
							data().helpdeskWebhookUrls?.series.find(
								(withUrl) => withUrl.id === series.id,
							)?.helpdeskWebhookUrl ?? "",
					})),
					helpdeskWebhookUrl:
						data().helpdeskWebhookUrls?.helpdeskWebhookUrl ?? "",
					badges: data().organization.badges.map((badge) => badge.id),
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="name" />
						<FormField name="logo" />
						<FormField name="description" />
						<FormField name="members" />
						<FormField name="socials" />
						<FormField name="helpdeskWebhookUrl" />
						<FormField name="series" />
						<FormField name="badges" options={data().badgeOptions} />
					</>
				)}
			</SendouForm>
		</Main>
	);
}
