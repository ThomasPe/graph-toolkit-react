import { beforeEach, describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PersonCard } from '../components/Person/PersonCard';

const avatarMock = vi.fn();

vi.mock('@fluentui/react-components', async () => {
  const actual = await vi.importActual<typeof import('@fluentui/react-components')>(
    '@fluentui/react-components'
  );

  return {
    ...actual,
    Avatar: (props: unknown) => {
      avatarMock(props);
      return <div data-testid="avatar" />;
    },
  };
});

describe('PersonCard', () => {
  beforeEach(() => {
    avatarMock.mockClear();
  });

  it('renders person details and contact actions when data is available', () => {
    render(
      <PersonCard
        displayName="Adele Vance"
        person={{
          displayName: 'Adele Vance',
          jobTitle: 'Program Manager',
          department: 'Product',
          officeLocation: 'Building 1',
          mail: 'adele@contoso.com',
          mobilePhone: '+1 555 000 1111',
          businessPhones: ['+1 555 000 2222'],
        }}
      />
    );

    expect(screen.getByText('Adele Vance')).toBeTruthy();
    expect(screen.getByText('Program Manager · Product')).toBeTruthy();
    expect(screen.getByText('Office: Building 1')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'adele@contoso.com' }).getAttribute('href')).toBe('mailto:adele@contoso.com');
    expect(screen.getByRole('link', { name: 'Email' }).getAttribute('href')).toBe('mailto:adele@contoso.com');
    expect(screen.getByRole('link', { name: 'Chat' }).getAttribute('href')).toBe(
      'https://teams.microsoft.com/l/chat/0/0?users=adele%40contoso.com'
    );
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+15550001111');
  });

  it('omits actions that require unavailable contact data', () => {
    render(
      <PersonCard
        displayName="No Contact"
        person={{
          displayName: 'No Contact',
          department: 'Finance',
        }}
      />
    );

    expect(screen.queryByRole('link', { name: 'Email' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Call' })).toBeNull();
  });

  it('opens every contact link outside the current frame', () => {
    render(
      <PersonCard
        displayName="Adele Vance"
        person={{ mail: 'adele@contoso.com', businessPhones: ['+1 555 000 2222'] }}
      />
    );

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://teams.microsoft.com/l/chat/0/0?users=adele%40contoso.com',
      'tel:+15550002222',
      'mailto:adele@contoso.com',
      'mailto:adele@contoso.com',
      'tel:+15550002222',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noreferrer');
    }
  });

  it('keeps email and phone links in the current frame when asked to, but not the chat link', () => {
    render(
      <PersonCard
        displayName="Adele Vance"
        person={{ mail: 'adele@contoso.com', mobilePhone: '+1 555 000 1111' }}
        linkTarget="_self"
      />
    );

    const links = screen.getAllByRole('link');
    expect(links.map((link) => [link.getAttribute('href'), link.getAttribute('target')])).toEqual([
      ['https://teams.microsoft.com/l/chat/0/0?users=adele%40contoso.com', '_blank'],
      ['tel:+15550001111', '_self'],
      ['mailto:adele@contoso.com', '_self'],
      ['mailto:adele@contoso.com', '_self'],
      ['tel:+15550001111', '_self'],
    ]);
  });

  it('reports the selected contact action and lets the handler replace the link', () => {
    const person = { mail: 'adele@contoso.com', mobilePhone: '+1 555 000 1111' };
    const onAction = vi.fn((event: React.MouseEvent<HTMLElement>, data: { action: string }) => {
      if (data.action === 'chat') {
        event.preventDefault();
      }
    });
    render(<PersonCard displayName="Adele Vance" person={person} onAction={onAction} />);

    // fireEvent returns false when the default action was prevented
    expect(fireEvent.click(screen.getByRole('link', { name: 'Chat' }))).toBe(false);
    expect(onAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'chat',
      value: 'adele@contoso.com',
      href: 'https://teams.microsoft.com/l/chat/0/0?users=adele%40contoso.com',
      person,
    });

    expect(fireEvent.click(screen.getByRole('link', { name: 'Call' }))).toBe(true);
    expect(onAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'call',
      value: '+1 555 000 1111',
      href: 'tel:+15550001111',
      person,
    });

    expect(fireEvent.click(screen.getByRole('link', { name: 'adele@contoso.com' }))).toBe(true);
    expect(onAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'email',
      value: 'adele@contoso.com',
      href: 'mailto:adele@contoso.com',
      person,
    });
  });

  it('uses the supplied strings and keeps English for the ones left out', () => {
    render(
      <PersonCard
        displayName="Adele Vance"
        person={{
          mail: 'adele@contoso.com',
          mobilePhone: '+1 555 000 1111',
          officeLocation: 'Gebäude 1',
        }}
        strings={{
          call: 'Anrufen',
          email: undefined,
          officeLocation: (location) => `Büro: ${location}`,
        }}
      />
    );

    expect(screen.getByRole('link', { name: 'Anrufen' })).toBeTruthy();
    expect(screen.getByText('Büro: Gebäude 1')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Chat' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Email' })).toBeTruthy();
  });

  it('uses shared initials logic for the avatar when no photo is available', () => {
    render(
      <PersonCard
        displayName="Contoso User"
        person={{
          displayName: 'Contoso User',
          givenName: 'Adele',
          surname: 'Vance',
        }}
      />
    );

    const avatarProps = avatarMock.mock.calls[0]?.[0] as { initials?: string };
    expect(avatarProps.initials).toBe('AV');
  });

  it('retains name-part initials as an image fallback', () => {
    render(
      <PersonCard
        displayName="Adele Vance Displayname"
        person={{
          displayName: 'Adele Vance Displayname',
          givenName: 'Adele',
          surname: 'Vance',
          photoUrl: 'https://contoso.example/avatar.png',
        }}
      />
    );

    const avatarProps = avatarMock.mock.calls[0]?.[0] as {
      image?: { src?: string };
      initials?: string;
    };
    expect(avatarProps.image?.src).toBe('https://contoso.example/avatar.png');
    expect(avatarProps.initials).toBe('AV');
  });
});
