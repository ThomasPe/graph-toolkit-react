import type { Meta, StoryObj } from '@storybook/react-vite';
import React from 'react';
import { fn } from 'storybook/test';
import { Person } from '../src/components/Person';
import { GraphProvider } from '../src/providers/ProviderContext';
import { MockProvider } from '../src/providers/MockProvider';

/**
 * Person stories are organized to mirror Fluent UI Persona story groups:
 * - Default
 * - Lines
 * - Size
 * - Text Alignment
 * - Text Position
 * - Presence
 *
 * Graph-specific differences are captured in dedicated stories:
 * - Graph: Direct Data (personDetails)
 * - Graph: Image Fallback (fetchImage=false)
 * - Graph: Loading State
 */
const meta = {
  title: 'Components/Person',
  component: Person,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `Display a person with avatar, text lines, and presence by composing Fluent UI Persona with Microsoft Graph data.

Story organization follows Fluent Persona docs, while Graph-specific stories focus on:
- identity resolution (userId / userPrincipalName / email)
- direct data mode (personDetails)
- Graph photo fetching and initials fallback
- Graph presence mapping through showPresence
- MGT-style line property mapping and render overrides`,
      },
    },
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => {
      const mockProvider = new MockProvider({ autoSignIn: true });
      return (
        <GraphProvider provider={mockProvider}>
          <Story />
        </GraphProvider>
      );
    },
  ],
  args: {
    onUpdated: fn(),
  },
  argTypes: {
    view: {
      control: 'select',
      options: ['avatar', 'oneline', 'twolines', 'threelines', 'fourlines'],
      description: 'Display mode for the person component',
      table: {
        defaultValue: { summary: 'oneline' },
      },
    },
    size: {
      control: 'select',
      options: ['extra-small', 'small', 'medium', 'large', 'extra-large', 'huge'],
      description: 'Fluent UI Persona size token',
      table: {
        defaultValue: { summary: 'medium' },
      },
    },
    textAlignment: {
      control: 'radio',
      options: ['start', 'center'],
      description: 'Horizontal alignment of the text',
      table: {
        defaultValue: { summary: 'start' },
      },
    },
    textPosition: {
      control: 'radio',
      options: ['before', 'after', 'below'],
      description: 'Position of text relative to avatar',
      table: {
        defaultValue: { summary: 'after' },
      },
    },
    showPresence: {
      control: 'boolean',
      description: 'Show presence badge on avatar',
      table: {
        defaultValue: { summary: 'false' },
      },
    },
    personCardInteraction: {
      control: 'select',
      options: ['none', 'hover', 'click'],
      description: 'Show a details card on hover or click interaction.',
      table: {
        defaultValue: { summary: 'none' },
      },
    },
    personCardStrings: {
      control: false,
      description: 'Translated texts for the details card. Entries that are left out stay in English.',
    },
    personCardLinkTarget: {
      control: 'radio',
      options: ['_blank', '_self'],
      description: 'Where the email and phone links of the details card open. The Teams chat link always opens in a new window.',
      table: {
        defaultValue: { summary: '_blank' },
      },
    },
    onPersonCardAction: {
      control: false,
      description: 'Called when users select chat, call or email on the details card. Call `event.preventDefault()` to handle the action yourself instead of opening its link.',
    },
    presenceOnly: {
      control: 'boolean',
      description: 'Render PresenceBadge only instead of avatar',
      table: {
        defaultValue: { summary: 'false' },
      },
    },
    fetchImage: {
      control: 'boolean',
      description: 'Fetch user photo from Microsoft Graph',
      table: {
        defaultValue: { summary: 'true' },
      },
    },
    userId: {
      control: 'text',
      description: 'User ID to fetch from Microsoft Graph',
    },
    userPrincipalName: {
      control: 'text',
      description: 'User Principal Name (UPN) to fetch from Microsoft Graph',
    },
    email: {
      control: 'text',
      description: 'Email used as identity fallback to fetch from Microsoft Graph',
    },
    personDetails: {
      control: 'object',
      description: 'Provide person details directly. Graph user data may still be fetched when identifiers (id/UPN/email) are present or required.',
    },
    line1Property: {
      control: 'text',
      description: 'MGT-style property name for line 1. Supports comma-separated fallbacks.',
    },
    line2Property: {
      control: 'text',
      description: 'MGT-style property name for line 2. Supports comma-separated fallbacks.',
    },
    line3Property: {
      control: 'text',
      description: 'MGT-style property name for line 3. Supports comma-separated fallbacks.',
    },
    line4Property: {
      control: 'text',
      description: 'MGT-style property name for line 4. Supports comma-separated fallbacks.',
    },
    renderLine1: {
      control: false,
      description: 'React render callback for line 1.',
    },
    renderLine2: {
      control: false,
      description: 'React render callback for line 2.',
    },
    renderLine3: {
      control: false,
      description: 'React render callback for line 3.',
    },
    renderLine4: {
      control: false,
      description: 'React render callback for line 4.',
    },
  },
} satisfies Meta<typeof Person>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Default',
  args: {
    userId: 'test-user',
    view: 'oneline',
    showPresence: false,
    size: 'medium',
    fetchImage: true,
  },
};

