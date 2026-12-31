---
'@devsym/graph-toolkit-react': minor
---

Make the person card usable in Teams tabs and translatable, and fix its hover behavior.

- `Person`: a card with `personCardInteraction="hover"` no longer opens, and then stays open, when the pointer only passes over the person and leaves before the delay has passed.
- `Person` and `PersonCard`: the chat, call and email links open in a new window. Before, they opened in the current frame, which does not work inside a Teams tab and replaced the app in the browser.
- New `personCardLinkTarget` prop on `Person` (`linkTarget` on `PersonCard`) sets where the email and phone links open. Set `_self` to keep them in the current frame, as before this release. The chat link always opens in a new window.
- New `onPersonCardAction` prop on `Person` (`onAction` on `PersonCard`) is called when a contact action is selected. Call `event.preventDefault()` to handle the action yourself, for example with the Teams JavaScript SDK.
- New `personCardStrings` prop on `Person` (`strings` on `PersonCard`) translates the card. Texts that are left out stay in English.
- Documentation: the card's job title, department, office location and phone numbers of other people need `User.Read.All`, not `User.ReadBasic.All`, and their presence needs `Presence.Read.All`.
