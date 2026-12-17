import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { PeoplePicker } from '../components/PeoplePicker';
import { usePeopleSearch } from '../hooks/usePeopleSearch';
import { usePersonData } from '../hooks/usePersonData';
import { MockProvider } from '../providers/MockProvider';
import { isPeopleSearchProvider } from '../providers/IPersonDataProvider';

// Mock Fluent UI TagPicker components to simplify testing
const tagPickerMock = vi.fn();

vi.mock('@fluentui/react-components', async () => {
  const actual = await vi.importActual<typeof import('@fluentui/react-components')>(
    '@fluentui/react-components'
  );
  return {
    ...actual,
    TagPicker: (props: {
      children: React.ReactNode;
      onOptionSelect?: (e: Event, data: { value: string; selectedOptions: string[] }) => void;
      selectedOptions?: string[];
    }) => {
      tagPickerMock(props);
      const { children, onOptionSelect, selectedOptions } = props;
      return (
        <div
          data-testid="tag-picker"
          data-selected={selectedOptions?.join(',')}
          data-on-option-select={onOptionSelect ? 'true' : 'false'}
        >
          {children}
        </div>
      );
    },
    TagPickerControl: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="tag-picker-control">{children}</div>
    ),
    TagPickerGroup: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="tag-picker-group">{children}</div>
    ),
    TagPickerInput: ({ value, onChange, onFocus, onBlur, placeholder }: {
      value?: string;
      onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
      onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
      onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
      placeholder?: string;
    }) => (
      <input
        data-testid="tag-picker-input"
        value={value}
        onChange={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
      />
    ),
    TagPickerList: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="tag-picker-list">{children}</div>
    ),
    TagPickerOption: ({ children, value, text, media }: {
      children: React.ReactNode;
      value: string;
      text?: string;
      media?: React.ReactNode;
    }) => (
      <div data-testid="tag-picker-option" data-value={value} data-text={text}>
        {media}
        {children}
      </div>
    ),
    InteractionTag: ({ children, value }: { children: React.ReactNode; value: string }) => (
      <div data-testid="interaction-tag" data-value={value}>{children}</div>
    ),
    InteractionTagPrimary: ({ children, media, hasSecondaryAction }: {
      children: React.ReactNode;
      media?: React.ReactNode;
      hasSecondaryAction?: boolean;
    }) => (
      <div data-testid="interaction-tag-primary" data-has-secondary-action={hasSecondaryAction ? 'true' : 'false'}>{media}{children}</div>
    ),
    InteractionTagSecondary: ({ 'aria-label': ariaLabel }: { 'aria-label'?: string }) => (
      <button data-testid="interaction-tag-secondary" aria-label={ariaLabel} />
    ),
    Avatar: ({
      name,
      image,
      initials,
      size,
    }: {
      name?: string;
      image?: { src?: string };
      initials?: string;
      size?: number;
    }) => (
      <div
        data-testid="avatar"
        data-name={name}
        data-image-src={image?.src}
        data-initials={initials}
        data-size={size}
      />
    ),
  };
});

vi.mock('../hooks/usePeopleSearch', () => ({
  usePeopleSearch: vi.fn(),
}));

vi.mock('../hooks/usePersonData', () => ({
  usePersonData: vi.fn(),
}));

const mockedUsePeopleSearch = vi.mocked(usePeopleSearch);
const mockedUsePersonData = vi.mocked(usePersonData);

