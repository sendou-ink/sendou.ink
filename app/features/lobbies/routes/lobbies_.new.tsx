import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Match, Switch } from "solid-js";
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
import { useMetaTags } from "~/hooks/useMetaTags";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { lobbiesPage, navIconUrl, SUPPORT_PAGE } from "~/utils/urls";
import * as mutations from "../api/lobby-mutations";
import type { LobbyFormData } from "../api/lobby-queries";
import * as queries from "../api/lobby-queries";
import { LobbyMapsFormFields } from "../components/LobbyMapsFormFields";
import { editLobbySchema, newLobbySchema } from "../lobbies-schemas";
import { newLobbySearchParams } from "../lobbies-search-params";

export const route = defineFileRoute("/lobbies/new", {
	preload: ({ location }) => {
		void queries.lobbyForm(
			newLobbySearchParams.parse(new URLSearchParams(location.search)).lobbyId,
		);
	},
});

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
	const searchParams = useLocationSearchParams(newLobbySearchParams);
	const data = createMemo(() => queries.lobbyForm(searchParams().lobbyId));
	const user = useUser();
	const isLobbyAdder = useHasRole("LOBBY_ADDER");

	useMetaTags(() => ({
		title: data().lobbyToEdit ? "Edit lobby" : "New lobby",
		image: ogPageImage("lobbies"),
	}));

	return (
		<Switch>
			<Match when={data().lobbyToEdit}>
				{(lobbyToEdit) => (
					<Main>
						<EditLobbyForm
							lobby={lobbyToEdit()}
							associations={data().associations}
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
						mutation={mutations.createLobby}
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
											associations={data().associations}
											isLinkOnlyAvailable
											bottomText="forms:bottomTexts.lobbyVisibility"
											{...props}
										/>
									)}
								</FormField>
								<NotFoundVisibilityFormField
									associations={data().associations}
								/>
							</>
						)}
					</SendouForm>
				</Main>
			</Match>
		</Switch>
	);
}

function EditLobbyForm(props: {
	lobby: NonNullable<LobbyFormData["lobbyToEdit"]>;
	associations: LobbyFormData["associations"];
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
			mutation={mutations.editLobby}
			title={t("lobbies:edit.title")}
			submitButtonText={t("common:actions.save")}
			defaultValues={{
				lobbyId: props.lobby.id,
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
