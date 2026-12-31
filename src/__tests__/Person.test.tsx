import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Skeleton, SkeletonItem } from '@fluentui/react-components';
import { Person } from '../components/Person';
import { usePersonData } from '../hooks/usePersonData';

const personaMock = vi.fn();

vi.mock('@fluentui/react-components', async () => {
    const actual = await vi.importActual<typeof import('@fluentui/react-components')>(
        '@fluentui/react-components'
    );

    return {
        ...actual,
        Persona: (props: unknown) => {
            personaMock(props);
            return <div data-testid="persona" />;
        },
    };
});

vi.mock('../hooks/usePersonData', () => ({
    usePersonData: vi.fn(),
}));

describe('Person', () => {
    const mockedUsePersonData = vi.mocked(usePersonData);

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useRealTimers();
        mockedUsePersonData.mockReturnValue({
            user: {
                id: 'user-1',
                displayName: 'Adele Vance',
                givenName: 'Adele',
                surname: 'Vance',
                jobTitle: 'Program Manager',
                department: 'Product',
                officeLocation: 'Building 1',
                userPrincipalName: 'adelev@contoso.com',
            },
            presence: {
                id: 'user-1',
                availability: 'Available',
                activity: 'Available',
            },
            photoUrl: null,
            loading: false,
            error: null,
        });
    });

    const getLastPersonaProps = (): Record<string, unknown> => {
        const call = personaMock.mock.calls.at(-1);
        if (!call) {
            throw new Error('Persona was not rendered');
        }

        return call[0] as Record<string, unknown>;
    };

    afterEach(() => {
        vi.useRealTimers();
    });

    /**
     * Assert that a captured Persona text slot contains the loading Skeleton structure.
     *
     * @param slot - The Persona slot value captured from the mocked render call.
     */
    const expectSkeletonSlot = (slot: unknown) => {
        expect(React.isValidElement(slot)).toBe(true);

        const skeleton = slot as React.ReactElement<{ children?: React.ReactNode }>;
        expect(skeleton.type).toBe(Skeleton);
        expect(React.isValidElement(skeleton.props.children)).toBe(true);

        const skeletonItem = skeleton.props.children as React.ReactElement;
        expect(skeletonItem.type).toBe(SkeletonItem);
    };

    it('passes through non-text Persona props and suppresses text slots in avatar view', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Contoso User',
                    officeLocation: 'HQ',
                }}
                view="avatar"
                size="huge"
                presenceOnly
                primaryText="Primary"
                quaternaryText="Quaternary"
            />
        );

        const personaProps = getLastPersonaProps();
        expect(personaProps.size).toBe('huge');
        expect(personaProps.presenceOnly).toBe(true);
        expect(personaProps.primaryText).toBeUndefined();
        expect(personaProps.quaternaryText).toBeUndefined();
    });

    it('suppresses name and text slots in avatar view while loading', () => {
        mockedUsePersonData.mockReturnValue({
            user: null,
            presence: null,
            photoUrl: null,
            loading: true,
            error: null,
        });

        render(
            <Person
                userId="user-1"
                view="avatar"
                primaryText="Should not render"
                secondaryText="Should not render"
            />
        );

        const personaProps = getLastPersonaProps();
        expect(personaProps.name).toBeUndefined();
        expect(personaProps.primaryText).toBeUndefined();
        expect(personaProps.secondaryText).toBeUndefined();
        expect(personaProps.tertiaryText).toBeUndefined();
        expect(personaProps.quaternaryText).toBeUndefined();
    });

    it('shows skeleton text slots while loading in non-avatar views', () => {
        mockedUsePersonData.mockReturnValue({
            user: null,
            presence: null,
            photoUrl: null,
            loading: true,
            error: null,
        });

        render(<Person userId="user-1" view="twolines" />);

        const personaProps = getLastPersonaProps();
        expect(personaProps.name).toBeUndefined();
        expectSkeletonSlot(personaProps.primaryText);
        expectSkeletonSlot(personaProps.secondaryText);
        expect(personaProps.tertiaryText).toBeUndefined();
        expect(personaProps.quaternaryText).toBeUndefined();
    });

    it('preserves an explicit Persona name while loading', () => {
        mockedUsePersonData.mockReturnValue({
            user: null,
            presence: null,
            photoUrl: null,
            loading: true,
            error: null,
        });

        render(<Person userId="user-1" view="oneline" name="Custom loading name" />);

        const personaProps = getLastPersonaProps();
        expect(personaProps.name).toBe('Custom loading name');
        expectSkeletonSlot(personaProps.primaryText);
    });

    it('preserves explicit null loading text slots instead of rendering skeletons', () => {
        mockedUsePersonData.mockReturnValue({
            user: null,
            presence: null,
            photoUrl: null,
            loading: true,
            error: null,
        });

        render(
            <Person
                userId="user-1"
                view="fourlines"
                primaryText={null}
                secondaryText={null}
                tertiaryText={null}
                quaternaryText={null}
            />
        );

        const personaProps = getLastPersonaProps();
        expect(personaProps.primaryText).toBeNull();
        expect(personaProps.secondaryText).toBeNull();
        expect(personaProps.tertiaryText).toBeNull();
        expect(personaProps.quaternaryText).toBeNull();
    });


    it('suppresses all text slots in avatar view', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Adele Vance',
                    jobTitle: 'Program Manager',
                    department: 'Product',
                }}
                view="avatar"
                primaryText="Should not render"
                secondaryText="Should not render"
                tertiaryText="Should not render"
                quaternaryText="Should not render"
            />
        );

        const personaProps = getLastPersonaProps();
        expect(personaProps.name).toBeUndefined();
        expect(personaProps.primaryText).toBeUndefined();
        expect(personaProps.secondaryText).toBeUndefined();
        expect(personaProps.tertiaryText).toBeUndefined();
        expect(personaProps.quaternaryText).toBeUndefined();

        const avatar = personaProps.avatar as { initials?: string; name?: string };
        expect(avatar.initials).toBeTruthy();
        expect(avatar.name).toBe('Adele Vance');
    });

    it('passes through Persona onClick handler directly', () => {
        const onClick = vi.fn();

        render(<Person userId="user-1" onClick={onClick} />);

        const personaProps = getLastPersonaProps() as {
            onClick?: (event: unknown) => void;
        };

        const event = { type: 'click' };
        personaProps.onClick?.(event);

        expect(onClick).toHaveBeenCalledWith(event);
    });

    it('requests person-card fields and renders an interactive trigger when personCardInteraction is enabled', () => {
        render(<Person userId="user-1" personCardInteraction="hover" />);

        expect(mockedUsePersonData).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: 'user-1',
                selectFields: expect.arrayContaining([
                    'mail',
                    'userPrincipalName',
                    'jobTitle',
                    'department',
                    'officeLocation',
                    'mobilePhone',
                    'businessPhones',
                ]),
            })
        );

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });
        expect(trigger).toBeTruthy();
    });

    it('toggles the person card open and closed on trigger click', async () => {
        render(<Person userId="user-1" personCardInteraction="click" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });
        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();

        fireEvent.click(trigger);

        const emailLink = await screen.findByRole('link', { name: 'adelev@contoso.com' });
        expect(emailLink).toBeTruthy();

        fireEvent.click(trigger);

        await waitFor(() => {
            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();
        });
    });

    it('opens and closes the person card on hover with a delay', async () => {
        vi.useFakeTimers();
        try {
            render(<Person userId="user-1" personCardInteraction="hover" />);

            const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

            fireEvent.mouseEnter(trigger);

            act(() => {
                vi.advanceTimersByTime(499);
            });

            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();

            act(() => {
                vi.advanceTimersByTime(1);
            });

            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).not.toBeNull();

            fireEvent.mouseLeave(trigger);

            act(() => {
                vi.advanceTimersByTime(499);
            });

            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).not.toBeNull();

            act(() => {
                vi.advanceTimersByTime(1);
            });

            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not open the person card when the pointer leaves before the delay has passed', () => {
        vi.useFakeTimers();
        render(<Person userId="user-1" personCardInteraction="hover" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

        fireEvent.mouseEnter(trigger);
        act(() => {
            vi.advanceTimersByTime(100);
        });
        fireEvent.mouseLeave(trigger);
        act(() => {
            vi.advanceTimersByTime(2000);
        });

        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();

        // The next hover starts its own full delay
        fireEvent.mouseEnter(trigger);
        act(() => {
            vi.advanceTimersByTime(499);
        });
        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();
        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).not.toBeNull();
    });

    const cardToggles: Array<[string, (trigger: HTMLElement) => void]> = [
        ['click', (trigger) => fireEvent.click(trigger)],
        ['Enter', (trigger) => fireEvent.keyDown(trigger, { key: 'Enter' })],
    ];

    it.each(cardToggles)('keeps focus in a person card opened with %s while a hover was waiting to open it', (_, toggle) => {
        vi.useFakeTimers();
        render(<Person userId="user-1" personCardInteraction="hover" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

        fireEvent.mouseEnter(trigger);
        toggle(trigger);
        act(() => {
            vi.advanceTimersByTime(2000);
        });

        // Popover only renders a dialog while it traps focus, which a hover card does not
        expect(screen.queryByRole('dialog')).not.toBeNull();
    });

    it.each(cardToggles)('does not reopen a person card closed with %s while a hover was waiting to open it', (_, toggle) => {
        vi.useFakeTimers();
        render(<Person userId="user-1" personCardInteraction="hover" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

        fireEvent.mouseEnter(trigger);
        toggle(trigger);
        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).not.toBeNull();
        toggle(trigger);
        act(() => {
            vi.advanceTimersByTime(2000);
        });

        expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();
    });

    it('passes translations, the link target and the action handler to the person card', () => {
        const onPersonCardAction = vi.fn();
        render(
            <Person
                userId="user-1"
                personCardInteraction="click"
                personCardStrings={{
                    chat: 'Chatten',
                    showDetails: (displayName) => `Details zu ${displayName} anzeigen`,
                }}
                personCardLinkTarget="_self"
                onPersonCardAction={onPersonCardAction}
            />
        );

        // The card's props are not passed on to the Persona, which would put them in the DOM
        const personaProps = getLastPersonaProps();
        expect(personaProps).not.toHaveProperty('personCardStrings');
        expect(personaProps).not.toHaveProperty('personCardLinkTarget');
        expect(personaProps).not.toHaveProperty('onPersonCardAction');

        fireEvent.click(screen.getByRole('button', { name: 'Details zu Adele Vance anzeigen' }));
        expect(screen.getByRole('link', { name: 'adelev@contoso.com' }).getAttribute('target')).toBe('_self');
        fireEvent.click(screen.getByRole('link', { name: 'Chatten' }));

        expect(onPersonCardAction).toHaveBeenCalledTimes(1);
        expect(onPersonCardAction).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                action: 'chat',
                value: 'adelev@contoso.com',
                person: expect.objectContaining({ id: 'user-1' }),
            })
        );
    });

    it('keeps the person card open when the pointer moves from the trigger onto the card', async () => {
        vi.useFakeTimers();
        try {
            render(<Person userId="user-1" personCardInteraction="hover" />);

            const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

            fireEvent.mouseEnter(trigger);

            act(() => {
                vi.advanceTimersByTime(500);
            });

            const emailLink = screen.getByRole('link', { name: 'adelev@contoso.com' });
            const card = emailLink.closest('[role="dialog"]') ?? emailLink.parentElement!;

            // Leaving the trigger schedules a close; entering the card must cancel it.
            fireEvent.mouseLeave(trigger);
            fireEvent.mouseEnter(card);

            act(() => {
                vi.advanceTimersByTime(500);
            });

            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).not.toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('opens the person card on click in hover mode as a touch-friendly fallback', async () => {
        render(<Person userId="user-1" personCardInteraction="hover" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });

        fireEvent.click(trigger);

        expect(await screen.findByRole('link', { name: 'adelev@contoso.com' })).toBeTruthy();
    });

    it('closes the person card when Escape is pressed inside the card', async () => {
        render(<Person userId="user-1" personCardInteraction="click" />);

        const trigger = screen.getByRole('button', { name: /show details for adele vance/i });
        fireEvent.click(trigger);

        const emailLink = await screen.findByRole('link', { name: 'adelev@contoso.com' });
        fireEvent.keyDown(emailLink, { key: 'Escape' });

        await waitFor(() => {
            expect(screen.queryByRole('link', { name: 'adelev@contoso.com' })).toBeNull();
        });
    });

    it('uses a pre-resolved photoUrl from personDetails without requiring a fetch result', () => {
        mockedUsePersonData.mockReturnValue({
            user: null,
            presence: null,
            photoUrl: null,
            loading: false,
            error: null,
        });

        render(
            <Person
                personDetails={{
                    id: 'user-1',
                    displayName: 'Adele Vance Displayname',
                    givenName: 'Adele',
                    surname: 'Vance',
                    photoUrl: 'https://contoso.example/avatar.png',
                }}
                view="oneline"
            />
        );

        const personaProps = getLastPersonaProps();
        const avatar = personaProps.avatar as { image?: { src?: string }; initials?: string };

        expect(avatar.image?.src).toBe('https://contoso.example/avatar.png');
        expect(avatar.initials).toBe('AV');
    });

    it('calls onUpdated after person data loads', () => {
        const onUpdated = vi.fn();

        render(<Person userId="user-1" onUpdated={onUpdated} />);

        expect(onUpdated).toHaveBeenCalledWith({
            trigger: 'personLoaded',
            person: expect.objectContaining({
                id: 'user-1',
                displayName: 'Adele Vance',
                presenceAvailability: 'Available',
            }),
            loading: false,
            error: null,
        });
    });

    it('maps fourlines view and Graph presence by default', () => {
        render(<Person userId="user-1" view="fourlines" showPresence fetchImage={false} />);

        const personaProps = getLastPersonaProps();
        expect(personaProps.secondaryText).toBe('Program Manager');
        expect(personaProps.tertiaryText).toBe('Product');
        expect(personaProps.quaternaryText).toBe('Building 1');
        expect(personaProps.presence).toEqual({ status: 'available' });

        const avatar = personaProps.avatar as { image?: unknown; initials?: string };
        expect(avatar.image).toBeUndefined();
        expect(avatar.initials).toBeTruthy();
    });

    it('prefers givenName and surname when generating initials', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Contoso User',
                    givenName: 'Adele',
                    surname: 'Vance',
                }}
                fetchImage={false}
            />
        );

        const personaProps = getLastPersonaProps();
        const avatar = personaProps.avatar as { initials?: string };

        expect(avatar.initials).toBe('AV');
    });

    it('falls back to displayName initials when only one name part is available', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Adele Vance Displayname',
                    givenName: 'Adele',
                    surname: null,
                }}
                fetchImage={false}
            />
        );

        const personaProps = getLastPersonaProps();
        const avatar = personaProps.avatar as { initials?: string };

        expect(avatar.initials).toBe('AD');
    });

    it('falls back to the display name first and last words when givenName and surname are missing', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Frank van Herbert',
                    givenName: null,
                    surname: null,
                }}
                fetchImage={false}
            />
        );

        const personaProps = getLastPersonaProps();
        const avatar = personaProps.avatar as { initials?: string };

        expect(avatar.initials).toBe('FH');
    });

    it('supports MGT-style line property mapping with fallbacks and presence fields', () => {
        render(
            <Person
                userId="user-1"
                view="threelines"
                line1Property="givenName"
                line2Property="mail,userPrincipalName"
                line3Property="presenceAvailability"
                fetchImage={false}
            />
        );

        expect(mockedUsePersonData).toHaveBeenCalledWith({
            enabled: true,
            userId: 'user-1',
            fetchPresence: true,
            fetchPhoto: false,
            selectFields: ['givenName', 'mail', 'userPrincipalName'],
        });

        const personaProps = getLastPersonaProps();
        expect(personaProps.primaryText).toBe('Adele');
        expect(personaProps.secondaryText).toBe('adelev@contoso.com');
        expect(personaProps.tertiaryText).toBe('Available');
    });

    it('keeps hidden lines suppressed when line properties target lines outside the selected view', () => {
        render(
            <Person
                userId="user-1"
                view="oneline"
                line1Property="givenName"
                line2Property="mail,userPrincipalName"
                fetchImage={false}
            />
        );

        expect(mockedUsePersonData).toHaveBeenCalledWith({
            enabled: true,
            userId: 'user-1',
            fetchPresence: false,
            fetchPhoto: false,
            selectFields: ['givenName'],
        });

        const personaProps = getLastPersonaProps();
        expect(personaProps.primaryText).toBe('Adele');
        expect(personaProps.secondaryText).toBeUndefined();
        expect(personaProps.tertiaryText).toBeUndefined();
        expect(personaProps.quaternaryText).toBeUndefined();
    });

    it('renders custom line content through React line render callbacks', () => {
        render(
            <Person
                personDetails={{
                    displayName: 'Megan Bowen',
                    jobTitle: 'CEO',
                    department: 'Leadership',
                    officeLocation: 'HQ',
                }}
                view="fourlines"
                renderLine1={({ text }) => <span data-line="1">Name: {text}</span>}
                renderLine2={({ text }) => <span data-line="2">Role: {text}</span>}
                renderLine4={({ text }) => <span data-line="4">Place: {text}</span>}
            />
        );

        const personaProps = getLastPersonaProps() as {
            primaryText?: React.ReactElement;
            secondaryText?: React.ReactElement;
            quaternaryText?: React.ReactElement;
        };

        expect(React.isValidElement(personaProps.primaryText)).toBe(true);
        expect(React.isValidElement(personaProps.secondaryText)).toBe(true);
        expect(React.isValidElement(personaProps.quaternaryText)).toBe(true);
        expect(personaProps.primaryText?.props.children).toContain('Megan Bowen');
        expect(personaProps.secondaryText?.props.children).toContain('CEO');
        expect(personaProps.quaternaryText?.props.children).toContain('HQ');
    });


    describe('updates and presence', () => {
        it('does not report the same person again when the parent re-renders from onUpdated', () => {
            let updateCount = 0;

            const Parent = () => {
                const [, setLastUpdate] = React.useState<unknown>(null);

                return (
                    <Person
                        // New object and handler identities on every render, as in typical inline usage
                        personDetails={{ displayName: 'Megan Bowen', businessPhones: ['+1 555 0100'] }}
                        onUpdated={(event) => {
                            updateCount += 1;
                            setLastUpdate({ ...event });
                        }}
                    />
                );
            };

            render(<Parent />);

            expect(updateCount).toBe(1);
        });

        it('reports again when the supplied person details change', () => {
            const onUpdated = vi.fn();

            const { rerender } = render(
                <Person personDetails={{ displayName: 'Megan Bowen' }} onUpdated={onUpdated} />
            );
            rerender(<Person personDetails={{ displayName: 'Megan Bowen' }} onUpdated={onUpdated} />);
            expect(onUpdated).toHaveBeenCalledTimes(1);

            rerender(<Person personDetails={{ displayName: 'Megan B.' }} onUpdated={onUpdated} />);

            expect(onUpdated).toHaveBeenCalledTimes(2);
            expect(onUpdated).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    trigger: 'personDetailsChanged',
                    person: expect.objectContaining({ displayName: 'Megan B.' }),
                })
            );
        });

        it('reports the current person to a handler that is attached after it loaded', () => {
            const onUpdated = vi.fn();

            const { rerender } = render(<Person personDetails={{ displayName: 'Megan Bowen' }} />);
            rerender(<Person personDetails={{ displayName: 'Megan Bowen' }} onUpdated={onUpdated} />);

            expect(onUpdated).toHaveBeenCalledTimes(1);
            expect(onUpdated).toHaveBeenCalledWith(
                expect.objectContaining({
                    trigger: 'personDetailsChanged',
                    person: expect.objectContaining({ displayName: 'Megan Bowen' }),
                })
            );

            // Another handler identity alone is not a reason to report again
            rerender(<Person personDetails={{ displayName: 'Megan Bowen' }} onUpdated={() => onUpdated()} />);
            expect(onUpdated).toHaveBeenCalledTimes(1);
        });

        it('does not load data when person details are supplied', () => {
            render(<Person personDetails={{ displayName: 'Megan Bowen' }} showPresence />);

            expect(mockedUsePersonData).toHaveBeenCalledWith(
                expect.objectContaining({ enabled: false, userId: undefined })
            );
        });

        it('shows the presence supplied through person details', () => {
            mockedUsePersonData.mockReturnValue({
                user: null,
                presence: null,
                photoUrl: null,
                loading: false,
                error: null,
            });

            render(
                <Person
                    personDetails={{ displayName: 'Megan Bowen', presenceAvailability: 'Away' }}
                    showPresence
                />
            );

            expect(getLastPersonaProps().presence).toEqual({ status: 'away' });
        });

        it('shows no presence badge when no presence is available', () => {
            mockedUsePersonData.mockReturnValue({
                user: null,
                presence: null,
                photoUrl: null,
                loading: false,
                error: null,
            });

            render(<Person personDetails={{ displayName: 'Megan Bowen' }} showPresence />);

            expect(getLastPersonaProps().presence).toBeUndefined();
        });

        it('shows Do Not Disturb as its own presence status', () => {
            mockedUsePersonData.mockReturnValue({
                user: { id: 'user-1', displayName: 'Adele Vance' },
                presence: { id: 'user-1', availability: 'DoNotDisturb', activity: 'Presenting' },
                photoUrl: null,
                loading: false,
                error: null,
            });

            render(<Person userId="user-1" showPresence />);

            expect(getLastPersonaProps().presence).toEqual({ status: 'do-not-disturb' });
        });
    });
});