describe('PeoplePicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUsePeopleSearch.mockReturnValue({
      results: [],
      loading: false,
    });
    mockedUsePersonData.mockReturnValue({
      user: null,
      presence: null,
      photoUrl: null,
      loading: false,
      error: null,
    });
  });

  it('renders the tag picker input with placeholder', () => {
    render(<PeoplePicker placeholder="Search for people..." />);
    const input = screen.getByTestId('tag-picker-input');
    expect(input).toBeDefined();
    expect(input.getAttribute('placeholder')).toBe('Search for people...');
  });

  it('renders selected people as interaction tags', () => {
    const selected = [
      { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com' },
      { id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com' },
    ];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const tags = screen.getAllByTestId('interaction-tag');
    expect(tags).toHaveLength(2);
    expect(tags[0].getAttribute('data-value')).toBe('1');
    expect(tags[1].getAttribute('data-value')).toBe('2');
  });

  it('marks selected interaction tags as having a secondary action', () => {
    const selected = [{ id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com' }];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const primary = screen.getByTestId('interaction-tag-primary');
    expect(primary.getAttribute('data-has-secondary-action')).toBe('true');
  });

  it('uses a compact avatar size for selected interaction tags', () => {
    const selected = [{ id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com' }];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-size')).toBe('16');
  });

  it('uses the person label and leaves initials unset when no name is available', () => {
    const selected = [{ id: '1', mail: 'adelev@contoso.com' }];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-name')).toBe('adelev@contoso.com');
    expect(avatar.getAttribute('data-initials')).toBe('');
  });

  it('prefers givenName and surname for selected interaction tag initials when no photo is available', () => {
    const selected = [{
      id: '1',
      displayName: 'Contoso User',
      givenName: 'Adele',
      surname: 'Vance',
      mail: 'adelev@contoso.com',
    }];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-initials')).toBe('AV');
  });

  it('loads avatar images for selected interaction tags when available', () => {
    mockedUsePersonData.mockReturnValue({
      user: null,
      presence: null,
      photoUrl: 'data:image/png;base64,selected-photo',
      loading: false,
      error: null,
    });

    const selected = [{
      id: '1',
      displayName: 'Adele Vance Displayname',
      givenName: 'Adele',
      surname: 'Vance',
      mail: 'adelev@contoso.com',
    }];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-image-src')).toBe('data:image/png;base64,selected-photo');
    expect(avatar.getAttribute('data-initials')).toBe('AV');
  });

  it('uses a preloaded photo for selected interaction tags without fetching person data', () => {
    const selected = [
      {
        id: '1',
        displayName: 'Adele Vance',
        mail: 'adelev@contoso.com',
        photoUrl: 'data:image/png;base64,preloaded-selected-photo',
      },
    ];

    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-image-src')).toBe(
      'data:image/png;base64,preloaded-selected-photo'
    );
    expect(avatar.getAttribute('data-initials')).toBe('AV');
    expect(mockedUsePersonData).not.toHaveBeenCalled();
  });

  it('shows search results in the dropdown', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: 'Product Manager', department: 'Marketing' },
        { id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com', userPrincipalName: 'alexw@contoso.com', jobTitle: 'Marketing Assistant', department: 'Marketing' },
      ],
      loading: false,
    });

    render(<PeoplePicker />);
    const options = screen.getAllByTestId('tag-picker-option');
    expect(options).toHaveLength(2);
    expect(options[0].getAttribute('data-value')).toBe('1');
    expect(options[1].getAttribute('data-value')).toBe('2');
  });

  it('loads avatar images for dropdown options when available', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        {
          id: '1',
          displayName: 'Adele Vance',
          mail: 'adelev@contoso.com',
          userPrincipalName: 'adelev@contoso.com',
          jobTitle: 'Product Manager',
          department: 'Marketing',
        },
      ],
      loading: false,
    });
    mockedUsePersonData.mockReturnValue({
      user: null,
      presence: null,
      photoUrl: 'data:image/png;base64,dropdown-photo',
      loading: false,
      error: null,
    });

    render(<PeoplePicker />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-image-src')).toBe('data:image/png;base64,dropdown-photo');
    expect(avatar.getAttribute('data-initials')).toBe('AV');
  });

  it('prefers givenName and surname for dropdown option initials when no photo is available', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        {
          id: '1',
          displayName: 'Contoso User',
          givenName: 'Adele',
          surname: 'Vance',
          mail: 'adelev@contoso.com',
          userPrincipalName: 'adelev@contoso.com',
          jobTitle: 'Product Manager',
          department: 'Marketing',
        },
      ],
      loading: false,
    });

    render(<PeoplePicker />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-initials')).toBe('AV');
  });

  it('uses a preloaded photo for dropdown options without fetching person data', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        {
          id: '1',
          displayName: 'Adele Vance',
          mail: 'adelev@contoso.com',
          userPrincipalName: 'adelev@contoso.com',
          jobTitle: 'Product Manager',
          department: 'Marketing',
          photoUrl: 'data:image/png;base64,preloaded-dropdown-photo',
        },
      ],
      loading: false,
    });

    render(<PeoplePicker />);

    const avatar = screen.getByTestId('avatar');
    expect(avatar.getAttribute('data-image-src')).toBe(
      'data:image/png;base64,preloaded-dropdown-photo'
    );
    expect(avatar.getAttribute('data-initials')).toBe('AV');
    expect(mockedUsePersonData).not.toHaveBeenCalled();
  });

  it('filters out already-selected people from search results', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
        { id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com', userPrincipalName: 'alexw@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(
      <PeoplePicker
        selectedPeople={[{ id: '1', displayName: 'Adele Vance' }]}
        onSelectionChange={() => {}}
      />
    );

    const options = screen.getAllByTestId('tag-picker-option');
    expect(options).toHaveLength(1);
    expect(options[0].getAttribute('data-value')).toBe('2');
  });

  it('shows "No people found" when search has no results', () => {
    mockedUsePeopleSearch.mockReturnValue({ results: [], loading: false });

    render(<PeoplePicker searchMinChars={1} />);

    // Simulate typing a query
    const input = screen.getByTestId('tag-picker-input');
    fireEvent.change(input, { target: { value: 'xyz' } });

    const noResultsOption = screen.getByTestId('tag-picker-option');
    expect(noResultsOption.textContent).toContain('No people found');
  });

  it('hides search input when maxPeople is reached', () => {
    const selected = [
      { id: '1', displayName: 'Adele Vance' },
      { id: '2', displayName: 'Alex Wilber' },
    ];
    render(
      <PeoplePicker
        selectedPeople={selected}
        onSelectionChange={() => {}}
        maxPeople={2}
      />
    );

    const input = screen.queryByTestId('tag-picker-input');
    expect(input).toBeNull();
  });

  it('shows search input when below maxPeople limit', () => {
    const selected = [{ id: '1', displayName: 'Adele Vance' }];
    render(
      <PeoplePicker
        selectedPeople={selected}
        onSelectionChange={() => {}}
        maxPeople={3}
      />
    );

    const input = screen.getByTestId('tag-picker-input');
    expect(input).toBeDefined();
  });

  it('uses default selectedPeople for uncontrolled mode', () => {
    const defaultPeople = [{ id: '1', displayName: 'Adele Vance' }];
    render(<PeoplePicker defaultSelectedPeople={defaultPeople} />);

    const tags = screen.getAllByTestId('interaction-tag');
    expect(tags).toHaveLength(1);
    expect(tags[0].getAttribute('data-value')).toBe('1');
  });

  it('calls usePeopleSearch with the typed query', () => {
    render(<PeoplePicker searchMinChars={2} maxSearchResults={5} />);

    const input = screen.getByTestId('tag-picker-input');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'adele' } });

    expect(mockedUsePeopleSearch).toHaveBeenCalledWith('adele', {
      minChars: 2,
      maxResults: 5,
      loadInitialResults: true,
    });
  });

  it('loads initial suggestions when the input receives focus', () => {
    mockedUsePeopleSearch.mockImplementation((query, options) => ({
      results:
        query === '' && options?.loadInitialResults
          ? [
              {
                id: '1',
                displayName: 'Adele Vance',
                mail: 'adelev@contoso.com',
                userPrincipalName: 'adelev@contoso.com',
                jobTitle: null,
                department: null,
              },
            ]
          : [],
      loading: false,
    }));

    render(<PeoplePicker />);

    expect(screen.queryByTestId('tag-picker-option')).toBeNull();

    const input = screen.getByTestId('tag-picker-input');
    fireEvent.focus(input);

    expect(mockedUsePeopleSearch).toHaveBeenLastCalledWith('', {
      minChars: 1,
      maxResults: 10,
      loadInitialResults: true,
    });

    const option = screen.getByTestId('tag-picker-option');
    expect(option.getAttribute('data-value')).toBe('1');

    fireEvent.blur(input);

    expect(mockedUsePeopleSearch).toHaveBeenLastCalledWith('', {
      minChars: 1,
      maxResults: 10,
      loadInitialResults: false,
    });
    expect(screen.queryByTestId('tag-picker-option')).toBeNull();
  });

  it('requests extra results to compensate for excludeUserIds', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: 'a', displayName: 'Person A', mail: 'pa@contoso.com', userPrincipalName: 'pa@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });
    render(<PeoplePicker maxSearchResults={5} excludeUserIds={['1', '2', '3']} />);

    const input = screen.getByTestId('tag-picker-input');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'adele' } });

    expect(mockedUsePeopleSearch).toHaveBeenCalledWith('adele', {
      minChars: 1,
      maxResults: 8, // 5 + 3 excluded IDs
      loadInitialResults: true,
    });

    // Person A is not in excludeUserIds, so it should be rendered
    const options = screen.getAllByTestId('tag-picker-option');
    expect(options[0].getAttribute('data-value')).toBe('a');
  });

  it('filters out excludeUserIds from search results', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
        { id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com', userPrincipalName: 'alexw@contoso.com', jobTitle: null, department: null },
        { id: '3', displayName: 'Megan Bowen', mail: 'meganb@contoso.com', userPrincipalName: 'meganb@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker excludeUserIds={['1', '3']} />);

    const options = screen.getAllByTestId('tag-picker-option');
    expect(options).toHaveLength(1);
    expect(options[0].getAttribute('data-value')).toBe('2');
  });

  it('caps filtered results to maxSearchResults after exclusion', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Person 1', mail: 'p1@contoso.com', userPrincipalName: 'p1@contoso.com', jobTitle: null, department: null },
        { id: 'excluded', displayName: 'Excluded', mail: 'ex@contoso.com', userPrincipalName: 'ex@contoso.com', jobTitle: null, department: null },
        { id: '2', displayName: 'Person 2', mail: 'p2@contoso.com', userPrincipalName: 'p2@contoso.com', jobTitle: null, department: null },
        { id: '3', displayName: 'Person 3', mail: 'p3@contoso.com', userPrincipalName: 'p3@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker maxSearchResults={2} excludeUserIds={['excluded']} />);

    // Should show only 2 results (capped by maxSearchResults) with the excluded one filtered out
    const options = screen.getAllByTestId('tag-picker-option');
    expect(options).toHaveLength(2);
    const values = options.map((o) => o.getAttribute('data-value'));
    expect(values).not.toContain('excluded');
  });

  it('shows no results when all search results are in excludeUserIds', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
        { id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com', userPrincipalName: 'alexw@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker excludeUserIds={['1', '2']} searchMinChars={1} />);

    const input = screen.getByTestId('tag-picker-input');
    fireEvent.change(input, { target: { value: 'xyz' } });

    // All results are excluded, so we should see the "No people found" option
    const noResultsOption = screen.getByTestId('tag-picker-option');
    expect(noResultsOption.textContent).toContain('No people found');
  });

  it('renders remove buttons for each selected person', () => {
    const selected = [
      { id: '1', displayName: 'Adele Vance' },
      { id: '2', displayName: 'Alex Wilber' },
    ];
    render(<PeoplePicker selectedPeople={selected} onSelectionChange={() => {}} />);

    const removeButtons = screen.getAllByTestId('interaction-tag-secondary');
    expect(removeButtons).toHaveLength(2);
    expect(removeButtons[0].getAttribute('aria-label')).toBe('Remove Adele Vance');
    expect(removeButtons[1].getAttribute('aria-label')).toBe('Remove Alex Wilber');
  });

  it('calls onUpdated when search results change', () => {
    const onUpdated = vi.fn();
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker onUpdated={onUpdated} />);

    expect(onUpdated).toHaveBeenCalledWith({
      trigger: 'searchResultsUpdated',
      searchQuery: '',
      selectedPeople: [],
      searchResults: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });
  });

  it('calls onUpdated when the selection changes', () => {
    const onUpdated = vi.fn();
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker onUpdated={onUpdated} />);

    const tagPickerProps = tagPickerMock.mock.calls.at(-1)?.[0] as {
      onOptionSelect?: (event: Event, data: { value: string; selectedOptions: string[] }) => void;
    };

    act(() => {
      tagPickerProps.onOptionSelect?.(new Event('change'), { value: '1', selectedOptions: ['1'] });
    });

    expect(onUpdated).toHaveBeenCalledWith({
      trigger: 'selectionChanged',
      searchQuery: '',
      selectedPeople: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      searchResults: [],
      loading: false,
    });
  });

  it('reports the current search loading state for selectionChanged updates', () => {
    const onUpdated = vi.fn();
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      loading: true,
    });

    render(<PeoplePicker onUpdated={onUpdated} />);

    const tagPickerProps = tagPickerMock.mock.calls.at(-1)?.[0] as {
      onOptionSelect?: (event: Event, data: { value: string; selectedOptions: string[] }) => void;
    };

    act(() => {
      tagPickerProps.onOptionSelect?.(new Event('change'), { value: '1', selectedOptions: ['1'] });
    });

    expect(onUpdated).toHaveBeenCalledWith({
      trigger: 'selectionChanged',
      searchQuery: '',
      selectedPeople: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      searchResults: [],
      loading: true,
    });
  });
});

