import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { SendouForm } from "~/form/SendouForm";
import type { TournamentOrganizationRole } from "../tournament-organization-constants";
import { organizationEditFormSchema } from "../tournament-organization-schemas";

const submitAction = vi.fn(() => null);

interface Member {
	userId: number;
	role: TournamentOrganizationRole;
	roleDisplayName: string;
}

function renderEditForm(members: Member[]) {
	const router = createMemoryRouter(
		[
			{
				path: "/",
				action: submitAction,
				element: (
					<SendouForm
						schema={organizationEditFormSchema}
						defaultValues={{
							name: "Test Organization",
							logo: null,
							description: "",
							members,
							socials: [],
							series: [],
							badges: [],
						}}
					>
						{({ FormField }) => (
							<>
								<FormField name="name" />
								<FormField name="members" />
							</>
						)}
					</SendouForm>
				),
			},
			{
				// the member user searches load their preselected users from here
				path: "/search",
				loader: () => ({ query: "", results: [] }),
			},
		],
		{ initialEntries: ["/"] },
	);

	return render(<RouterProvider router={router} />);
}

describe("organization edit form members", () => {
	beforeEach(() => {
		submitAction.mockClear();
	});

	test("submits when every member is a different user", async () => {
		const screen = await renderEditForm([
			{ userId: 1, role: "ADMIN", roleDisplayName: "" },
			{ userId: 2, role: "ORGANIZER", roleDisplayName: "" },
		]);

		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() => expect(submitAction).toHaveBeenCalledTimes(1));
	});

	test("does not submit when the same user is listed twice", async () => {
		const screen = await renderEditForm([
			{ userId: 1, role: "ADMIN", roleDisplayName: "" },
			{ userId: 2, role: "ORGANIZER", roleDisplayName: "" },
			{ userId: 1, role: "STREAMER", roleDisplayName: "" },
		]);

		await screen.getByRole("button", { name: "Submit" }).click();

		await expect
			.element(screen.getByText("This user is already listed as a member"))
			.toBeVisible();
		expect(submitAction).not.toHaveBeenCalled();
	});

	test("shows the error on the duplicate member row only", async () => {
		const screen = await renderEditForm([
			{ userId: 1, role: "ADMIN", roleDisplayName: "" },
			{ userId: 2, role: "ORGANIZER", roleDisplayName: "" },
			{ userId: 1, role: "STREAMER", roleDisplayName: "" },
		]);

		await screen.getByRole("button", { name: "Submit" }).click();

		await vi.waitFor(() =>
			expect(
				screen.container.querySelector('[id="members[2].userId-error"]')
					?.textContent,
			).toBe("This user is already listed as a member"),
		);
		expect(
			screen.container.querySelector('[id="members[0].userId-error"]')
				?.textContent,
		).toBeFalsy();
	});
});
