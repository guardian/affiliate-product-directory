import { semantic } from '@guardian/stand';
import { Avatar } from '@guardian/stand/Avatar';
import {
	TopBar,
	TopBarContainerLeft,
	TopBarItem,
	TopBarToolName,
} from '@guardian/stand/TopBar';
import type { ReactNode } from 'react';
import type { User } from '../../common/src/tool-models';

const topBarTheme = {
	backgroundColor: semantic.colors.bg.accentStrong,
	toolName: { color: semantic.colors.text.strongerInverse },
};

const faviconTheme = {
	color: { background: semantic.colors.fill.accentProminent },
};

export const TopToolbar = ({
	userData,
	search,
}: {
	userData?: User;
	/** The search for an article, beside the tool's name. */
	search?: ReactNode;
}) => (
	// The search stays in the bar at every width, rather than folding into a menu.
	<TopBar theme={topBarTheme} collapseBelow={{ containerLeft: 'sm' }}>
		<TopBarToolName
			name="The Filter"
			favicon={{ letter: 'F', theme: faviconTheme }}
		/>
		{search && (
			<TopBarContainerLeft>
				<TopBarItem theme={{ border: 'none' }}>{search}</TopBarItem>
			</TopBarContainerLeft>
		)}
		{userData && (
			<Avatar
				src={userData.avatarUrl}
				alt={`${userData.firstName} ${userData.lastName}`}
				initials={userData.firstName.charAt(0) + userData.lastName.charAt(0)}
			/>
		)}
	</TopBar>
);