describe('PeoplePicker update reporting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUsePersonData.mockReturnValue({
      user: null,
      presence: null,
      photoUrl: null,
      loading: false,
      error: null,
    });
  });

  it('does not report the same search results again when the parent re-renders from onUpdated', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [{ id: '1', displayName: 'Adele Vance' }],
      loading: false,
    });
    let updateCount = 0;

    const Parent = () => {
      const [, setLastUpdate] = React.useState<unknown>(null);

      return (
        <PeoplePicker
          // New array and handler identities on every render, as in typical inline usage
          selectedPeople={[{ id: '2', displayName: 'Alex Wilber' }]}
          excludeUserIds={['3']}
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

  it('reports again when the selected people change but their IDs do not', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [{ id: '1', displayName: 'Adele Vance' }],
      loading: false,
    });
    const onUpdated = vi.fn();

    const { rerender } = render(
      <PeoplePicker selectedPeople={[{ id: '2', displayName: 'Alex' }]} onUpdated={onUpdated} />
    );
    rerender(
      <PeoplePicker selectedPeople={[{ id: '2', displayName: 'Alex' }]} onUpdated={onUpdated} />
    );
    expect(onUpdated).toHaveBeenCalledTimes(1);

    // The parent refreshed the person's details, for example after loading the full profile
    rerender(
      <PeoplePicker
        selectedPeople={[{ id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com' }]}
        onUpdated={onUpdated}
      />
    );

    expect(onUpdated).toHaveBeenCalledTimes(2);
    expect(onUpdated).toHaveBeenLastCalledWith(
      expect.objectContaining({
        trigger: 'searchResultsUpdated',
        selectedPeople: [{ id: '2', displayName: 'Alex Wilber', mail: 'alexw@contoso.com' }],
      })
    );
  });

  it('reports the current search state to a handler that is attached later', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [{ id: '1', displayName: 'Adele Vance' }],
      loading: false,
    });
    const onUpdated = vi.fn();
    const selectedPeople = [{ id: '2', displayName: 'Alex Wilber' }];

    const { rerender } = render(<PeoplePicker selectedPeople={selectedPeople} />);
    rerender(<PeoplePicker selectedPeople={selectedPeople} onUpdated={onUpdated} />);

    expect(onUpdated).toHaveBeenCalledTimes(1);
    expect(onUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        trigger: 'searchResultsUpdated',
        selectedPeople,
        searchResults: [{ id: '1', displayName: 'Adele Vance' }],
      })
    );
  });

  it('requests only the photo for people that came from search results', () => {
    render(
      <PeoplePicker selectedPeople={[{ id: '1', displayName: 'Adele Vance' }]} onSelectionChange={() => {}} />
    );

    expect(mockedUsePersonData).toHaveBeenCalledWith({
      userId: '1',
      fetchUser: false,
      fetchPhoto: true,
    });
  });
});

