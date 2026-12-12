// twin-of: lobbies.new.tsx@b241722b2c9c

import { Match, Switch } from "solid-js";
import { Alert } from "~/components/Alert";
import { FormMessage } from "~/components/FormMessage";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { Main } from "~/components/Main";
import {
	BaseVisibilityFormField,
	NotFoundVisibilityFormField,
} from "~/features/associations/components/VisibilityFormFields";
import { useUser } from "~/features/auth/core/user";
import type { CustomFieldRenderProps } from "~/form";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import type { MetaFunction } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { lobbiesPage, lobbyPage, navIconUrl, SUPPORT_PAGE } from "~/utils/urls";
import { LobbyMapsFormFields } from "../components/LobbyMapsFormFields";
import type { loader } from "../loaders/lobbies.new.server";
import { editLobbySchema, newLobbySchema } from "../lobbies-schemas";

export const meta: MetaFunction<typeof loader> = (args) => {
	return metaTags({
		title: args.loaderData?.lobbyToEdit ? "Edit lobby" : "New lobby",
		image: ogPageImage("lobbies"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["lobbies", "scrims"],
	breadcrumb: () => ({
		imgPath: navIconUrl("lobbies"),
		href: lobbiesPage(),
		type: "IMAGE",
	}),
};

export default function NewLobbyPage() {
	const { t } = useTranslation(["lobbies"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const isLobbyAdder = useHasRole("LOBBY_ADDER");

	return (
		<Switch>
			<Match when={data.lobbyToEdit}>
				{(lobbyToEdit) => (
					<Main>
						<EditLobbyForm
							lobby={lobbyToEdit()}
							associations={data.associations}
						/>
					</Main>
				)}
			</Match>
			<Match when={!isLobbyAdder()}>
				<Main halfWidth class="stack items-center">
					<Alert variation="WARNING">
						<Trans
							t={t as (key: string) => string}
							i18nKey="lobbies:new.noPermissions"
							components={{
								supportLink: (text) => <a href={SUPPORT_PAGE}>{text}</a>,
							}}
						/>
					</Alert>
				</Main>
			</Match>
			<Match when={!user()?.friendCode}>
				<Main>
					<div class="stack md items-start">
						<FormMessage type="info">
							{t("lobbies:new.friendCodeNeeded")}
						</FormMessage>
						<FriendCodePopover />
					</div>
				</Main>
			</Match>
			<Match when={true}>
				<Main>
					<SendouForm
						schema={newLobbySchema}
						title={t("lobbies:new.title")}
						defaultValues={{
							name: null,
							description: null,
							label: "CASUAL",
							startsAt: new Date(),
							bestOf: "3",
							maps: "RANKED",
							mapsTournamentId: null,
							mapPool: "",
							weaponRandomizer: "OFF",
							spectators: "0",
							isApplicationRequired: false,
							baseVisibility: "PUBLIC",
							notFoundVisibility: { at: null, forAssociation: "PUBLIC" },
						}}
					>
						{({ FormField }) => (
							<>
								<FormField name="name" />
								<FormField name="description" />
								<FormField name="label" />
								<FormField name="startsAt" />
								<FormField name="bestOf" />
								<LobbyMapsFormFields />
								<FormField name="weaponRandomizer" />
								<FormField name="spectators" />
								<FormField name="isApplicationRequired" />
								<FormField name="baseVisibility">
									{(props: CustomFieldRenderProps) => (
										<BaseVisibilityFormField
											associations={data.associations}
											isLinkOnlyAvailable
											bottomText="forms:bottomTexts.lobbyVisibility"
											{...props}
										/>
									)}
								</FormField>
								<NotFoundVisibilityFormField associations={data.associations} />
							</>
						)}
					</SendouForm>
				</Main>
			</Match>
		</Switch>
	);
}

type NewLobbyLoaderData = SerializeFrom<typeof loader>;

function EditLobbyForm(props: {
	lobby: NonNullable<NewLobbyLoaderData["lobbyToEdit"]>;
	associations: NewLobbyLoaderData["associations"];
}) {
	const { t } = useTranslation(["lobbies", "common"]);

	const notFoundVisibility = () => {
		const { at, forAssociation } = props.lobby.visibility.notFoundVisibility;

		return {
			at: at === null ? null : databaseTimestampToDate(at),
			forAssociation,
		};
	};

	return (
		<SendouForm
			schema={editLobbySchema}
			action={lobbyPage(props.lobby.id)}
			title={t("lobbies:edit.title")}
			submitButtonText={t("common:actions.save")}
			defaultValues={{
				name: props.lobby.name,
				description: props.lobby.description,
				label: props.lobby.label,
				bestOf: `${props.lobby.bestOf}`,
				...props.lobby.maps,
				weaponRandomizer: props.lobby.weaponRandomizer,
				isApplicationRequired: props.lobby.isApplicationRequired,
				baseVisibility: props.lobby.visibility.baseVisibility,
				notFoundVisibility: notFoundVisibility(),
			}}
		>
			{({ FormField }) => (
				<>
					<FormField name="name" />
					<FormField name="description" />
					<FormField name="label" />
					{props.lobby.hasStarted ? (
						<p class="text-lighter text-sm">
							{t("lobbies:settings.appliesFromNextSet")}
						</p>
					) : null}
					<FormField name="bestOf" />
					<LobbyMapsFormFields />
					<FormField name="weaponRandomizer" />
					<FormField name="isApplicationRequired" />
					<FormField name="baseVisibility">
						{(fieldProps: CustomFieldRenderProps) => (
							<BaseVisibilityFormField
								associations={props.associations}
								isLinkOnlyAvailable
								bottomText="forms:bottomTexts.lobbyVisibility"
								{...fieldProps}
							/>
						)}
					</FormField>
					<NotFoundVisibilityFormField associations={props.associations} />
				</>
			)}
		</SendouForm>
	);
}
