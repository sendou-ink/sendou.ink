import { Check, Plus, RotateCcw, Search, SquarePen, Trash } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { Ability } from "~/components/Ability";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { Badge } from "~/components/Badge";
import { CopyToClipboardPopover } from "~/components/CopyToClipboardPopover";
import { Divider } from "~/components/Divider";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouCalendar } from "~/components/elements/Calendar";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouDatePicker } from "~/components/elements/DatePicker";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSection } from "~/components/elements/Section";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { toastQueue } from "~/components/elements/Toast";
import { Flag } from "~/components/Flag";
import { FormMessage } from "~/components/FormMessage";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import {
	ModeImage,
	SpecialWeaponImage,
	StageImage,
	SubWeaponImage,
	TierImage,
	WeaponImage,
} from "~/components/Image";
import { InfoPopover } from "~/components/InfoPopover";
import { Input } from "~/components/Input";
import { Label } from "~/components/Label";
import {
	LFGPostGraphic,
	type LFGPostGraphicPost,
} from "~/components/LFGPostGraphic";
import { Pagination } from "~/components/Pagination";
import { Placement } from "~/components/Placement";
import { RelativeTime } from "~/components/RelativeTime";
import { StageSelect } from "~/components/StageSelect";
import { SubmitButton } from "~/components/SubmitButton";
import { SubNav, SubNavLink } from "~/components/SubNav";
import { Table } from "~/components/Table";
import { TierPill } from "~/components/TierPill";
import { WeaponSelect } from "~/components/WeaponSelect";
import type {
	AvailabilityEditorWeek,
	EditorCommitment,
} from "~/features/availability/availability-types";
import { WeekAvailabilityEditor } from "~/features/availability/components/WeekAvailabilityEditor";
import {
	ChangelogGraphic,
	type ChangelogGraphicEntry,
} from "~/features/changelog/components/ChangelogGraphic";
import * as DamageCombos from "~/features/comp-analyzer/core/DamageCombos";
import { StatusActivity } from "~/features/global-status/components/StatusActivity";
import { GlobalStatusPreviewProvider } from "~/features/global-status/GlobalStatusProvider";
import type { GlobalStatus } from "~/features/global-status/global-status-types";
import { CompGraphic } from "~/features/img-export/components/CompGraphic";
import {
	SeasonSummaryGraphic,
	type SeasonSummaryGraphicBestSet,
	type SeasonSummaryGraphicStats,
} from "~/features/img-export/components/SeasonSummaryGraphic";
import {
	TournamentResultsGraphic,
	type TournamentResultsGraphicTeam,
} from "~/features/img-export/components/TournamentResultsGraphic";
import {
	TournamentRunGraphic,
	type TournamentRunGraphicMatch,
} from "~/features/img-export/components/TournamentRunGraphic";
import type { SeasonActivity } from "~/features/mmr/components/SeasonActivityCalendar";
import { ScannerActivity } from "~/features/scanner/components/ScannerActivity";
import {
	type ScannerActivityState,
	setScannerActivityOverride,
} from "~/features/scanner/scanner-activity";
import {
	Trophy,
	TrophyContextProvider,
} from "~/features/trophies/components/Trophy";
import { UserCard } from "~/features/user-card/components/UserCard";
import type { UserCardData } from "~/features/user-card/user-card-types";
import { VoiceActivity } from "~/features/voice/components/VoiceActivity";
import {
	setVoiceActivityOverride,
	useVoiceActivityOverride,
	type VoiceActivityState,
} from "~/features/voice/voice-activity";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { DatetimeFormField } from "~/form/fields/DatetimeFormField";
import { SendouForm } from "~/form/SendouForm";
import type { MainWeaponId, StageId } from "~/modules/in-game-lists/types";
import {
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PREPARING_PAGE,
	sendouQMatchPage,
	tournamentPage,
} from "~/utils/urls";
import { EXAMPLE_TROPHY_MODEL } from "../example-trophy-model";
import { formFieldsShowcaseSchema } from "../form-examples-schema";
import type { ShowcaseSectionId } from "../showcase-sections";
import { ColorsShowcase } from "./ColorsShowcase";
import { DesignTokensShowcase } from "./DesignTokensShowcase";
import styles from "./ShowcaseSections.module.css";

const SECTION_COMPONENTS: Record<ShowcaseSectionId, () => React.ReactNode> = {
	colors: ColorsShowcase,
	"design-tokens": DesignTokensShowcase,
	buttons: ButtonsSection,
	alerts: AlertsSection,
	inputs: InputsSection,
	select: SelectSection,
	switch: SwitchSection,
	checkboxes: CheckboxSection,
	"radio-buttons": RadioButtonSection,
	fieldsets: FieldsetSection,
	details: DetailsSection,
	tabs: TabsSection,
	dialog: DialogSection,
	popover: PopoverSection,
	menu: MenuSection,
	"filter-bar": FilterBarSection,
	toast: ToastSection,
	divider: DividerSection,
	table: TableSection,
	pagination: PaginationSection,
	avatar: AvatarSection,
	"user-card": UserCardSection,
	"tournament-results-graphic": TournamentResultsGraphicSection,
	"tournament-run-graphic": TournamentRunGraphicSection,
	"season-summary-graphic": SeasonSummaryGraphicSection,
	"lfg-post-graphic": LFGPostGraphicSection,
	"comp-graphic": CompGraphicSection,
	"changelog-graphic": ChangelogGraphicSection,
	"form-messages": FormMessageSection,
	"sub-navigation": SubNavSection,
	"date-pickers": DatePickerSection,
	"splatoon-images": SplatoonImagesSection,
	abilities: AbilitySection,
	flags: FlagSection,
	placements: PlacementSection,
	badges: BadgeSection,
	trophies: TrophySection,
	"tier-pills": TierPillSection,
	"game-selects": GameSelectSection,
	"form-fields": FormFieldsSection,
	schedule: ScheduleSection,
	"header-activities": HeaderActivitiesSection,
	miscellaneous: MiscSection,
};

/** `ComponentRow` label → the syntax highlighted source of its example (HTML), shown under it. */
const ExamplesContext = createContext<Record<string, string>>({});

/** One section of the components showcase: example usages of a shared component, each with its highlighted source (`examples`, by label). */
export function ShowcaseSection({
	id,
	examples,
}: {
	id: ShowcaseSectionId;
	examples: Record<string, string>;
}) {
	const Component = SECTION_COMPONENTS[id];

	return (
		<ExamplesContext.Provider value={examples}>
			<Component />
		</ExamplesContext.Provider>
	);
}