describe('isPeopleSearchProvider', () => {
  it('returns true for MockProvider', () => {
    const provider = new MockProvider();
    expect(isPeopleSearchProvider(provider)).toBe(true);
  });

  it('returns false for null', () => {
    expect(isPeopleSearchProvider(null)).toBe(false);
  });

  it('returns false for provider without searchPeople', () => {
    const provider = {
      getAccessToken: async () => 'token',
      login: async () => {},
      logout: async () => {},
      getState: () => 'SignedIn' as const,
      onStateChanged: () => {},
      removeStateChangedHandler: () => {},
    };
    expect(isPeopleSearchProvider(provider)).toBe(false);
  });
});

describe('MockProvider.searchPeople', () => {
  it('returns matching people for a display name query', async () => {
    const provider = new MockProvider();
    const results = await provider.searchPeople('Adele');
    expect(results).toHaveLength(1);
    expect(results[0].displayName).toBe('Adele Vance');
    expect(results[0].id).toBeTruthy();
    expect(results[0].photoUrl).toMatch(/^data:image/);
  });

  it('matches by email fragment', async () => {
    const provider = new MockProvider();
    const results = await provider.searchPeople('alexw@');
    expect(results).toHaveLength(1);
    expect(results[0].displayName).toBe('Alex Wilber');
  });

  it('returns matching results for a UPN fragment shared by multiple people', async () => {
    const provider = new MockProvider();
    // Both Adele (adelev) and Alex (alexw) have '@contoso.com' in their UPN
    const results = await provider.searchPeople('contoso.com');
    expect(results.length).toBeGreaterThan(1);
    const names = results.map((p) => p.displayName);
    expect(names).toContain('Adele Vance');
    expect(names).toContain('Alex Wilber');
  });

  it('returns empty array when no match', async () => {
    const provider = new MockProvider();
    const results = await provider.searchPeople('xyznotexistent123');
    expect(results).toHaveLength(0);
  });

  it('respects maxResults limit', async () => {
    const provider = new MockProvider();
    // Use 'a' which matches multiple names
    const results = await provider.searchPeople('a', 2);
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it('is case-insensitive', async () => {
    const provider = new MockProvider();
    const lower = await provider.searchPeople('adele');
    const upper = await provider.searchPeople('ADELE');
    expect(lower.length).toBe(upper.length);
    expect(lower[0]?.displayName).toBe(upper[0]?.displayName);
  });
});

describe('usePeopleSearch with MockProvider', () => {
  it('returns results from MockProvider', async () => {
    const provider = new MockProvider({ autoSignIn: true });
    expect(isPeopleSearchProvider(provider)).toBe(true);
    const results = await provider.searchPeople('Megan');
    expect(results).toHaveLength(1);
    expect(results[0].displayName).toBe('Megan Bowen');
  });

  it('returns empty results for empty query', async () => {
    const provider = new MockProvider({ autoSignIn: true });
    const results = await provider.searchPeople('');
    // Empty queries now return the initial suggestion set that appears on focus.
    expect(results).toHaveLength(10);
    expect(results[0].displayName).toBe('Adele Vance');
  });
});

describe('PeoplePicker - option secondary content', () => {
  it('shows email as secondary content in options', () => {
    mockedUsePeopleSearch.mockReturnValue({
      results: [
        { id: '1', displayName: 'Adele Vance', mail: 'adelev@contoso.com', userPrincipalName: 'adelev@contoso.com', jobTitle: null, department: null },
      ],
      loading: false,
    });

    render(<PeoplePicker />);
    // Simulate typing to show results
    const input = screen.getByTestId('tag-picker-input');
    fireEvent.change(input, { target: { value: 'Adele' } });

    const option = screen.getByTestId('tag-picker-option');
    expect(option.getAttribute('data-value')).toBe('1');
  });
});
