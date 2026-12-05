import type { Page } from "@playwright/test";
import { registerTeamFormSchema } from "~/features/tournament/tournament-register-schemas";
import { tournamentRegisterPage } from "~/utils/urls";
import { pickCounterpickMaps } from "../../helpers/counterpick-map-pool";
import {
	modalClickConfirmButton,
	navigate,
	submit,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";
import { TournamentNav } from "./tournament-nav";

export class TournamentRegisterPage {
	private readonly page: Page;
	readonly nav;
	readonly form;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.form = createFormHelpers(page, registerTeamFormSchema, {
			submitTestId: "save-team-button",
		});
		this.locators = {
			fillRosterHeading: page.getByText("Fill roster"),
			registrationClosedAlert: page.getByText(
				"Registration for this tournament has closed",
			),
			leaveTeamButton: page.getByRole("button", { name: "Leave the team" }),
			removeMemberButtons: page.locator('[data-testid^="remove-member-"]'),
			unregisterButton: page.getByRole("button", { name: "Unregister" }),
			memberOfTeamAlert: page.getByText(
				"You are in a team for this event. Only the team captain can edit the registration.",
			),
			organizerAddedLeaveExplanation: page.getByText(
				"You were added to the team by the organizer. Contact the TO to leave the team.",
			),
			addPlayerButton: page.getByTestId("add-player-button"),
			saveTeamButton: page.getByTestId("save-team-button"),
			copyInviteLinkButton: page.getByRole("button", {
				name: "Copy to clipboard",
			}),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentRegisterPage(tournamentId),
		});
	}

	member(number: number) {
		return this.page.getByTestId(`member-num-${number}`);
	}

	availabilityRow(userId: number) {
		return this.page.getByTestId(`availability-row-${userId}`);
	}

	/** Opens the quick add dropdown so its player rows render. */
	async openQuickAdd() {
		await this.page.getByTestId("quick-add-select").getByRole("button").click();
	}

	/** The roster footer of a format too small to have subs, e.g. "2v2". */
	noSubsFooter(format: string) {
		return this.page.getByText(`Format is ${format}. No subs allowed.`);
	}

	stepCheckmark(number: number) {
		return this.page.getByTestId(`checkmark-icon-num-${number}`);
	}

	/** The captain's button for removing a member from the roster. */
	removeMemberButton(userId: number) {
		return this.page.getByTestId(`remove-member-${userId}`);
	}

	/** Removes a member from the own team's roster, confirming the dialog. */
	async removeMember(userId: number) {
		await this.removeMemberButton(userId).click();
		await modalClickConfirmButton(this.page);
	}

	/** Leaves the team the viewer is a member of, confirming the dialog. */
	async leaveTeam() {
		await this.locators.leaveTeamButton.click();
		await modalClickConfirmButton(this.page);
	}

	/** Takes the own team out of the tournament, confirming the dialog. */
	async unregister() {
		await this.locators.unregisterButton.click();
		await modalClickConfirmButton(this.page);
	}

	addPlayer() {
		return submit(this.page, "add-player-button");
	}

	/** Adds every player-role member of the sendou.ink team via the quick add all button, confirming the dialog. */
	async addAllTeamPlayers(teamId: number) {
		await this.page.getByTestId(`add-team-players-button-${teamId}`).click();
		await modalClickConfirmButton(this.page);
	}

	/** Picks the required amount of counterpick maps for every mode, skipping banned ones. */
	pickCounterpickMaps() {
		return pickCounterpickMaps(this.page);
	}

	saveCounterpickMaps() {
		return submit(this.page, "save-map-list-button");
	}

	checkIn() {
		return submit(this.page, "check-in-button");
	}

	openBrackets() {
		return this.nav.openBrackets();
	}
}