function ComponentRow({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	const codeHtml = useContext(ExamplesContext)[label];

	return (
		<div className={styles.componentRow}>
			<div className={styles.componentLabel}>{label}</div>
			<div className={styles.componentContent}>
				{children}
				{codeHtml ? (
					<details className={styles.code}>
						<summary>Code</summary>
						{/* biome-ignore lint/security/noDangerouslySetInnerHtml: highlighted at docs build time from our own source */}
						<div dangerouslySetInnerHTML={{ __html: codeHtml }} />
					</details>
				) : null}
			</div>
		</div>
	);
}

function ButtonsSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Primary (default)">
					<SendouButton>Primary Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Success">
					<SendouButton variant="success">Success Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Destructive">
					<SendouButton variant="destructive">Destructive Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Outlined">
					<SendouButton variant="outlined">Outlined Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Outlined Success">
					<SendouButton variant="outlined-success">
						Outlined Success
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Outlined Destructive">
					<SendouButton variant="outlined-destructive">
						Outlined Destructive
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Outlined Warning">
					<SendouButton variant="outlined-warning">
						Outlined Warning
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Minimal">
					<SendouButton variant="minimal">Minimal Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Minimal Success">
					<SendouButton variant="minimal-success">Minimal Success</SendouButton>
				</ComponentRow>

				<ComponentRow label="Minimal Destructive">
					<SendouButton variant="minimal-destructive">
						Minimal Destructive
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Ghost">
					<SendouButton variant="ghost">Ghost Button</SendouButton>
				</ComponentRow>

				<Divider smallText>Sizes</Divider>

				<ComponentRow label="Miniscule">
					<div className="stack horizontal sm">
						<SendouButton size="miniscule">Miniscule</SendouButton>
						<SendouButton size="miniscule" icon={<SquarePen />}>
							With icon
						</SendouButton>
					</div>
				</ComponentRow>

				<ComponentRow label="Small">
					<div className="stack horizontal sm">
						<SendouButton size="small">Small</SendouButton>
						<SendouButton size="small" icon={<SquarePen />}>
							With icon
						</SendouButton>
					</div>
				</ComponentRow>

				<ComponentRow label="Medium (default)">
					<div className="stack horizontal sm">
						<SendouButton size="medium">Medium</SendouButton>
						<SendouButton size="medium" icon={<SquarePen />}>
							With icon
						</SendouButton>
					</div>
				</ComponentRow>

				<ComponentRow label="Big">
					<div className="stack horizontal sm">
						<SendouButton size="big">Big</SendouButton>
						<SendouButton size="big" icon={<SquarePen />}>
							With icon
						</SendouButton>
					</div>
				</ComponentRow>

				<Divider smallText>Shapes</Divider>

				<ComponentRow label="Circle">
					<div className="stack horizontal sm items-center">
						<SendouButton shape="circle" size="big" icon={<SquarePen />} />
						<SendouButton shape="circle" icon={<SquarePen />} />
						<SendouButton shape="circle" size="small" icon={<SquarePen />} />
						<SendouButton
							shape="circle"
							size="miniscule"
							icon={<SquarePen />}
						/>
					</div>
				</ComponentRow>

				<ComponentRow label="Square">
					<div className="stack horizontal sm items-center">
						<SendouButton shape="square" size="big" icon={<SquarePen />} />
						<SendouButton shape="square" icon={<SquarePen />} />
						<SendouButton shape="square" size="small" icon={<SquarePen />} />
						<SendouButton
							shape="square"
							size="miniscule"
							icon={<SquarePen />}
						/>
					</div>
				</ComponentRow>

				<Divider smallText>With Icons</Divider>

				<ComponentRow label="Icon + Text">
					<SendouButton icon={<Plus />}>Add Item</SendouButton>
				</ComponentRow>

				<ComponentRow label="Icon Only">
					<SendouButton icon={<SquarePen />} />
				</ComponentRow>

				<ComponentRow label="Destructive with Icon">
					<SendouButton variant="destructive" icon={<Trash />}>
						Delete
					</SendouButton>
				</ComponentRow>

				<Divider smallText>States</Divider>

				<ComponentRow label="Disabled">
					<SendouButton isDisabled>Disabled Button</SendouButton>
				</ComponentRow>

				<ComponentRow label="Pending">
					<div className="stack horizontal sm items-center flex-wrap">
						<SendouButton isPending>Primary</SendouButton>
						<SendouButton isPending variant="outlined">
							Outlined
						</SendouButton>
						<SendouButton isPending variant="destructive" icon={<Trash />}>
							Delete
						</SendouButton>
						<SendouButton isPending variant="minimal">
							Minimal
						</SendouButton>
						<SendouButton isPending size="small">
							Small
						</SendouButton>
						<SendouButton isPending shape="circle" icon={<SquarePen />} />
					</div>
				</ComponentRow>

				<ComponentRow label="Pending (click)">
					<PendingButtonDemo />
				</ComponentRow>

				<Divider smallText>Link Buttons</Divider>

				<ComponentRow label="Internal Link">
					<LinkButton to="/">Go to Home</LinkButton>
				</ComponentRow>

				<ComponentRow label="External Link">
					<LinkButton to="https://github.com" isExternal>
						GitHub
					</LinkButton>
				</ComponentRow>

				<Divider smallText>Submit Button</Divider>

				<ComponentRow label="Submit Button">
					<SubmitButton>Submit Form</SubmitButton>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function PendingButtonDemo() {
	const [isPending, setIsPending] = useState(false);

	return (
		<SendouButton
			isPending={isPending}
			onClick={() => {
				setIsPending(true);
				setTimeout(() => setIsPending(false), 2000);
			}}
		>
			Save changes
		</SendouButton>
	);
}

function AlertsSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Info (default)">
					<Alert>This is an informational alert message.</Alert>
				</ComponentRow>

				<ComponentRow label="Warning">
					<Alert variation="WARNING">
						This is a warning alert. Please be careful!
					</Alert>
				</ComponentRow>

				<ComponentRow label="Error">
					<Alert variation="ERROR">
						This is an error alert. Something went wrong.
					</Alert>
				</ComponentRow>

				<ComponentRow label="Success">
					<Alert variation="SUCCESS">
						This is a success alert. Operation completed!
					</Alert>
				</ComponentRow>

				<ComponentRow label="Tiny">
					<Alert tiny>This is a tiny alert message.</Alert>
				</ComponentRow>

				<ComponentRow label="With an action">
					<Alert
						action={<SendouButton size="small">Add stations</SendouButton>}
					>
						This tournament has no stations. Add them to see which match is
						played where.
					</Alert>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function InputsSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Input">
					<Input placeholder="Enter text..." aria-label="Basic input" />
				</ComponentRow>

				<ComponentRow label="With Left Addon">
					<Input leftAddon="@" placeholder="username" aria-label="Username" />
				</ComponentRow>

				<ComponentRow label="With Icon">
					<Input
						type="search"
						icon={<Search />}
						placeholder="Search..."
						aria-label="Search"
					/>
				</ComponentRow>

				<ComponentRow label="Number Type">
					<Input type="number" min={0} max={100} aria-label="Number input" />
				</ComponentRow>

				<ComponentRow label="Date Type">
					<Input type="date" aria-label="Date input" />
				</ComponentRow>

				<ComponentRow label="Read Only">
					<Input
						readOnly
						defaultValue="Read only value"
						aria-label="Read only"
					/>
				</ComponentRow>

				<ComponentRow label="Textarea">
					<textarea placeholder="Enter text..." aria-label="Textarea" />
				</ComponentRow>

				<Divider smallText>Labels</Divider>

				<ComponentRow label="With Label">
					<div>
						<Label htmlFor="labeled-input">Input Label</Label>
						<Input id="labeled-input" placeholder="Labeled input" />
					</div>
				</ComponentRow>

				<ComponentRow label="Required Label">
					<div>
						<Label htmlFor="required-input" required>
							Required Field
						</Label>
						<Input id="required-input" required placeholder="Required input" />
					</div>
				</ComponentRow>

				<ComponentRow label="With Value Limits">
					<div>
						<Label
							htmlFor="limited-input"
							valueLimits={{ current: 15, max: 50 }}
						>
							Limited Field
						</Label>
						<Input
							id="limited-input"
							maxLength={50}
							defaultValue="Sample text"
						/>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const SELECT_ITEMS = [
	{ id: "1", name: "Option 1" },
	{ id: "2", name: "Option 2" },
	{ id: "3", name: "Option 3" },
	{ id: "4", name: "Option 4" },
	{ id: "5", name: "Option 5" },
];

function SelectSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Select">
					<SendouSelect
						items={SELECT_ITEMS}
						label="Choose an option"
						placeholder="Select..."
					>
						{(item) => (
							<SendouSelectItem key={item.id} id={item.id}>
								{item.name}
							</SendouSelectItem>
						)}
					</SendouSelect>
				</ComponentRow>

				<ComponentRow label="With Search">
					<SendouSelect
						items={SELECT_ITEMS}
						label="Searchable Select"
						placeholder="Select..."
						search={{ placeholder: "Search options..." }}
					>
						{(item) => (
							<SendouSelectItem key={item.id} id={item.id}>
								{item.name}
							</SendouSelectItem>
						)}
					</SendouSelect>
				</ComponentRow>

				<ComponentRow label="Clearable">
					<SendouSelect
						items={SELECT_ITEMS}
						label="Clearable Select"
						placeholder="Select..."
						clearable
					>
						{(item) => (
							<SendouSelectItem key={item.id} id={item.id}>
								{item.name}
							</SendouSelectItem>
						)}
					</SendouSelect>
				</ComponentRow>

				<ComponentRow label="With Description">
					<SendouSelect
						items={SELECT_ITEMS}
						label="Select with description"
						placeholder="Select..."
					>
						{(item) => (
							<SendouSelectItem key={item.id} id={item.id}>
								{item.name}
							</SendouSelectItem>
						)}
					</SendouSelect>
				</ComponentRow>

				<ComponentRow label="Disabled">
					<SendouSelect
						items={SELECT_ITEMS}
						label="Disabled Select"
						placeholder="Select..."
						isDisabled
					>
						{(item) => (
							<SendouSelectItem key={item.id} id={item.id}>
								{item.name}
							</SendouSelectItem>
						)}
					</SendouSelect>
				</ComponentRow>

				<ComponentRow label="HTML Select">
					<select>
						{SELECT_ITEMS.map((item) => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function SwitchSection() {
	const [isOn, setIsOn] = useState(false);

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Large">
					<SendouSwitch size="large" isSelected={isOn} onChange={setIsOn}>
						Toggle me
					</SendouSwitch>
				</ComponentRow>

				<ComponentRow label="Medium (default)">
					<SendouSwitch isSelected={isOn} onChange={setIsOn}>
						Toggle me
					</SendouSwitch>
				</ComponentRow>

				<ComponentRow label="Small">
					<SendouSwitch size="small" isSelected={isOn} onChange={setIsOn}>
						Toggle me
					</SendouSwitch>
				</ComponentRow>

				<ComponentRow label="Without Label">
					<SendouSwitch aria-label="Toggle without label" />
				</ComponentRow>

				<ComponentRow label="Disabled">
					<SendouSwitch isDisabled>Disabled switch</SendouSwitch>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function CheckboxSection() {
	const [singleChecked, setSingleChecked] = useState(false);
	const [checkedItems, setCheckedItems] = useState({
		option1: true,
		option2: false,
		option3: true,
	});

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Single Checkbox">
					<label className="stack horizontal sm items-center">
						<input
							type="checkbox"
							checked={singleChecked}
							onChange={(e) => setSingleChecked(e.target.checked)}
						/>
						<span>Accept terms and conditions</span>
					</label>
				</ComponentRow>

				<ComponentRow label="Checkbox Group">
					<div className="stack sm">
						<label className="stack horizontal sm items-center">
							<input
								type="checkbox"
								checked={checkedItems.option1}
								onChange={(e) =>
									setCheckedItems((prev) => ({
										...prev,
										option1: e.target.checked,
									}))
								}
							/>
							<span>Option 1</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="checkbox"
								checked={checkedItems.option2}
								onChange={(e) =>
									setCheckedItems((prev) => ({
										...prev,
										option2: e.target.checked,
									}))
								}
							/>
							<span>Option 2</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="checkbox"
								checked={checkedItems.option3}
								onChange={(e) =>
									setCheckedItems((prev) => ({
										...prev,
										option3: e.target.checked,
									}))
								}
							/>
							<span>Option 3</span>
						</label>
					</div>
				</ComponentRow>

				<ComponentRow label="Disabled Checkbox">
					<label className="stack horizontal sm items-center">
						<input type="checkbox" disabled />
						<span>Disabled option</span>
					</label>
				</ComponentRow>

				<ComponentRow label="Disabled Checked">
					<label className="stack horizontal sm items-center">
						<input type="checkbox" disabled checked />
						<span>Disabled but checked</span>
					</label>
				</ComponentRow>

				<ComponentRow label="Indeterminate">
					<label className="stack horizontal sm items-center">
						<input
							type="checkbox"
							ref={(el) => {
								if (el) el.indeterminate = true;
							}}
						/>
						<span>Indeterminate state</span>
					</label>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function RadioButtonSection() {
	const [selectedOption, setSelectedOption] = useState("option2");
	const [selectedSize, setSelectedSize] = useState("medium");
	const [chipValue, setChipValue] = useState("ALL");
	const [chipVertical, setChipVertical] = useState("A");

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Radio Group">
					<div className="stack sm">
						<label className="stack horizontal sm items-center">
							<input
								type="radio"
								name="options"
								value="option1"
								checked={selectedOption === "option1"}
								onChange={(e) => setSelectedOption(e.target.value)}
							/>
							<span>Option 1</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="radio"
								name="options"
								value="option2"
								checked={selectedOption === "option2"}
								onChange={(e) => setSelectedOption(e.target.value)}
							/>
							<span>Option 2</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="radio"
								name="options"
								value="option3"
								checked={selectedOption === "option3"}
								onChange={(e) => setSelectedOption(e.target.value)}
							/>
							<span>Option 3</span>
						</label>
					</div>
				</ComponentRow>

				<ComponentRow label="With Descriptions">
					<div className="stack sm">
						<label className="stack horizontal sm items-start">
							<input
								type="radio"
								name="size"
								value="small"
								checked={selectedSize === "small"}
								onChange={(e) => setSelectedSize(e.target.value)}
							/>
							<div className="stack xs">
								<span>Small</span>
								<span style={{ fontSize: "0.875rem", opacity: 0.7 }}>
									Compact size, suitable for limited space
								</span>
							</div>
						</label>
						<label className="stack horizontal sm items-start">
							<input
								type="radio"
								name="size"
								value="medium"
								checked={selectedSize === "medium"}
								onChange={(e) => setSelectedSize(e.target.value)}
							/>
							<div className="stack xs">
								<span>Medium</span>
								<span style={{ fontSize: "0.875rem", opacity: 0.7 }}>
									Default size, balanced for most use cases
								</span>
							</div>
						</label>
						<label className="stack horizontal sm items-start">
							<input
								type="radio"
								name="size"
								value="large"
								checked={selectedSize === "large"}
								onChange={(e) => setSelectedSize(e.target.value)}
							/>
							<div className="stack xs">
								<span>Large</span>
								<span style={{ fontSize: "0.875rem", opacity: 0.7 }}>
									Spacious size, best for emphasis
								</span>
							</div>
						</label>
					</div>
				</ComponentRow>

				<ComponentRow label="Disabled Options">
					<div className="stack sm">
						<label className="stack horizontal sm items-center">
							<input type="radio" name="disabled-group" value="enabled" />
							<span>Enabled option</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="radio"
								name="disabled-group"
								value="disabled"
								disabled
							/>
							<span>Disabled option</span>
						</label>
						<label className="stack horizontal sm items-center">
							<input
								type="radio"
								name="disabled-group"
								value="disabled-checked"
								disabled
								checked
							/>
							<span>Disabled and checked</span>
						</label>
					</div>
				</ComponentRow>

				<ComponentRow label="Chip Radio (Horizontal)">
					<SendouChipRadioGroup>
						{["ALL", "SZ", "TC", "RM", "CB"].map((val) => (
							<SendouChipRadio
								key={val}
								name="chip-demo"
								value={val}
								checked={chipValue === val}
								onChange={setChipValue}
							>
								{val}
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
				</ComponentRow>

				<ComponentRow label="Chip Radio (Vertical)">
					<SendouChipRadioGroup orientation="vertical">
						{["A", "B", "C"].map((val) => (
							<SendouChipRadio
								key={val}
								name="chip-vertical-demo"
								value={val}
								checked={chipVertical === val}
								onChange={setChipVertical}
							>
								{`Option ${val}`}
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function FieldsetSection() {
	const [favoriteColor, setFavoriteColor] = useState("");
	const [notifications, setNotifications] = useState({
		email: true,
		push: false,
		sms: false,
	});

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Fieldset">
					<fieldset style={{ padding: "1rem" }}>
						<legend>Personal Information</legend>
						<div className="stack sm">
							<div>
								<Label htmlFor="fieldset-name">Name</Label>
								<Input id="fieldset-name" placeholder="Enter your name" />
							</div>
							<div>
								<Label htmlFor="fieldset-email">Email</Label>
								<input
									id="fieldset-email"
									type="email"
									placeholder="Enter your email"
								/>
							</div>
						</div>
					</fieldset>
				</ComponentRow>

				<ComponentRow label="Radio Group in Fieldset">
					<fieldset style={{ padding: "1rem" }}>
						<legend>Favorite Color</legend>
						<div className="stack sm">
							<label className="stack horizontal sm items-center">
								<input
									type="radio"
									name="color"
									value="red"
									checked={favoriteColor === "red"}
									onChange={(e) => setFavoriteColor(e.target.value)}
								/>
								<span>Red</span>
							</label>
							<label className="stack horizontal sm items-center">
								<input
									type="radio"
									name="color"
									value="blue"
									checked={favoriteColor === "blue"}
									onChange={(e) => setFavoriteColor(e.target.value)}
								/>
								<span>Blue</span>
							</label>
							<label className="stack horizontal sm items-center">
								<input
									type="radio"
									name="color"
									value="green"
									checked={favoriteColor === "green"}
									onChange={(e) => setFavoriteColor(e.target.value)}
								/>
								<span>Green</span>
							</label>
						</div>
					</fieldset>
				</ComponentRow>

				<ComponentRow label="Checkbox Group in Fieldset">
					<fieldset style={{ padding: "1rem" }}>
						<legend>Notification Preferences</legend>
						<div className="stack sm">
							<label className="stack horizontal sm items-center">
								<input
									type="checkbox"
									checked={notifications.email}
									onChange={(e) =>
										setNotifications((prev) => ({
											...prev,
											email: e.target.checked,
										}))
									}
								/>
								<span>Email notifications</span>
							</label>
							<label className="stack horizontal sm items-center">
								<input
									type="checkbox"
									checked={notifications.push}
									onChange={(e) =>
										setNotifications((prev) => ({
											...prev,
											push: e.target.checked,
										}))
									}
								/>
								<span>Push notifications</span>
							</label>
							<label className="stack horizontal sm items-center">
								<input
									type="checkbox"
									checked={notifications.sms}
									onChange={(e) =>
										setNotifications((prev) => ({
											...prev,
											sms: e.target.checked,
										}))
									}
								/>
								<span>SMS notifications</span>
							</label>
						</div>
					</fieldset>
				</ComponentRow>

				<ComponentRow label="Disabled Fieldset">
					<fieldset disabled style={{ padding: "1rem" }}>
						<legend>Disabled Form</legend>
						<div className="stack sm">
							<div>
								<Label htmlFor="disabled-input">Input</Label>
								<Input id="disabled-input" placeholder="This is disabled" />
							</div>
							<label className="stack horizontal sm items-center">
								<input type="checkbox" />
								<span>Checkbox in disabled fieldset</span>
							</label>
							<SendouButton>Button in disabled fieldset</SendouButton>
						</div>
					</fieldset>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function DetailsSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Details">
					<details>
						<summary>Click to expand</summary>
						<p style={{ padding: "1rem 0" }}>
							This is the hidden content that appears when you expand the
							details element. It can contain any HTML content.
						</p>
					</details>
				</ComponentRow>

				<ComponentRow label="Open by Default">
					<details open>
						<summary>This is open by default</summary>
						<p style={{ padding: "1rem 0" }}>
							The details element can be open by default using the "open"
							attribute.
						</p>
					</details>
				</ComponentRow>

				<ComponentRow label="With Complex Content">
					<details>
						<summary>Advanced Settings</summary>
						<div className="stack sm" style={{ padding: "1rem 0" }}>
							<div>
								<Label htmlFor="setting1">Setting 1</Label>
								<Input id="setting1" placeholder="Enter value" />
							</div>
							<div>
								<Label htmlFor="setting2">Setting 2</Label>
								<SendouSelect
									items={SELECT_ITEMS}
									label="Choose option"
									placeholder="Select..."
								>
									{(item) => (
										<SendouSelectItem key={item.id} id={item.id}>
											{item.name}
										</SendouSelectItem>
									)}
								</SendouSelect>
							</div>
							<label className="stack horizontal sm items-center">
								<input type="checkbox" />
								<span>Enable advanced mode</span>
							</label>
						</div>
					</details>
				</ComponentRow>

				<ComponentRow label="Nested Details">
					<details>
						<summary>Section 1</summary>
						<div style={{ padding: "1rem 0" }}>
							<p>Content for section 1.</p>
							<details style={{ marginTop: "0.5rem" }}>
								<summary>Subsection 1.1</summary>
								<p style={{ padding: "0.5rem 0" }}>
									Nested content in subsection 1.1
								</p>
							</details>
							<details style={{ marginTop: "0.5rem" }}>
								<summary>Subsection 1.2</summary>
								<p style={{ padding: "0.5rem 0" }}>
									Nested content in subsection 1.2
								</p>
							</details>
						</div>
					</details>
				</ComponentRow>

				<ComponentRow label="Stacked Details">
					<div className="stack sm">
						<details>
							<summary>What is this component showcase?</summary>
							<p style={{ padding: "0.5rem 0" }}>
								This is a showcase of various HTML and custom components used in
								the application.
							</p>
						</details>
						<details>
							<summary>How do I use these components?</summary>
							<p style={{ padding: "0.5rem 0" }}>
								Each component has examples showing different variations and use
								cases.
							</p>
						</details>
						<details>
							<summary>Can I customize the styles?</summary>
							<p style={{ padding: "0.5rem 0" }}>
								Yes, most components support custom styling through CSS modules
								and className props.
							</p>
						</details>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function TabsSection() {
	return (
		<SendouSection>
			<div className="stack lg">
				<ComponentRow label="Basic Tabs">
					<SendouTabs>
						<SendouTabList>
							<SendouTab id="tab1">First Tab</SendouTab>
							<SendouTab id="tab2">Second Tab</SendouTab>
							<SendouTab id="tab3">Third Tab</SendouTab>
						</SendouTabList>
						<SendouTabPanel id="tab1">
							Content for the first tab.
						</SendouTabPanel>
						<SendouTabPanel id="tab2">
							Content for the second tab.
						</SendouTabPanel>
						<SendouTabPanel id="tab3">
							Content for the third tab.
						</SendouTabPanel>
					</SendouTabs>
				</ComponentRow>

				<ComponentRow label="With Icons">
					<SendouTabs>
						<SendouTabList>
							<SendouTab id="search" icon={<Search />}>
								Search
							</SendouTab>
							<SendouTab id="edit" icon={<SquarePen />}>
								Edit
							</SendouTab>
							<SendouTab id="check" icon={<Check />}>
								Review
							</SendouTab>
						</SendouTabList>
						<SendouTabPanel id="search">Search content here.</SendouTabPanel>
						<SendouTabPanel id="edit">Edit content here.</SendouTabPanel>
						<SendouTabPanel id="check">Review content here.</SendouTabPanel>
					</SendouTabs>
				</ComponentRow>

				<ComponentRow label="With Numbers">
					<SendouTabs>
						<SendouTabList>
							<SendouTab id="pending" number={5}>
								Pending
							</SendouTab>
							<SendouTab id="approved" number={12}>
								Approved
							</SendouTab>
							<SendouTab id="rejected" number={0}>
								Rejected
							</SendouTab>
						</SendouTabList>
						<SendouTabPanel id="pending">5 pending items.</SendouTabPanel>
						<SendouTabPanel id="approved">12 approved items.</SendouTabPanel>
						<SendouTabPanel id="rejected">No rejected items.</SendouTabPanel>
					</SendouTabs>
				</ComponentRow>

				<ComponentRow label="Full Width">
					<SendouTabs>
						<SendouTabList fullWidth>
							<SendouTab id="build1">Build 1</SendouTab>
							<SendouTab id="build2">Build 2</SendouTab>
							<SendouTab id="compare">Compare</SendouTab>
						</SendouTabList>
						<SendouTabPanel id="build1">Build 1 content.</SendouTabPanel>
						<SendouTabPanel id="build2">Build 2 content.</SendouTabPanel>
						<SendouTabPanel id="compare">Comparison content.</SendouTabPanel>
					</SendouTabs>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function DialogSection() {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="With Trigger">
					<SendouDialog
						trigger={<SendouButton>Open Dialog</SendouButton>}
						heading="Dialog Title"
					>
						<p>This is the content of the dialog.</p>
						<p>
							You can put any content here, including forms, lists, or other
							components.
						</p>
					</SendouDialog>
				</ComponentRow>

				<ComponentRow label="Controlled">
					<div className="stack horizontal sm">
						<SendouButton onClick={() => setIsOpen(true)}>
							Open Controlled Dialog
						</SendouButton>
						<SendouDialog
							isOpen={isOpen}
							onClose={() => setIsOpen(false)}
							heading="Controlled Dialog"
							showCloseButton
						>
							<p>This dialog is controlled via state.</p>
							<SendouButton onClick={() => setIsOpen(false)}>
								Close
							</SendouButton>
						</SendouDialog>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function PopoverSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Popover">
					<SendouPopover
						trigger={<SendouButton>Click for Popover</SendouButton>}
					>
						<p>This is popover content!</p>
					</SendouPopover>
				</ComponentRow>

				<ComponentRow label="Info Popover">
					<div className="stack horizontal sm items-center">
						<span>Some text with help</span>
						<InfoPopover>
							This is additional information shown in a popover.
						</InfoPopover>
					</div>
				</ComponentRow>

				<ComponentRow label="Tiny Info Popover">
					<div className="stack horizontal sm items-center">
						<span>Compact help icon</span>
						<InfoPopover tiny>Tiny popover with less padding.</InfoPopover>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function MenuSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Menu">
					<SendouMenu trigger={<SendouButton>Open Menu</SendouButton>}>
						<SendouMenuItem onAction={() => {}}>Menu Item 1</SendouMenuItem>
						<SendouMenuItem onAction={() => {}}>Menu Item 2</SendouMenuItem>
						<SendouMenuItem onAction={() => {}}>Menu Item 3</SendouMenuItem>
					</SendouMenu>
				</ComponentRow>

				<ComponentRow label="With Icons">
					<SendouMenu trigger={<SendouButton>Menu with Icons</SendouButton>}>
						<SendouMenuItem icon={<SquarePen />} onAction={() => {}}>
							Edit
						</SendouMenuItem>
						<SendouMenuItem icon={<Plus />} onAction={() => {}}>
							Add New
						</SendouMenuItem>
						<SendouMenuItem icon={<Trash />} onAction={() => {}}>
							Delete
						</SendouMenuItem>
					</SendouMenu>
				</ComponentRow>

				<ComponentRow label="With Active Item">
					<SendouMenu trigger={<SendouButton>Menu with Active</SendouButton>}>
						<SendouMenuItem isActive onAction={() => {}}>
							Active Item
						</SendouMenuItem>
						<SendouMenuItem onAction={() => {}}>Normal Item</SendouMenuItem>
						<SendouMenuItem onAction={() => {}}>Another Item</SendouMenuItem>
					</SendouMenu>
				</ComponentRow>

				<ComponentRow label="Scrolling Menu">
					<SendouMenu
						scrolling
						trigger={<SendouButton>Scrolling Menu</SendouButton>}
					>
						{Array.from({ length: 10 }, (_, i) => (
							<SendouMenuItem key={i} onAction={() => {}}>
								Item {i + 1}
							</SendouMenuItem>
						))}
					</SendouMenu>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const SHOWCASE_MODES = ["SZ", "TC", "RM", "CB"];
const SHOWCASE_STAGES = ["Scorch Gorge", "Eeltail Alley", "Hagglefish Market"];

function FilterBarSection() {
	const [mode, setMode] = useState<string | null>("SZ");
	const [stage, setStage] = useState<string | null>(null);

	return (
		<SendouSection>
			<FilterBar
				pills={[
					{
						key: "mode",
						name: "Mode",
						formattedValue: mode,
						onRemove: () => setMode(null),
						popover: (
							<SendouChipRadioGroup wrap>
								{SHOWCASE_MODES.map((value) => (
									<SendouChipRadio
										key={value}
										name="filter-bar-showcase-mode"
										value={value}
										checked={mode === value}
										onChange={setMode}
									>
										{value}
									</SendouChipRadio>
								))}
							</SendouChipRadioGroup>
						),
					},
					{
						key: "stage",
						name: "Stage",
						formattedValue: stage,
						onRemove: () => setStage(null),
						popover: (
							<SendouChipRadioGroup orientation="vertical">
								{SHOWCASE_STAGES.map((value) => (
									<SendouChipRadio
										key={value}
										name="filter-bar-showcase-stage"
										value={value}
										checked={stage === value}
										onChange={setStage}
									>
										{value}
									</SendouChipRadio>
								))}
							</SendouChipRadioGroup>
						),
					},
				]}
				actions={
					mode !== null || stage !== null ? (
						<SendouButton
							icon={<RotateCcw />}
							onClick={() => {
								setMode(null);
								setStage(null);
							}}
						>
							Reset
						</SendouButton>
					) : null
				}
			/>
		</SendouSection>
	);
}

function ToastSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Success Toast">
					<SendouButton
						variant="success"
						onClick={() =>
							toastQueue.add(
								{
									message: "Operation completed successfully!",
									variant: "success",
								},
								{ timeout: 5000 },
							)
						}
					>
						Show Success Toast
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Error Toast">
					<SendouButton
						variant="destructive"
						onClick={() =>
							toastQueue.add({
								message: "Something went wrong. Please try again.",
								variant: "error",
							})
						}
					>
						Show Error Toast
					</SendouButton>
				</ComponentRow>

				<ComponentRow label="Info Toast">
					<SendouButton
						onClick={() =>
							toastQueue.add(
								{
									message: "Here is some information for you.",
									variant: "info",
								},
								{ timeout: 5000 },
							)
						}
					>
						Show Info Toast
					</SendouButton>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function DividerSection() {
	return (
		<SendouSection>
			<div className="stack lg">
				<ComponentRow label="Basic Divider">
					<div className="stack sm" style={{ width: "100%" }}>
						<p>Content above</p>
						<Divider />
						<p>Content below</p>
					</div>
				</ComponentRow>

				<ComponentRow label="With Text">
					<div className="stack sm" style={{ width: "100%" }}>
						<p>Section 1</p>
						<Divider>OR</Divider>
						<p>Section 2</p>
					</div>
				</ComponentRow>

				<ComponentRow label="Small Text">
					<div className="stack sm" style={{ width: "100%" }}>
						<p>Above</p>
						<Divider smallText>small text divider</Divider>
						<p>Below</p>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function TableSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Table">
					<Table>
						<thead>
							<tr>
								<th>Name</th>
								<th>Role</th>
								<th>Status</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td>John Doe</td>
								<td>Developer</td>
								<td>Active</td>
							</tr>
							<tr>
								<td>Jane Smith</td>
								<td>Designer</td>
								<td>Active</td>
							</tr>
							<tr>
								<td>Bob Johnson</td>
								<td>Manager</td>
								<td>Inactive</td>
							</tr>
						</tbody>
					</Table>
				</ComponentRow>

				<ComponentRow label="Table with Actions">
					<Table>
						<thead>
							<tr>
								<th>Item</th>
								<th>Price</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td>Product A</td>
								<td>$19.99</td>
								<td>
									<div className="stack horizontal xs">
										<SendouButton size="miniscule" icon={<SquarePen />} />
										<SendouButton
											size="miniscule"
											variant="destructive"
											icon={<Trash />}
										/>
									</div>
								</td>
							</tr>
							<tr>
								<td>Product B</td>
								<td>$29.99</td>
								<td>
									<div className="stack horizontal xs">
										<SendouButton size="miniscule" icon={<SquarePen />} />
										<SendouButton
											size="miniscule"
											variant="destructive"
											icon={<Trash />}
										/>
									</div>
								</td>
							</tr>
						</tbody>
					</Table>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function PaginationSection() {
	const [currentPage, setCurrentPage] = useState(5);
	const pagesCount = 50;

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Pagination">
					<Pagination
						currentPage={currentPage}
						pagesCount={pagesCount}
						nextPage={() => setCurrentPage((p) => Math.min(p + 1, pagesCount))}
						previousPage={() => setCurrentPage((p) => Math.max(p - 1, 1))}
						setPage={setCurrentPage}
					/>
				</ComponentRow>

				<ComponentRow label="At First Page">
					<Pagination
						currentPage={1}
						pagesCount={5}
						nextPage={() => {}}
						previousPage={() => {}}
						setPage={() => {}}
					/>
				</ComponentRow>

				<ComponentRow label="At Last Page">
					<Pagination
						currentPage={5}
						pagesCount={5}
						nextPage={() => {}}
						previousPage={() => {}}
						setPage={() => {}}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function AvatarSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Size xxxs">
					<Avatar
						user={{ id: 1, avatar: null }}
						size="xxxs"
						alt="User avatar"
					/>
				</ComponentRow>

				<ComponentRow label="Size xxxsm">
					<Avatar
						user={{ id: 2, avatar: null }}
						size="xxxsm"
						alt="User avatar"
					/>
				</ComponentRow>

				<ComponentRow label="Size xxs">
					<Avatar user={{ id: 3, avatar: null }} size="xxs" alt="User avatar" />
				</ComponentRow>

				<ComponentRow label="Size xs">
					<Avatar user={{ id: 4, avatar: null }} size="xs" alt="User avatar" />
				</ComponentRow>

				<ComponentRow label="Size sm (default)">
					<Avatar user={{ id: 5, avatar: null }} size="sm" alt="User avatar" />
				</ComponentRow>

				<ComponentRow label="Size xsm">
					<Avatar user={{ id: 6, avatar: null }} size="xsm" alt="User avatar" />
				</ComponentRow>

				<ComponentRow label="Size md">
					<Avatar user={{ id: 7, avatar: null }} size="md" alt="User avatar" />
				</ComponentRow>

				<ComponentRow label="Size lg">
					<Avatar user={{ id: 8, avatar: null }} size="lg" alt="User avatar" />
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const USER_CARD_DATA = {
	id: 1,
	username: "Sendou",
	avatar: null,
	customUrl: "sendou",
	banner: { type: "STAGE", stageId: 5 },
	shortBio: "Very show bio goes here maybe max two lines that gets clamped.",
	pronouns: { subject: "he", object: "him" },
	isPlaceholder: false,
	customTheme: null,
	friendCode: "1234-1234-1234",
	freeAgentPostId: 1,
	stream: { platform: "TWITCH", url: "https://twitch.tv/sendou" },
	privateNote: {
		text: "Played with them, very friendly",
		sentiment: "POSITIVE",
		updatedAt: 1704067200,
	},
	stats: [
		{
			type: "XP",
			values: [
				{ isVerified: false, region: "JPN", points: 3123 },
				{ isVerified: true, region: "JPN", points: 2901 },
			],
		},
		{
			type: "SEASON",
			top: 59,
			value: {
				isPlus: true,
				name: "LEVIATHAN",
			},
		},
		{ type: "DIV", value: "1" },
		{ type: "PLUS", value: 1 },
	],
} satisfies UserCardData;

function UserCardSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Click the trigger">
					<UserCard data={USER_CARD_DATA}>Sendou</UserCard>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const RESULTS_GRAPHIC_IMG_ROOT =
	"https://sendou.nyc3.cdn.digitaloceanspaces.com";

const RESULTS_GRAPHIC_TEAMS: TournamentResultsGraphicTeam[] = [
	{
		placement: 1,
		name: "Besto Friendo",
		players: [
			{ name: "Yeti" },
			{ name: "まるお", countryCode: "JP" },
			{ name: "🪄", countryCode: "FR" },
			{ name: "Grey", countryCode: "FR" },
		],
		weapons: [40, 2070, 8010, 5030],
	},
	{
		placement: 2,
		name: "輝く",
		players: [
			{ name: "Ali", countryCode: "CA" },
			{ name: "w" },
			{ name: "へでる" },
			{ name: "メガチャーレム" },
		],
		weapons: [210, 40, 2010, 1120],
	},
	{
		placement: 3,
		name: "Small Bubbler",
		logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/pickup-logo-867qQb75XxqndbJDbJzk3-1774655417856.webp`,
		players: [
			{ name: "Omegα" },
			{ name: "shadowind", countryCode: "US" },
			{ name: "Max", countryCode: "US" },
			{ name: "y0shell", countryCode: "GB" },
		],
		weapons: [5010, 2030, 1010, 0],
	},
	{
		placement: 4,
		name: "For fun.",
		players: [
			{ name: "Len. 🕷", countryCode: "VN" },
			{ name: "Jovan", countryCode: "NG" },
			{ name: "swish", countryCode: "US" },
			{ name: "prosper", countryCode: "NG" },
		],
		weapons: [240, 5040, 1030, 2070],
	},
	{
		placement: 5,
		name: "It’s too much",
		logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/pickup-logo-1R_1LhuEk6jecMsRWwCl--1774679643780.webp`,
		players: [
			{ name: "Coolaceeeee  ^_^", countryCode: "JP" },
			{ name: "illusion" },
			{ name: "sunni" },
			{ name: "Chiva", countryCode: "MX" },
		],
		weapons: [1001, 220, 40, 2010],
	},
	{
		placement: 5,
		name: "ezmd",
		logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/Yu_tgElCa5D48CcyFPF3Y-1756077173431.webp`,
		players: [
			{ name: "Silver", countryCode: "FR" },
			{ name: "Devin", countryCode: "DE" },
			{ name: "kiki", countryCode: "IE" },
			{ name: "Reiyu", countryCode: "DO" },
		],
		weapons: [5011, 2000, 8020, 260],
	},
	{
		placement: 7,
		name: "healthy diet food groups",
		logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/OYhoGpd7lIRyyBawAfRx9-1673646086021.webp`,
		players: [
			{ name: "zyf", countryCode: "US" },
			{ name: "Blopwher", countryCode: "US" },
			{ name: "Stans", countryCode: "US" },
			{ name: "Miner", countryCode: "ET" },
		],
		weapons: [1100, 2040, 10, 5000],
	},
	{
		placement: 7,
		name: "WIT CHECK",
		players: [
			{ name: "Andre", countryCode: "TT" },
			{ name: "Isabel T.J.", countryCode: "ES" },
			{ name: "Chara", countryCode: "US" },
			{ name: "Basil", countryCode: "US" },
		],
		weapons: [200, 1020, 2060, 5020],
	},
];

function TournamentResultsGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Top 8 export image">
					<TournamentResultsGraphic
						tournamentId={3435}
						tournamentName="In The Zone 50"
						startTime={new Date(1774720800 * 1000)}
						tier={2}
						logoUrl={`${RESULTS_GRAPHIC_IMG_ROOT}/tournament-logo-itz.png`}
						organization={{
							name: "sendou.ink",
							avatarUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/dBYwiLjlhVBwW-oyyNJkC-1721997877357.webp`,
						}}
						teams={RESULTS_GRAPHIC_TEAMS}
						teamsCount={32}
						playersCount={130}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const RUN_GRAPHIC_SWISS = "Day 1 - Swiss";
const RUN_GRAPHIC_ALPHA = "Day 2 - Alpha Bracket";

const RUN_GRAPHIC_MATCHES: TournamentRunGraphicMatch[] = [
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[7], seed: 48 },
		ownScore: 2,
		opponentScore: 0,
		roundName: "Swiss 1",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[5], seed: 3 },
		ownScore: 2,
		opponentScore: 1,
		roundName: "Swiss 2",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[1], seed: 6 },
		ownScore: 1,
		opponentScore: 2,
		roundName: "Swiss 3",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[3], seed: 15 },
		ownScore: 2,
		opponentScore: 0,
		roundName: "Swiss 4",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[6], seed: 19 },
		ownScore: 2,
		opponentScore: 1,
		roundName: "Swiss 5",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[4], seed: 26 },
		ownScore: 2,
		opponentScore: 0,
		roundName: "Swiss 6",
		bracketName: RUN_GRAPHIC_SWISS,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[2], seed: 22 },
		ownScore: 2,
		opponentScore: 0,
		roundName: "WB Round 1",
		bracketName: RUN_GRAPHIC_ALPHA,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[5], seed: 3 },
		ownScore: 2,
		opponentScore: 1,
		roundName: "WB Round 2",
		bracketName: RUN_GRAPHIC_ALPHA,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[6], seed: 19 },
		ownScore: 2,
		opponentScore: 0,
		roundName: "WB Semis",
		bracketName: RUN_GRAPHIC_ALPHA,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[3], seed: 15 },
		ownScore: 2,
		opponentScore: 1,
		roundName: "WB Finals",
		bracketName: RUN_GRAPHIC_ALPHA,
	},
	{
		opponent: { ...RESULTS_GRAPHIC_TEAMS[1], seed: 6 },
		ownScore: 3,
		opponentScore: 1,
		roundName: "Grand Finals",
		bracketName: RUN_GRAPHIC_ALPHA,
	},
];

function TournamentRunGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Team run export image">
					<TournamentRunGraphic
						tournamentId={3938}
						tournamentTeamId={73362}
						tournamentName="Low Ink June 2026"
						startTime={new Date(1781974800 * 1000)}
						tier={5}
						logoUrl={`${RESULTS_GRAPHIC_IMG_ROOT}/tournament-logo-zWk5C1kvQtEWrd7d2c_KS-1735836299376.webp`}
						organization={{
							name: "Inkling Performance Labs",
							avatarUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/fZrToLQrkqV3UZkdgwp0Q-1722263644749.webp`,
						}}
						team={RESULTS_GRAPHIC_TEAMS[0]}
						seed={11}
						matches={RUN_GRAPHIC_MATCHES}
						teamsCount={74}
						playersCount={349}
						seriesWins={{
							totalCount: 4,
							first: {
								name: "Low Ink May 2023",
								startTime: new Date("2023-05-20T18:00:00Z"),
							},
							latest: {
								name: "Low Ink February 2026",
								startTime: new Date("2026-02-21T18:00:00Z"),
							},
						}}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const SEASON_SUMMARY_DAYS: Array<
	[date: string, sp: number, activity: SeasonActivity]
> = [
	["2026-03-02", 1875.2, "sq"],
	["2026-03-03", 1922.7, "sq"],
	["2026-03-06", 1898.4, "sq"],
	["2026-03-08", 1961.3, "tournament"],
	["2026-03-10", 2004.9, "sq"],
	["2026-03-12", 1987.1, "sq"],
	["2026-03-14", 2043.6, "sq"],
	["2026-03-17", 2071.2, "sq"],
	["2026-03-19", 2055.8, "sq"],
	["2026-03-22", 2102.4, "both"],
	["2026-03-25", 2138.9, "sq"],
	["2026-03-26", 2117.3, "sq"],
	["2026-03-29", 2164.0, "tournament"],
	["2026-04-02", 2189.5, "sq"],
	["2026-04-05", 2151.2, "tournament"],
	["2026-04-06", 2208.8, "sq"],
	["2026-04-09", 2247.3, "sq"],
	["2026-04-12", 2231.6, "both"],
	["2026-04-15", 2278.1, "sq"],
	["2026-04-16", 2296.4, "sq"],
	["2026-04-19", 2263.7, "tournament"],
	["2026-04-21", 2312.9, "sq"],
	["2026-04-24", 2340.2, "sq"],
	["2026-04-26", 2371.8, "both"],
	["2026-04-28", 2355.4, "sq"],
	["2026-05-01", 2389.7, "sq"],
	["2026-05-03", 2410.8, "tournament"],
	["2026-05-05", 2384.2, "sq"],
	["2026-05-08", 2401.5, "sq"],
	["2026-05-10", 2368.9, "both"],
	["2026-05-11", 2352.6, "sq"],
	["2026-05-14", 2377.3, "sq"],
	["2026-05-16", 2341.5, "sq"],
];

const SEASON_SUMMARY_BEST_SETS: SeasonSummaryGraphicBestSet[] = [
	{
		context: "SendouQ",
		ownScore: 4,
		opponentScore: 2,
		opponentSp: 2489.3,
		opponentPlayers: [
			{ name: "Yeti" },
			{ name: "まるお", countryCode: "JP" },
			{ name: "Silver", countryCode: "FR" },
			{ name: "Chara", countryCode: "US" },
		],
	},
	{
		context: "In The Zone 50",
		ownScore: 3,
		opponentScore: 2,
		opponentSp: 2451.0,
		opponentPlayers: [
			{ name: "zyf", countryCode: "US" },
			{ name: "Blopwher", countryCode: "US" },
			{ name: "Stans", countryCode: "US" },
			{ name: "Miner", countryCode: "ET" },
		],
	},
	{
		context: "SendouQ",
		ownScore: 4,
		opponentScore: 3,
		opponentSp: 2413.7,
		opponentPlayers: [
			{ name: "Andre", countryCode: "TT" },
			{ name: "Devin", countryCode: "DE" },
			{ name: "kiki", countryCode: "IE" },
			{ name: "Reiyu", countryCode: "DO" },
		],
	},
];

const SEASON_SUMMARY_STATS: SeasonSummaryGraphicStats = {
	tier: { name: "DIAMOND", isPlus: true },
	sp: 2341.5,
	setsWon: 41,
	setsLost: 18,
	mapsWon: 132,
	mapsLost: 77,
	longestWinStreak: 9,
	clutch: { won: 8, total: 12 },
	soloRank: 14,
	teamRank: {
		rank: 12,
		sp: 2502.4,
		mates: [
			{ name: "Grey", countryCode: "FR" },
			{ name: "sunni" },
			{ name: "Isabel T.J.", countryCode: "ES" },
		],
		team: {
			name: "Alliance Rogue",
			logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/Yu_tgElCa5D48CcyFPF3Y-1756077173431.webp`,
		},
	},
	topMates: [
		{
			player: { name: "Grey", countryCode: "FR" },
			userId: 2,
			setsCount: 23,
		},
		{
			player: { name: "sunni" },
			userId: 3,
			setsCount: 17,
		},
		{
			player: { name: "まるお", countryCode: "JP" },
			userId: 4,
			setsCount: 9,
		},
		{
			player: { name: "Chara", countryCode: "US" },
			userId: 5,
			setsCount: 8,
		},
		{
			player: { name: "Silver", countryCode: "FR" },
			userId: 6,
			setsCount: 6,
		},
		{ player: { name: "Yeti" }, userId: 7, setsCount: 4 },
	],
	bestStage: { stageId: 14, winratePercentage: 78 },
	peakSp: Math.max(...SEASON_SUMMARY_DAYS.map(([, sp]) => sp)),
	spProgression: SEASON_SUMMARY_DAYS.map(([date, sp]) => ({ date, sp })),
	activeDays: SEASON_SUMMARY_DAYS.map(([date, , activity]) => ({
		date,
		activity,
	})),
	bestSets: SEASON_SUMMARY_BEST_SETS,
	bestTournament: {
		name: "In The Zone 50",
		logoUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/tournament-logo-itz.png`,
		tier: 2,
		placement: 2,
		teamsCount: 32,
	},
	topWeapons: [
		{ weaponSplId: 40, usagePercentage: 46 },
		{ weaponSplId: 1001, usagePercentage: 31 },
		{ weaponSplId: 2070, usagePercentage: 12 },
	],
};

function SeasonSummaryGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Season summary export image">
					<SeasonSummaryGraphic
						user={{
							id: 1,
							name: "Sendou",
							customUrl: "sendou",
							countryCode: "FI",
							avatarUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/dBYwiLjlhVBwW-oyyNJkC-1721997877357.webp`,
						}}
						season={8}
						seasonDateRange={{
							starts: new Date("2026-03-02T17:00:00.000Z"),
							ends: new Date("2026-05-17T20:59:59.999Z"),
						}}
						stats={SEASON_SUMMARY_STATS}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const LFG_GRAPHIC_AUTHOR: LFGPostGraphicPost["author"] = {
	id: 1,
	username: "Sendou",
	avatar: null,
	country: "FI",
	weaponPool: [
		{ weaponSplId: 40, isFavorite: 1, isTenStar: 1 },
		{ weaponSplId: 2070, isFavorite: 1, isTenStar: 0 },
		{ weaponSplId: 8010, isFavorite: 0, isTenStar: 0 },
		{ weaponSplId: 5030, isFavorite: 0, isTenStar: 0 },
	],
};

const LFG_GRAPHIC_USER_POST: LFGPostGraphicPost = {
	id: 1234,
	type: "PLAYER_FOR_TEAM",
	text: "Looking for a competitive team aiming for top 8 in LUTI Div 1 next season. Available most evenings EU time, can also do late-night NA scrims on weekends.\n\nMain slayer with Splattershot Jr. as a flex pick. Comfortable calling if needed. DM me on Discord or reply here!",
	updatedAt: 1781974800,
	timezone: "Europe/Helsinki",
	languages: ["en", "de"],
	author: LFG_GRAPHIC_AUTHOR,
	team: null,
};

const LFG_GRAPHIC_TEAM_POST: LFGPostGraphicPost = {
	id: 1235,
	type: "TEAM_FOR_PLAYER",
	text: "Besto Friendo is looking for a 4th! We're a Div 2 team playing 3-4 scrims a week plus weekend tournaments. Ideal pick-up would be a backline or a flexible support player.",
	updatedAt: 1781974800,
	timezone: "America/New_York",
	languages: ["en"],
	author: LFG_GRAPHIC_AUTHOR,
	team: {
		name: "Besto Friendo",
		avatarUrl: `${RESULTS_GRAPHIC_IMG_ROOT}/fZrToLQrkqV3UZkdgwp0Q-1722263644749.webp`,
		members: [
			{ ...LFG_GRAPHIC_AUTHOR, id: 1, username: "Yeti", country: null },
			{
				...LFG_GRAPHIC_AUTHOR,
				id: 2,
				username: "まるお",
				country: "JP",
				weaponPool: [],
			},
			{
				...LFG_GRAPHIC_AUTHOR,
				id: 3,
				username: "Grey",
				country: "FR",
				weaponPool: [
					{ weaponSplId: 1120, isFavorite: 0, isTenStar: 0 },
					{ weaponSplId: 2010, isFavorite: 0, isTenStar: 0 },
				],
			},
		],
	},
};

function LFGPostGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Player post">
					<LFGPostGraphic post={LFG_GRAPHIC_USER_POST} />
				</ComponentRow>

				<ComponentRow label="Team post">
					<LFGPostGraphic post={LFG_GRAPHIC_TEAM_POST} />
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const COMP_GRAPHIC_WEAPON_IDS: MainWeaponId[] = [40, 220, 2070, 5010];

function CompGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="With title">
					<CompGraphic
						weaponIds={COMP_GRAPHIC_WEAPON_IDS}
						combos={DamageCombos.calculate(COMP_GRAPHIC_WEAPON_IDS)}
						title="Low Ink comp"
					/>
				</ComponentRow>

				<ComponentRow label="Without title">
					<CompGraphic
						weaponIds={COMP_GRAPHIC_WEAPON_IDS}
						combos={DamageCombos.calculate(COMP_GRAPHIC_WEAPON_IDS)}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const CHANGELOG_GRAPHIC_ENTRIES_SMALL: ChangelogGraphicEntry[] = [
	{
		navItems: ["plans"],
		type: "feature",
		headline: "Map planner plans persist across sessions",
	},
	{
		navItems: ["calendar", "scrims", "sendouq"],
		type: "feature",
		headline: "Chat read indicators sync across your devices",
	},
	{
		navItems: ["calendar"],
		type: "feature",
		headline: "Calendar scroll snapping on mobile",
	},
	{
		navItems: ["builds"],
		type: "bug",
		headline: "Fixed build filters resetting when navigating back",
	},
];

const CHANGELOG_GRAPHIC_ENTRIES_LARGE: ChangelogGraphicEntry[] = [
	{
		navItems: ["plans"],
		type: "feature",
		headline: "Map planner rework",
		bullets: [
			"Undo & redo support",
			"Plans persist across sessions",
			"New drawing tools including shapes and text",
			"Weapon images can be flipped",
		],
	},
	{
		navItems: ["calendar", "scrims", "sendouq"],
		type: "feature",
		headline: "Chat improvements",
		bullets: [
			"Stacked chat sidebar shows all your rooms",
			"Read indicators sync across your devices",
			"Ended chats collapse into an Inactive section",
		],
	},
	{
		navItems: ["calendar"],
		type: "feature",
		headline: "Calendar scroll snapping on mobile",
	},
	{
		navItems: ["leaderboards"],
		type: "feature",
		headline: "Team leaderboard now shows team logos",
	},
	{
		type: "feature",
		headline: "Faster page loads across the site",
	},
	{
		navItems: ["builds"],
		type: "bug",
		headline: "Fixed build filters resetting when navigating back",
	},
	{
		navItems: ["scrims", "sendouq"],
		type: "bug",
		headline: "Fixed chat messages sometimes arriving out of order",
	},
	{
		navItems: ["calendar"],
		type: "bug",
		headline: "Fixed event times showing in the wrong timezone",
	},
	{
		navItems: ["vods"],
		type: "feature",
		headline: "VoDs can be filtered by tournament",
	},
	{
		navItems: ["lfg"],
		type: "bug",
		headline: "Fixed expired LFG posts appearing in search results",
	},
];

function ChangelogGraphicSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Small update (4 entries)">
					<ChangelogGraphic
						date={new Date(2026, 7, 29)}
						entries={CHANGELOG_GRAPHIC_ENTRIES_SMALL}
					/>
				</ComponentRow>

				<ComponentRow label="Big update (10 entries)">
					<ChangelogGraphic
						date={new Date(2026, 7, 29)}
						entries={CHANGELOG_GRAPHIC_ENTRIES_LARGE}
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function FormMessageSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Error Message">
					<FormMessage type="error">
						This field is required. Please enter a value.
					</FormMessage>
				</ComponentRow>

				<ComponentRow label="Info Message">
					<FormMessage type="info">
						This is an informational message to help you.
					</FormMessage>
				</ComponentRow>

				<ComponentRow label="With Input">
					<div>
						<Label htmlFor="message-demo">Email</Label>
						<input id="message-demo" type="email" placeholder="Enter email" />
						<FormMessage type="error">
							Please enter a valid email address.
						</FormMessage>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function SubNavSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Primary SubNav">
					<SubNav>
						<SubNavLink to="#overview" controlled active>
							Overview
						</SubNavLink>
						<SubNavLink to="#details" controlled>
							Details
						</SubNavLink>
						<SubNavLink to="#settings" controlled>
							Settings
						</SubNavLink>
					</SubNav>
				</ComponentRow>

				<ComponentRow label="Secondary SubNav">
					<SubNav secondary>
						<SubNavLink to="#tab1" secondary controlled active>
							Tab 1
						</SubNavLink>
						<SubNavLink to="#tab2" secondary controlled>
							Tab 2
						</SubNavLink>
						<SubNavLink to="#tab3" secondary controlled>
							Tab 3
						</SubNavLink>
					</SubNav>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function DatePickerSection() {
	const [calendarValue, setCalendarValue] = useState(new Date(2024, 11, 27));
	const [datePickerValue, setDatePickerValue] = useState(
		new Date(2024, 11, 27),
	);

	const handleCalendarChange = (value: typeof calendarValue | null) => {
		if (value) setCalendarValue(value);
	};

	const handleDatePickerChange = (value: Date | null | undefined) => {
		if (value) setDatePickerValue(value);
	};

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Calendar">
					<SendouCalendar
						value={calendarValue}
						onChange={handleCalendarChange}
					/>
				</ComponentRow>

				<ComponentRow label="DatePicker">
					<SendouDatePicker
						granularity="day"
						aria-label="Select Date"
						value={datePickerValue}
						onChange={handleDatePickerChange}
					/>
				</ComponentRow>

				<ComponentRow label="DatetimeFormField with Bottom Text">
					<DatetimeFormField
						name="showcase-event-date"
						granularity="day"
						label="Event Date"
						required={false}
						value={datePickerValue}
						onChange={handleDatePickerChange}
						bottomText="Choose the date for your event"
					/>
				</ComponentRow>

				<ComponentRow label="DatetimeFormField Required">
					<DatetimeFormField
						name="showcase-required-date"
						granularity="day"
						label="Required Date"
						required
						value={datePickerValue}
						onChange={handleDatePickerChange}
					/>
				</ComponentRow>

				<ComponentRow label="DatetimeFormField with Error">
					<DatetimeFormField
						name="showcase-error-date"
						granularity="day"
						label="Date with error"
						required={false}
						value={datePickerValue}
						onChange={handleDatePickerChange}
						error="This field is required"
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function SplatoonImagesSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="WeaponImage (build)">
					<div className="stack horizontal sm">
						<WeaponImage weaponSplId={0} variant="build" size={48} />
						<WeaponImage weaponSplId={10} variant="build" size={48} />
						<WeaponImage weaponSplId={40} variant="build" size={48} />
						<WeaponImage weaponSplId={1000} variant="build" size={48} />
						<WeaponImage weaponSplId={2000} variant="build" size={48} />
					</div>
				</ComponentRow>

				<ComponentRow label="WeaponImage (badge)">
					<div className="stack horizontal sm">
						<WeaponImage weaponSplId={0} variant="badge" size={48} />
						<WeaponImage weaponSplId={10} variant="badge" size={48} />
						<WeaponImage weaponSplId={40} variant="badge" size={48} />
						<WeaponImage weaponSplId={1000} variant="badge" size={48} />
						<WeaponImage weaponSplId={2000} variant="badge" size={48} />
					</div>
				</ComponentRow>

				<ComponentRow label="WeaponImage (badge 5-star)">
					<div className="stack horizontal sm">
						<WeaponImage weaponSplId={0} variant="badge-5-star" size={48} />
						<WeaponImage weaponSplId={10} variant="badge-5-star" size={48} />
						<WeaponImage weaponSplId={40} variant="badge-5-star" size={48} />
					</div>
				</ComponentRow>

				<ComponentRow label="SubWeaponImage">
					<div className="stack horizontal sm">
						<SubWeaponImage subWeaponId={0} size={32} />
						<SubWeaponImage subWeaponId={1} size={32} />
						<SubWeaponImage subWeaponId={2} size={32} />
						<SubWeaponImage subWeaponId={3} size={32} />
						<SubWeaponImage subWeaponId={4} size={32} />
					</div>
				</ComponentRow>

				<ComponentRow label="SpecialWeaponImage">
					<div className="stack horizontal sm">
						<SpecialWeaponImage specialWeaponId={1} size={32} />
						<SpecialWeaponImage specialWeaponId={2} size={32} />
						<SpecialWeaponImage specialWeaponId={3} size={32} />
						<SpecialWeaponImage specialWeaponId={4} size={32} />
						<SpecialWeaponImage specialWeaponId={7} size={32} />
					</div>
				</ComponentRow>

				<ComponentRow label="ModeImage">
					<div className="stack horizontal sm">
						<ModeImage mode="TW" size={32} />
						<ModeImage mode="SZ" size={32} />
						<ModeImage mode="TC" size={32} />
						<ModeImage mode="RM" size={32} />
						<ModeImage mode="CB" size={32} />
					</div>
				</ComponentRow>

				<ComponentRow label="StageImage">
					<div className="stack horizontal sm">
						<StageImage stageId={0} width={120} />
						<StageImage stageId={1} width={120} />
						<StageImage stageId={2} width={120} />
					</div>
				</ComponentRow>

				<ComponentRow label="TierImage">
					<div className="stack horizontal sm items-end">
						<TierImage tier={{ name: "LEVIATHAN", isPlus: false }} width={80} />
						<TierImage tier={{ name: "DIAMOND", isPlus: true }} width={80} />
						<TierImage tier={{ name: "GOLD", isPlus: false }} width={80} />
						<TierImage tier={{ name: "SILVER", isPlus: false }} width={80} />
						<TierImage tier={{ name: "BRONZE", isPlus: false }} width={80} />
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function AbilitySection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Main Size">
					<div className="stack horizontal sm">
						<Ability ability="ISM" size="MAIN" />
						<Ability ability="ISS" size="MAIN" />
						<Ability ability="IRU" size="MAIN" />
						<Ability ability="SSU" size="MAIN" />
						<Ability ability="RSU" size="MAIN" />
					</div>
				</ComponentRow>

				<ComponentRow label="Sub Size">
					<div className="stack horizontal sm">
						<Ability ability="ISM" size="SUB" />
						<Ability ability="ISS" size="SUB" />
						<Ability ability="IRU" size="SUB" />
						<Ability ability="SSU" size="SUB" />
						<Ability ability="RSU" size="SUB" />
					</div>
				</ComponentRow>

				<ComponentRow label="Sub Tiny Size">
					<div className="stack horizontal sm">
						<Ability ability="ISM" size="SUBTINY" />
						<Ability ability="ISS" size="SUBTINY" />
						<Ability ability="IRU" size="SUBTINY" />
						<Ability ability="SSU" size="SUBTINY" />
						<Ability ability="RSU" size="SUBTINY" />
					</div>
				</ComponentRow>

				<ComponentRow label="Tiny Size">
					<div className="stack horizontal sm">
						<Ability ability="ISM" size="TINY" />
						<Ability ability="ISS" size="TINY" />
						<Ability ability="IRU" size="TINY" />
						<Ability ability="SSU" size="TINY" />
						<Ability ability="RSU" size="TINY" />
					</div>
				</ComponentRow>

				<ComponentRow label="Unknown Ability">
					<div className="stack horizontal sm">
						<Ability ability="UNKNOWN" size="TINY" />
						<Ability ability="UNKNOWN" size="SUB" />
						<Ability ability="UNKNOWN" size="MAIN" />
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function FlagSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Regular Size">
					<div className="stack horizontal sm">
						<Flag countryCode="US" />
						<Flag countryCode="JP" />
						<Flag countryCode="GB" />
						<Flag countryCode="DE" />
						<Flag countryCode="FR" />
						<Flag countryCode="KR" />
						<Flag countryCode="AU" />
						<Flag countryCode="BR" />
					</div>
				</ComponentRow>

				<ComponentRow label="Tiny Size">
					<div className="stack horizontal sm">
						<Flag countryCode="US" tiny />
						<Flag countryCode="JP" tiny />
						<Flag countryCode="GB" tiny />
						<Flag countryCode="DE" tiny />
						<Flag countryCode="FR" tiny />
						<Flag countryCode="KR" tiny />
						<Flag countryCode="AU" tiny />
						<Flag countryCode="BR" tiny />
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function PlacementSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Top 3 (with icons)">
					<div className="stack horizontal md items-center">
						<Placement placement={1} />
						<Placement placement={2} />
						<Placement placement={3} />
					</div>
				</ComponentRow>

				<ComponentRow label="Other Placements">
					<div className="stack horizontal md items-center">
						<Placement placement={5} />
						<Placement placement={10} />
						<Placement placement={100} />
					</div>
				</ComponentRow>

				<ComponentRow label="Text Only">
					<div className="stack horizontal md items-center">
						<Placement placement={1} textOnly />
						<Placement placement={2} textOnly />
						<Placement placement={3} textOnly />
					</div>
				</ComponentRow>

				<ComponentRow label="Different Sizes">
					<div className="stack horizontal md items-center">
						<Placement placement={1} size={16} />
						<Placement placement={1} size={24} />
						<Placement placement={1} size={32} />
						<Placement placement={1} size={48} />
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function BadgeSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Basic Badge">
					<div className="stack horizontal sm">
						<Badge
							badge={{
								displayName: "Example Badge",
								code: "sundae",
								hue: null,
							}}
							isAnimated={false}
							size={64}
						/>
					</div>
				</ComponentRow>

				<ComponentRow label="With Hue Rotation">
					<div className="stack horizontal sm">
						<Badge
							badge={{ displayName: "Badge 0°", code: "sundae", hue: 0 }}
							isAnimated={false}
							size={48}
						/>
						<Badge
							badge={{ displayName: "Badge 90°", code: "sundae", hue: 90 }}
							isAnimated={false}
							size={48}
						/>
						<Badge
							badge={{ displayName: "Badge 180°", code: "sundae", hue: 180 }}
							isAnimated={false}
							size={48}
						/>
						<Badge
							badge={{ displayName: "Badge 270°", code: "sundae", hue: 270 }}
							isAnimated={false}
							size={48}
						/>
					</div>
				</ComponentRow>

				<ComponentRow label="Different Sizes">
					<div className="stack horizontal sm items-end">
						<Badge
							badge={{ displayName: "Small", code: "sundae", hue: null }}
							isAnimated={false}
							size={32}
						/>
						<Badge
							badge={{ displayName: "Medium", code: "sundae", hue: null }}
							isAnimated={false}
							size={48}
						/>
						<Badge
							badge={{ displayName: "Large", code: "sundae", hue: null }}
							isAnimated={false}
							size={64}
						/>
						<Badge
							badge={{ displayName: "XL", code: "sundae", hue: null }}
							isAnimated={false}
							size={96}
						/>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function TrophySection() {
	return (
		<SendouSection>
			<TrophyContextProvider>
				<div className="stack md">
					<ComponentRow label="Interactive (drag to rotate)">
						<Trophy model={EXAMPLE_TROPHY_MODEL} />
					</ComponentRow>

					<ComponentRow label="Preview (static)">
						<Trophy model={EXAMPLE_TROPHY_MODEL} preview />
					</ComponentRow>

					<ComponentRow label="With Tier">
						<div className="stack horizontal sm flex-wrap">
							{([1, 4, 9] as const).map((tier) => (
								<Trophy
									key={tier}
									model={EXAMPLE_TROPHY_MODEL}
									tier={tier}
									preview
								/>
							))}
						</div>
					</ComponentRow>

					<ComponentRow label="Tentative Tier">
						<Trophy model={EXAMPLE_TROPHY_MODEL} tentativeTier={2} preview />
					</ComponentRow>
				</div>
			</TrophyContextProvider>
		</SendouSection>
	);
}

function TierPillSection() {
	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="All Tiers">
					<div className="stack horizontal sm flex-wrap">
						{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((tier) => (
							<TierPill key={tier} tier={tier} />
						))}
					</div>
				</ComponentRow>

				<ComponentRow label="Tentative">
					<div className="stack horizontal sm flex-wrap">
						{[1, 4, 9].map((tier) => (
							<TierPill key={tier} tier={tier} isTentative />
						))}
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function GameSelectSection() {
	const [selectedWeapon, setSelectedWeapon] = useState<MainWeaponId | null>(
		null,
	);
	const [selectedStage, setSelectedStage] = useState<StageId | null>(null);

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="WeaponSelect">
					<WeaponSelect
						label="Select Weapon"
						value={selectedWeapon}
						onChange={setSelectedWeapon}
						clearable
					/>
				</ComponentRow>

				<ComponentRow label="StageSelect">
					<StageSelect
						label="Select Stage"
						value={selectedStage}
						onChange={setSelectedStage}
						clearable
					/>
				</ComponentRow>

				<ComponentRow label="WeaponSelect Required">
					<WeaponSelect label="Required Weapon" isRequired />
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

const DYNAMIC_SELECT_OPTIONS = [
	{ value: "1", label: "Tournament A" },
	{ value: "2", label: "Tournament B" },
	{ value: "3", label: "Tournament C" },
];

function FormFieldsSection() {
	return (
		<SendouSection>
			<p className="mb-4" style={{ fontSize: "var(--font-sm)", opacity: 0.8 }}>
				Schema-based form fields using SendouForm. Each field type is defined
				with valibot schemas that generate both UI and validation.
			</p>

			<SendouForm
				schema={formFieldsShowcaseSchema}
				mode="autoSubmit"
				className="w-full"
			>
				{({ FormField }) => (
					<div className="stack lg">
						<Divider smallText>Text Fields</Divider>

						<ComponentRow label="textField">
							<FormField name="requiredText" />
						</ComponentRow>

						<ComponentRow label="textFieldOptional">
							<FormField name="optionalText" />
						</ComponentRow>

						<ComponentRow label="numberFieldOptional">
							<FormField name="optionalNumber" />
						</ComponentRow>

						<Divider smallText>Text Areas</Divider>

						<ComponentRow label="textArea">
							<FormField name="requiredTextArea" />
						</ComponentRow>

						<ComponentRow label="textAreaOptional">
							<FormField name="optionalTextArea" />
						</ComponentRow>

						<Divider smallText>Toggle (Switch)</Divider>

						<ComponentRow label="toggle">
							<div className="stack sm">
								<FormField name="isPublic" />
								<FormField name="enableNotifications" />
							</div>
						</ComponentRow>

						<Divider smallText>Select Fields</Divider>

						<ComponentRow label="select (required)">
							<FormField name="requiredSelect" />
						</ComponentRow>

						<ComponentRow label="selectOptional (clearable)">
							<FormField name="optionalSelect" />
						</ComponentRow>

						<ComponentRow label="selectDynamicOptional">
							<FormField
								name="dynamicSelect"
								options={DYNAMIC_SELECT_OPTIONS}
							/>
						</ComponentRow>

						<ComponentRow label="dualSelectOptional">
							<FormField name="divisionRange" />
						</ComponentRow>

						<Divider smallText>Radio & Checkbox Groups</Divider>

						<ComponentRow label="radioGroup">
							<FormField name="matchType" />
						</ComponentRow>

						<ComponentRow label="checkboxGroup">
							<FormField name="selectedModes" />
						</ComponentRow>

						<Divider smallText>Date & Time</Divider>

						<ComponentRow label="datetime">
							<FormField name="requiredDatetime" />
						</ComponentRow>

						<ComponentRow label="datetimeOptional">
							<FormField name="optionalDatetime" />
						</ComponentRow>

						<ComponentRow label="dayMonthYear">
							<FormField name="birthDate" />
						</ComponentRow>

						<ComponentRow label="timeRangeOptional">
							<FormField name="availableTime" />
						</ComponentRow>

						<Divider smallText>Game-specific Fields</Divider>

						<ComponentRow label="weaponPool">
							<FormField name="weapons" />
						</ComponentRow>

						<ComponentRow label="stageSelect">
							<FormField name="stage" />
						</ComponentRow>

						<ComponentRow label="weaponSelectOptional">
							<FormField name="weapon" />
						</ComponentRow>

						<ComponentRow label="userSearchOptional">
							<FormField name="user" />
						</ComponentRow>

						<Divider smallText>Image Fields</Divider>

						<ComponentRow label="image (logo, default)">
							<FormField name="logo" />
						</ComponentRow>

						<ComponentRow label="image (thick-banner)">
							<FormField name="banner" />
						</ComponentRow>

						<Divider smallText>Custom Field</Divider>

						<ComponentRow label="customField">
							<FormField name="customValue">
								{(props: CustomFieldRenderProps) => (
									<div className="stack sm">
										<Label htmlFor="custom-input">Custom Field</Label>
										<Input
											id="custom-input"
											value={(props.value as string) ?? ""}
											onChange={(e) => props.onChange(e.target.value)}
											aria-invalid={Boolean(props.error)}
										/>
										{props.error ? (
											<FormMessage type="error">{props.error}</FormMessage>
										) : null}
									</div>
								)}
							</FormField>
						</ComponentRow>
					</div>
				)}
			</SendouForm>
		</SendouSection>
	);
}

const SCHEDULE_EXAMPLE_WEEK: AvailabilityEditorWeek = [
	{ date: "2026-08-24", ranges: [{ start: 18 * 60, end: 22 * 60 }], note: "" },
	{ date: "2026-08-25", ranges: [], note: "" },
	{
		date: "2026-08-26",
		ranges: [{ start: 19 * 60, end: 23 * 60 }],
		note: "Have to stop earlier, work trip next morning",
	},
	{ date: "2026-08-27", ranges: [{ start: 18 * 60, end: 22 * 60 }], note: "" },
	{ date: "2026-08-28", ranges: [], note: "" },
	{ date: "2026-08-29", ranges: [{ start: 12 * 60, end: 26 * 60 }], note: "" },
	{ date: "2026-08-30", ranges: [{ start: 18 * 60, end: 22 * 60 }], note: "" },
];

const SCHEDULE_EXAMPLE_COMMITMENTS: Array<EditorCommitment> = [
	{
		date: "2026-08-26",
		range: { start: 20 * 60, end: 21 * 60 + 30 },
		name: "VoD review vs. FTWin",
	},
	{
		date: "2026-08-30",
		range: { start: 12 * 60, end: 18 * 60 },
		name: "In The Zone 42",
	},
];

function ScheduleSection() {
	const [week, setWeek] = useState(SCHEDULE_EXAMPLE_WEEK);
	const rangeCount = week.reduce((acc, day) => acc + day.ranges.length, 0);

	return (
		<SendouSection>
			<div className="stack md">
				<div className="stack sm">
					<div className={styles.componentLabel}>Week availability editor</div>
					<WeekAvailabilityEditor
						value={week}
						onChange={setWeek}
						commitments={SCHEDULE_EXAMPLE_COMMITMENTS}
					/>
					<div className="stack horizontal sm">
						<SendouButton
							variant="outlined"
							size="small"
							onClick={() => setWeek(SCHEDULE_EXAMPLE_WEEK)}
						>
							Reset
						</SendouButton>
						<SendouButton
							size="small"
							onClick={() =>
								toastQueue.add(
									{
										message: `Saved week with ${rangeCount} time ranges`,
										variant: "success",
									},
									{ timeout: 5000 },
								)
							}
						>
							Save week
						</SendouButton>
					</div>
				</div>

				<ComponentRow label="Narrow container (mobile layout, shares state with the editor above)">
					<div className={styles.scheduleNarrow}>
						<WeekAvailabilityEditor
							value={week}
							onChange={setWeek}
							commitments={SCHEDULE_EXAMPLE_COMMITMENTS}
						/>
					</div>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

// Paddling Pool 51's logo from the dev seed; only resolves in dev
const SEED_TOURNAMENT_LOGO_URL =
	"http://127.0.0.1:9000/sendou/paddling-pool.png";

const SEED_TOURNAMENT = {
	tournamentName: "Paddling Pool 51",
	logoUrl: SEED_TOURNAMENT_LOGO_URL,
};

const GLOBAL_STATUS_EXAMPLES: Array<{
	id: string;
	name: string;
	status: GlobalStatus;
}> = [
	{
		id: "sq-preparing",
		name: "Preparing",
		status: {
			state: "SQ_PREPARING",
			url: SENDOUQ_PREPARING_PAGE,
			groupSize: { members: 2, max: 4 },
		},
	},
	{
		id: "sq-queued-likes-seen",
		name: "In queue (likes seen)",
		status: {
			state: "SQ_QUEUED",
			url: SENDOUQ_LOOKING_PAGE,
			count: 3,
			groupSize: { members: 2, max: 4 },
		},
	},
	{
		id: "sq-queued-new-likes",
		name: "In queue (new likes)",
		status: {
			state: "SQ_QUEUED",
			url: SENDOUQ_LOOKING_PAGE,
			count: 5,
			countNeedsAction: true,
			groupSize: { members: 3, max: 4 },
		},
	},
	{
		id: "sq-expired",
		name: "Group inactive",
		status: { state: "SQ_EXPIRED", url: SENDOUQ_LOOKING_PAGE },
	},
	{
		id: "sq-ready-check",
		name: "Ready check",
		status: { state: "SQ_READY_CHECK", url: SENDOUQ_LOOKING_PAGE },
	},
	{
		id: "sq-match",
		name: "In match",
		status: {
			state: "SQ_MATCH",
			url: sendouQMatchPage(123),
			sqMatchId: 123,
			gameNumber: 3,
		},
	},
	{
		id: "to-checkin",
		name: "Tournament check-in",
		status: {
			state: "TO_CHECKIN",
			url: tournamentPage(1),
			checkInClosesAt: Date.now() + 12 * 60 * 1000,
			...SEED_TOURNAMENT,
		},
	},
	{
		id: "to-waiting-for-match",
		name: "Tournament waiting",
		status: {
			state: "TO_WAITING_FOR_MATCH",
			url: tournamentPage(1),
			roundName: "Winners Round 3",
			...SEED_TOURNAMENT,
		},
	},
	{
		id: "to-waiting-for-cast",
		name: "Tournament waiting for cast",
		status: {
			state: "TO_WAITING_FOR_CAST",
			url: tournamentPage(1),
			roundName: "Grand Finals",
			...SEED_TOURNAMENT,
		},
	},
	{
		id: "to-waiting-for-station",
		name: "Tournament waiting for a station",
		status: {
			state: "TO_WAITING_FOR_STATION",
			url: tournamentPage(1),
			roundName: "Winners Round 2",
			eta: {
				earliest: Date.now() + 15 * 60 * 1000,
				latest: Date.now() + 25 * 60 * 1000,
			},
			...SEED_TOURNAMENT,
		},
	},
	{
		id: "to-waiting-for-bracket",
		name: "Tournament waiting for a follow-up bracket",
		status: {
			state: "TO_WAITING_FOR_BRACKET",
			url: tournamentPage(1),
			bracketName: "Top cut",
			bracketStartsAt: Date.now() + 2 * 60 * 60 * 1000,
			...SEED_TOURNAMENT,
		},
	},
	{
		id: "to-match",
		name: "Tournament match",
		status: {
			state: "TO_MATCH",
			url: tournamentPage(1),
			roundName: "Winners Round 3",
			...SEED_TOURNAMENT,
		},
	},
];

const MOCK_VOICE_USERS = [
	{ id: 274, username: "Sendou", isLocal: true },
	{ id: 2, username: "hfcRed", speaking: true },
	{ id: 3, username: "julu", muted: true },
	{ id: 4, username: "Xol", muted: true },
];

const VOICE_EXAMPLES: Array<{
	id: VoiceActivityState["status"];
	name: string;
}> = [
	{ id: "AVAILABLE", name: "Available to join" },
	{ id: "JOINING", name: "Connecting" },
	{ id: "CONNECTED", name: "Connected" },
	{ id: "RECONNECTING", name: "Reconnecting" },
	{ id: "FAILED", name: "Failed" },
	{ id: "DISCONNECTED", name: "Disconnected" },
];

const SCANNER_EXAMPLES = [
	{ id: "idle", name: "Idle" },
	{ id: "starting", name: "Starting" },
	{ id: "capturing", name: "Capturing" },
	{ id: "inGame", name: "In game" },
	{ id: "uploading", name: "Uploading" },
	{ id: "error", name: "Error" },
] as const;

type ScannerExampleId = (typeof SCANNER_EXAMPLES)[number]["id"];

function HeaderActivitiesSection() {
	const [status, setStatus] = useState<GlobalStatus | null>(null);
	const voiceOverride = useVoiceActivityOverride();
	const [scannerExample, setScannerExample] = useState<
		ScannerExampleId | "none"
	>("none");

	const selectedStatusId =
		GLOBAL_STATUS_EXAMPLES.find((example) => example.status === status)?.id ??
		"none";
	const selectedVoiceId = voiceOverride?.status ?? "none";

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Activities (shown next to the search & add new buttons in the header)">
					<div className="stack horizontal sm">
						<GlobalStatusPreviewProvider status={status}>
							<StatusActivity />
						</GlobalStatusPreviewProvider>
						<VoiceActivity />
						<ScannerActivity />
					</div>
				</ComponentRow>
				<ComponentRow label="SendouQ / tournament">
					<SendouChipRadioGroup wrap>
						{[{ id: "none", name: "None" }, ...GLOBAL_STATUS_EXAMPLES].map(
							(example) => (
								<SendouChipRadio
									key={example.id}
									name="header-status"
									value={example.id}
									checked={selectedStatusId === example.id}
									onChange={() =>
										setStatus(
											GLOBAL_STATUS_EXAMPLES.find(
												(candidate) => candidate.id === example.id,
											)?.status ?? null,
										)
									}
								>
									{example.name}
								</SendouChipRadio>
							),
						)}
					</SendouChipRadioGroup>
				</ComponentRow>
				<ComponentRow label="Voice">
					<div className="stack sm">
						<SendouChipRadioGroup wrap>
							{[{ id: "none", name: "None" }, ...VOICE_EXAMPLES].map(
								(example) => (
									<SendouChipRadio
										key={example.id}
										name="header-voice"
										value={example.id}
										checked={selectedVoiceId === example.id}
										onChange={() =>
											setVoiceActivityOverride(
												example.id === "none"
													? null
													: mockVoiceActivity(
															example.id as VoiceActivityState["status"],
															voiceOverride?.inputMode ?? "OPEN_MIC",
														),
											)
										}
									>
										{example.name}
									</SendouChipRadio>
								),
							)}
						</SendouChipRadioGroup>
						<SendouSwitch
							size="small"
							isDisabled={!voiceOverride}
							isSelected={voiceOverride?.inputMode === "PUSH_TO_TALK"}
							onChange={(pushToTalk) => {
								if (!voiceOverride) return;
								setVoiceActivityOverride(
									mockVoiceActivity(
										voiceOverride.status,
										pushToTalk ? "PUSH_TO_TALK" : "OPEN_MIC",
									),
								);
							}}
						>
							Push to talk
						</SendouSwitch>
					</div>
				</ComponentRow>
				<ComponentRow label="Scanner">
					<SendouChipRadioGroup wrap>
						{[{ id: "none", name: "None" } as const, ...SCANNER_EXAMPLES].map(
							(example) => (
								<SendouChipRadio
									key={example.id}
									name="header-scanner"
									value={example.id}
									checked={scannerExample === example.id}
									onChange={() => {
										setScannerExample(example.id);
										setScannerActivityOverride(
											example.id === "none"
												? null
												: mockScannerActivity(example.id),
										);
									}}
								>
									{example.name}
								</SendouChipRadio>
							),
						)}
					</SendouChipRadioGroup>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}

function mockVoiceActivity(
	status: VoiceActivityState["status"],
	inputMode: VoiceActivityState["inputMode"],
): VoiceActivityState {
	const isConnected = status === "CONNECTED";
	const micEnabled = inputMode === "OPEN_MIC";

	return {
		status,
		roomId: 1,
		roomType: "SQ_MATCH",
		roomTitle: "Match #12345",
		participants: MOCK_VOICE_USERS.filter(
			(user) => status !== "AVAILABLE" || !user.isLocal,
		).map((user) => ({
			key: String(user.id),
			userId: user.id,
			user: {
				id: user.id,
				username: user.username,
				customUrl: null,
				avatar: null,
			},
			isLocal: Boolean(user.isLocal),
			speaking: isConnected && Boolean(user.speaking),
			muted: user.isLocal ? !micEnabled : Boolean(user.muted),
			deafened: false,
			volume: 1,
		})),
		micEnabled,
		deafened: false,
		inputMode,
		errorKind: null,
		canKick: true,
		latencyMs: isConnected ? 32 : null,
	};
}

function mockScannerActivity(id: ScannerExampleId): ScannerActivityState {
	const isRunning = id === "capturing" || id === "inGame" || id === "uploading";

	return {
		status:
			id === "idle" || id === "starting" || id === "error"
				? id
				: ("running" as const),
		error:
			id === "error"
				? "The capture source was disconnected — check the capture card or OBS Virtual Camera and start the capture again"
				: null,
		since: isRunning ? Date.now() - (60 * 60 + 23 * 60 + 45) * 1000 : null,
		sourceName: id === "idle" ? null : "Elgato HD60 X",
		stream: isRunning ? mockCaptureStream() : null,
		game: id === "inGame" ? { mode: "SZ", stageId: 10, score: [42, 67] } : null,
		uploadingCount: id === "uploading" ? 1 : 0,
		stats: isRunning
			? { games: 5, uploaded: id === "uploading" ? 4 : 5, clips: 12 }
			: null,
		broadcast:
			id === "inGame"
				? {
						tournamentId: 1,
						slug: "sendouink",
						error: "Couldn't tell the broadcast the game started (HTTP 403)",
					}
				: null,
	};
}

/** A still picture as a stream, standing in for a capture card's preview. */
function mockCaptureStream() {
	const canvas = document.createElement("canvas");
	canvas.width = 1280;
	canvas.height = 720;
	const stream = canvas.captureStream(1);
	const context = canvas.getContext("2d");
	if (!context) return stream;

	const gradient = context.createLinearGradient(0, 0, 1280, 720);
	gradient.addColorStop(0, "#5b2de0");
	gradient.addColorStop(1, "#d6f022");
	context.fillStyle = gradient;
	context.fillRect(0, 0, 1280, 720);
	context.fillStyle = "white";
	context.font = "bold 72px sans-serif";
	context.fillText("Capture preview", 380, 380);

	return stream;
}

function MiscSection() {
	const [rangeValue, setRangeValue] = useState(50);
	const [colorValue, setColorValue] = useState("#3b82f6");

	return (
		<SendouSection>
			<div className="stack md">
				<ComponentRow label="Section Component">
					<SendouSection
						title="Section Title"
						icon={Search}
						action={
							<SendouButton size="small" variant="minimal">
								Show all
							</SendouButton>
						}
					>
						<p>This is content inside a Section component.</p>
						<p>It provides consistent styling for content blocks.</p>
					</SendouSection>
				</ComponentRow>

				<ComponentRow label="Progress Bar">
					<div className="stack sm" style={{ width: "100%" }}>
						<progress value={70} max={100} style={{ width: "100%" }} />
						<progress value={30} max={100} style={{ width: "100%" }} />
					</div>
				</ComponentRow>

				<ComponentRow label="Range Slider">
					<div className="stack sm" style={{ width: "100%" }}>
						<label className="stack horizontal sm items-center">
							<span>Volume: {rangeValue}</span>
						</label>
						<input
							type="range"
							min={0}
							max={100}
							value={rangeValue}
							onChange={(e) => setRangeValue(Number(e.target.value))}
							style={{ width: "100%" }}
						/>
					</div>
				</ComponentRow>

				<ComponentRow label="Color Picker">
					<div className="stack horizontal sm items-center">
						<input
							type="color"
							value={colorValue}
							onChange={(e) => setColorValue(e.target.value)}
						/>
						<span>{colorValue}</span>
					</div>
				</ComponentRow>

				<ComponentRow label="File Input">
					<input type="file" />
				</ComponentRow>

				<ComponentRow label="Multiple File Input">
					<input type="file" multiple />
				</ComponentRow>

				<ComponentRow label="File Input (Accept Images)">
					<input type="file" accept="image/*" />
				</ComponentRow>

				<ComponentRow label="Time Input">
					<input type="time" />
				</ComponentRow>

				<ComponentRow label="Datetime-local Input">
					<input type="datetime-local" />
				</ComponentRow>

				<ComponentRow label="Week Input">
					<input type="week" />
				</ComponentRow>

				<ComponentRow label="Month Input">
					<input type="month" />
				</ComponentRow>

				<ComponentRow label="Email Input">
					<input type="email" placeholder="email@example.com" />
				</ComponentRow>

				<ComponentRow label="URL Input">
					<input type="url" placeholder="https://example.com" />
				</ComponentRow>

				<ComponentRow label="Tel Input">
					<input type="tel" placeholder="+1 (555) 123-4567" />
				</ComponentRow>

				<ComponentRow label="Search Input">
					<input type="search" placeholder="Search..." />
				</ComponentRow>

				<ComponentRow label="Password Input">
					<input type="password" placeholder="Enter password" />
				</ComponentRow>

				<ComponentRow label="HTML Select">
					<select>
						{SELECT_ITEMS.map((item) => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				</ComponentRow>

				<ComponentRow label="HTML Tags">
					<div className="stack sm">
						<div>
							<strong>Bold text</strong>
						</div>
						<div>
							<em>Italic text</em>
						</div>
						<div>
							<mark>Highlighted text</mark>
						</div>
						<div>
							<del>Deleted text</del>
						</div>
						<div>
							<ins>Inserted text</ins>
						</div>
						<div>
							<code>Inline code</code>
						</div>
						<div>
							<kbd>Keyboard input</kbd>
						</div>
						<div>
							<samp>Sample output</samp>
						</div>
						<div>
							<var>Variable</var>
						</div>
						<div>
							<small>Small text</small>
						</div>
						<div>
							H<sub>2</sub>O (subscript)
						</div>
						<div>
							E = mc<sup>2</sup> (superscript)
						</div>
						<div>
							<abbr title="HyperText Markup Language">HTML</abbr> (abbreviation)
						</div>
					</div>
				</ComponentRow>

				<ComponentRow label="Lists">
					<div className="stack md">
						<div>
							<strong>Unordered List:</strong>
							<ul>
								<li>Item 1</li>
								<li>Item 2</li>
								<li>
									Item 3
									<ul>
										<li>Nested item 1</li>
										<li>Nested item 2</li>
									</ul>
								</li>
							</ul>
						</div>
						<div>
							<strong>Ordered List:</strong>
							<ol>
								<li>First item</li>
								<li>Second item</li>
								<li>Third item</li>
							</ol>
						</div>
						<div>
							<strong>Description List:</strong>
							<dl>
								<dt>Term 1</dt>
								<dd>Definition for term 1</dd>
								<dt>Term 2</dt>
								<dd>Definition for term 2</dd>
							</dl>
						</div>
					</div>
				</ComponentRow>

				<ComponentRow label="Blockquote">
					<blockquote style={{ paddingLeft: "1rem" }}>
						<p>
							This is a blockquote. It's used to represent content quoted from
							another source.
						</p>
						<footer>— Author Name</footer>
					</blockquote>
				</ComponentRow>

				<ComponentRow label="Preformatted Text">
					<pre
						style={{
							padding: "1rem",
							overflow: "auto",
						}}
					>
						<code>
							{`function example() {
  const greeting = "Hello, World!";
  console.log(greeting);
  return greeting;
}`}
						</code>
					</pre>
				</ComponentRow>

				<ComponentRow label="Horizontal Rule">
					<div style={{ width: "100%" }}>
						<p>Content above</p>
						<hr />
						<p>Content below</p>
					</div>
				</ComponentRow>

				<ComponentRow label="RelativeTime">
					<RelativeTime timestamp={Date.now() - 3600000}>
						1 hour ago
					</RelativeTime>
				</ComponentRow>

				<ComponentRow label="CopyToClipboardPopover">
					<CopyToClipboardPopover
						trigger={<SendouButton size="small">Share Link</SendouButton>}
						url="https://sendou.ink/example"
					/>
				</ComponentRow>
			</div>
		</SendouSection>
	);
}
