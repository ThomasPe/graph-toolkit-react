---
'@devsym/graph-toolkit-react': minor
---

Fix the remaining findings from the codebase review.

**Providers**

- `TeamsHostedProvider`: tokens returned without an expiry are no longer reused until sign-out (the expiry is read from the JWT, or the token is reused for a few minutes); `expiresAt` may be an ISO date string or epoch seconds as well as milliseconds or a `Date`; concurrent `getAccessToken()` calls share one exchange; a request that finishes after `logout()` is rejected instead of signing the provider back in, and `getAccessToken()` is rejected after `logout()` until `login()` is called again; a `login()` that fails because of a sign-out no longer ends the session of a newer `login()`.
- `MsalBrowserProvider`: concurrent token requests that need interaction start a single redirect. New `onInteractionRequired` option (third constructor argument) runs before the page is left and can prevent the redirect by returning `false`; after `false` it is not called again for the same scopes until `login()` is called. MSAL's `interaction_in_progress` error is passed on unchanged unless this provider started the redirect, so an abandoned interaction is not reported as a redirect in progress.
- `IProvider`: new optional `removeStateChangedHandler`, called by `GraphProvider` on unmount.
- `MockProvider`: `mockUserId` now selects the mock person that `me` resolves to.

**Person data and caching**

- A cached user is only reused when it holds every requested field, so a person card opened after a plain `Person` no longer misses phone numbers.
- Throttled or failed photo and presence requests are retried after about a minute instead of being cached as "none" for the full time-to-live. A missing photo (404) is still cached.
- Identical person loads that overlap share one set of Graph requests. Requests that were not sent yet are skipped once every component waiting for them has unmounted.
- `usePersonData`: new `fetchUser` and `enabled` options. `Person` no longer loads anything when `personDetails` is supplied, and shows presence supplied through `personDetails`.
- An inline `personCacheOptions` object on `GraphProvider` no longer reloads every person on each render.

**People and PeoplePicker**

- `usePeopleList` no longer re-requests each user returned by a list call; it loads only the missing photo and presence, through the person cache and at most six people at a time.
- `PeoplePicker` requests only the photo for search results instead of the full user.
- `usePeopleList` reports an error when none of the `userIds` can be loaded instead of an empty list.
- `usePeopleSearch` reports `loading` while a search is debounced, so "No people found" and results of an unrelated earlier query are not shown too early.
- `maxPeople` and `maxResults` are clamped to a valid `$top` value; people without any identifier get distinct placeholder IDs.

**Components**

- `onUpdated` on `Person`, `People` and `PeoplePicker` is called when the reported data changes, not on every render, so inline props combined with a handler that sets state no longer loop. A handler that is attached after the data loaded receives the current state, and `PeoplePicker` compares people by their fields, so refreshed details of the same people are reported.
- Do Not Disturb is shown as `do-not-disturb` in `Person` and `People`, matching `PersonCard`. `PersonCard` shows an unknown presence as offline, matching the other two.
