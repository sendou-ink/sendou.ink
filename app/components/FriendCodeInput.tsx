import { Show } from "solid-js";
import { Image } from "~/components/Image";
import { InfoPopover } from "~/components/InfoPopover";
import * as sendouqMutations from "~/features/sendouq/api/q-mutations";
import { addFriendCodeSchema } from "~/features/sendouq/q-schemas";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl } from "~/utils/urls";

const FC_INFO_IMAGE_URL = navIconUrl("fc-info");

export function FriendCodeInput(props: { friendCode?: string | null }) {
	const { t } = useTranslation(["common"]);

	return (
		<Show
			when={props.friendCode}
			fallback={
				<SendouForm
					schema={addFriendCodeSchema}
					mutation={sendouqMutations.addFriendCode}
					submitButtonText={t("common:actions.save")}
				>
					{({ FormField }) => (
						<div class="stack sm">
							<FormField name="friendCode" />
							<div class="stack horizontal sm items-center text-lighter text-xs">
								{t("common:fc.onceSetStaffOnly")}
								<InfoPopover tiny>
									<div class="stack sm">
										<div class="text-xs font-bold">
											{t("common:fc.whereToFind")}
										</div>
										<Image
											path={FC_INFO_IMAGE_URL}
											alt={t("common:fc.whereToFind")}
											width={320}
										/>
									</div>
								</InfoPopover>
							</div>
						</div>
					)}
				</SendouForm>
			}
		>
			{(friendCode) => (
				<div class="font-bold text-center">SW-{friendCode()}</div>
			)}
		</Show>
	);
}
