# Accessibility

**English** · [Português (Brasil)](accessibility.pt-BR.md)

Tenebrisona should work for every Keeper, also in a dark and noisy room. The goal is [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. Nobody has audited the app against it yet, so this page also says what we do not know.

## What the app does

- **Keyboard.** Everything can be reached without a mouse, and the focus is always visible. The keys are in [Shortcuts and help](guide/shortcuts-and-help.md).
- **Shortcuts that do not get in the way.** In **Settings > Library & Shortcuts > Keyboard shortcuts**, letters and numbers can require `Alt`, or be turned off. This helps whoever dictates.
- **Color is never alone.** A state also has a text, an icon or a shape. The goal for contrast is 4.5:1 in texts and 3:1 in controls.
- **Less movement.** The app follows the animation effects of Windows. **Settings > System & About > Animations** can also reduce them only in the app.
- **Two languages.** The whole interface exists in English and in Brazilian Portuguese.

## Known limits

- **Screen readers.** Prep and Live were never tested by hand with Narrator, NVDA or JAWS. The long list of the Liber Azathoth only keeps the rows near the view on the page, and the reading mode of Narrator may not follow it.
- **Contrast themes of Windows.** The app has no styles of its own for them, and they were not tested.
- **Long names in Live.** They end in an ellipsis. The whole name is in the tooltip.
- **3D movement of sounds.** It only convinces with headphones. On speakers, what remains is the passage from one side to the other.
- **Automatic tests.** They measure the contrast of the texts over covers, but no tool looks for accessibility problems in the other screens.

## Tell us about a problem

Use the [accessibility form](https://github.com/Tenebrisona/tenebrisona-app/issues/new?template=accessibility.yml), in English or Portuguese. Say which assistive technology you use and what you could not do. A problem that keeps someone from running a session comes before the others.

## When you change the interface

1. Use the screen only with the keyboard, from 800x600.
2. Look at it with the animations reduced.
3. Give a name to every button that only has an icon, and a text to every state that has a color.
4. Say in the pull request what you checked, and with which screen reader, if any.

The visual rules are in [DESIGN.md](../DESIGN.md).
