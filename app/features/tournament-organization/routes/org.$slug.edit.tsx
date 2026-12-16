import { Main } from "~/components/Main";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { loader } from "../loaders/org.$slug.edit.server";
import { handle, meta } from "../routes/org.$slug";
import { organizationEditFormSchema } from "../tournament-organization-schemas";

export { handle, meta };

export default function TournamentOrganizationEditPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["org"]);

	return (
		<Main>
			<SendouForm
				title={t("org:edit.form.title")}
				schema={organizationEditFormSchema}
				defaultValues={{
					name: data.organization.name,
					logo: existingImage(
						data.organization.avatarImgId,
						data.organization.avatarUrl,
					),
					description: data.organization.description ?? "",
					socials: data.organization.socials ?? [],
					members: data.organization.members.map((member) => ({
						userId: member.id,
						role: member.role,
						roleDisplayName: member.roleDisplayName ?? "",
					})),
					series: data.organization.series.map((series) => ({
						seriesId: series.id,
						name: series.name,
						description: series.description ?? "",
						showLeaderboard: Boolean(series.showLeaderboard),
						helpdeskWebhookUrl:
							data.helpdeskWebhookUrls?.series.find(
								(withUrl) => withUrl.id === series.id,
							)?.helpdeskWebhookUrl ?? "",
					})),
					helpdeskWebhookUrl:
						data.helpdeskWebhookUrls?.helpdeskWebhookUrl ?? "",
					badges: data.organization.badges.map((badge) => badge.id),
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
						<FormField name="badges" options={data.badgeOptions} />
					</>
				)}
			</SendouForm>
		</Main>
	);
}
