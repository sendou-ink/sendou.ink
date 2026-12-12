// twin-of: upload.admin.tsx@bfd9eaad4e64

import { createEffect, For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Trash } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { loader } from "../loaders/upload.admin.server";
import { validateImageSchema } from "../upload-schemas";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Image upload",
		location: args.location,
	});
};

export default function ImageUploadAdminPage() {
	return (
		<Main>
			<ImageValidator />
		</Main>
	);
}

function ImageValidator() {
	const data = useLoaderData<typeof loader>();

	createEffect(
		() => data.images,
		() => {
			window.scrollTo(0, 0);
		},
	);

	return (
		<Show when={data.images.length > 0} fallback="All validated!">
			<div class="text-lighter">{data.unvalidatedImgCount} left</div>
			<div class="stack md">
				<For each={data.images}>
					{(image, i) => (
						<div>
							<div class="text-lg font-bold stack horizontal md">
								{i() + 1}){" "}
								<ActionButton
									schema={validateImageSchema}
									action="REJECT"
									fields={{ imageId: image.id }}
									confirm={{
										dialogHeading: `Reject image submitted by ${image.username}?`,
										submitButtonText: "Reject",
									}}
									icon={<Trash />}
									variant="minimal-destructive"
									size="medium"
								/>
							</div>
							<img src={image.url} alt="" />
							<a href={`/u/${image.submitterUserId}`} class="text-xs">
								From: {image.username}
							</a>
						</div>
					)}
				</For>
			</div>

			<ActionButton
				schema={validateImageSchema}
				action="VALIDATE"
				fields={{ imageIds: data.images.map((img) => img.id) }}
				formClassName="mt-12"
				size="big"
				class="mx-auto"
			>
				All {data.images.length} above ok
			</ActionButton>
		</Show>
	);
}