export const AvatarOnly: Story = {
  name: 'Avatar Only',
  args: {
    personDetails: {
      displayName: 'Adele Vance',
      jobTitle: 'Program Manager',
      department: 'Product',
    },
    view: 'avatar',
    size: 'large',
    fetchImage: false,
    showPresence: false,
  },
};

export const Lines: Story = {
  name: 'Lines',
  render: (args) => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Person {...args} view="avatar" />
      <Person {...args} view="oneline" />
      <Person {...args} view="twolines" />
      <Person {...args} view="threelines" />
      <Person {...args} view="fourlines" />
    </div>
  ),
  args: {
    userId: 'test-user',
    size: 'medium',
    showPresence: false,
  },
};

export const Size: Story = {
  name: 'Size',
  render: (args) => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Person {...args} size="extra-small" />
      <Person {...args} size="small" />
      <Person {...args} size="medium" />
      <Person {...args} size="large" />
      <Person {...args} size="extra-large" />
      <Person {...args} size="huge" />
    </div>
  ),
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    size: 'medium',
  },
};

export const TextAlignment: Story = {
  name: 'Text Alignment',
  render: (args) => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Person {...args} textAlignment="start" />
      <Person {...args} textAlignment="center" />
    </div>
  ),
  args: {
    userId: 'test-user',
    view: 'threelines',
    showPresence: true,
    size: 'large',
  },
};

export const TextPosition: Story = {
  name: 'Text Position',
  render: (args) => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Person {...args} textPosition="after" />
      <Person {...args} textPosition="before" />
      <Person {...args} textPosition="below" textAlignment="center" />
    </div>
  ),
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    size: 'medium',
  },
};

export const Presence: Story = {
  name: 'Presence',
  render: (args) => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Person {...args} showPresence />
      <Person {...args} showPresence presenceOnly />
    </div>
  ),
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'large',
  },
};

export const GraphDirectData: Story = {
  name: 'Graph: Direct Data',
  args: {
    personDetails: {
      displayName: 'John Doe',
      jobTitle: 'Software Engineer',
      department: 'Engineering',
      officeLocation: 'Redmond',
      mail: 'john.doe@contoso.com',
    },
    view: 'fourlines',
    size: 'medium',
    showPresence: false,
  },
};

export const GraphLineProperties: Story = {
  name: 'Graph: Line Properties',
  args: {
    userId: 'test-user',
    view: 'threelines',
    line1Property: 'displayName',
    line2Property: 'mail,userPrincipalName',
    line3Property: 'presenceAvailability',
    size: 'medium',
  },
};

export const GraphRenderedLines: Story = {
  name: 'Graph: Rendered Lines',
  args: {
    personDetails: {
      displayName: 'Megan Bowen',
      jobTitle: 'CEO',
      department: 'Leadership',
      officeLocation: 'Seattle',
    },
    view: 'fourlines',
    renderLine1: ({ text }) => <span>Name: {text}</span>,
    renderLine2: ({ text }) => <span>Role: {text}</span>,
    renderLine3: ({ text }) => <span>Org: {text}</span>,
    renderLine4: ({ text }) => <span>Location: {text}</span>,
    size: 'medium',
  },
};

export const GraphImageFallback: Story = {
  name: 'Graph: Image Fallback',
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'medium',
    fetchImage: false,
  },
};

export const GraphLoadingState: Story = {
  name: 'Graph: Loading State',
  decorators: [
    (Story) => {
      // Use a provider that's not signed in to show loading
      const loadingProvider = new MockProvider({ autoSignIn: false });
      return (
        <GraphProvider provider={loadingProvider}>
          <Story />
        </GraphProvider>
      );
    },
  ],
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'medium',
  },
};

export const GraphPersonCardHover: Story = {
  name: 'Graph: Person Card Hover',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'hover',
  },
};

export const GraphPersonCardClick: Story = {
  name: 'Graph: Person Card Click',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'click',
  },
};

export const GraphPersonCardCustomized: Story = {
  name: 'Graph: Person Card Translated with Custom Actions',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'hover',
    personCardStrings: {
      chat: 'Chatten',
      call: 'Anrufen',
      email: 'E-Mail schreiben',
      officeLocation: location => `Büro: ${location}`,
      showDetails: displayName => `Details zu ${displayName} anzeigen`,
    },
    // Keeps the links from opening; an app would start the chat or call here
    onPersonCardAction: fn(event => event.preventDefault()),
  },
};
