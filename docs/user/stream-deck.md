# Stream Deck

Put usage limits, thread status and quick controls on an Elgato Stream Deck. Bonfire drives the deck directly, so Elgato's Stream Deck app is not needed.

Available in the desktop app and in Chromium browsers such as Chrome and Edge. Safari and Firefox can't reach USB devices. Off by default.

## Setup

1. Quit Elgato's Stream Deck app if it is running. Only one app can use the deck at a time.
2. Plug the deck into the computer you are using Bonfire on, even when the environment runs on another machine.
3. Turn on **Settings → Stream Deck → Use a Stream Deck**. The desktop app connects on its own. In a browser, press **Connect** and pick the deck.

The deck works while a Bonfire window is open, and shows its logo again when you turn the setting off. With several windows open, one of them drives the deck.

On a 15-key deck, the top row shows Claude’s session limit, Codex’s weekly limit, Antigravity’s session limit and a 24-hour token graph. The middle row holds five thread keys. The bottom row has Revert, Send/Stop, Dictation and Clear. Dictation starts with **Send on release** enabled. Smaller decks split these rows across pages.

## What the keys do

Keys that act on a thread act on the thread on screen. They stay dark when there is nothing to do, so an approval key can't answer a request you can't see.

- **Usage limit**: how much of a provider's 5-hour or weekly limit is left and when it next resets. It counts every account of that provider together, as the Usage page does, including accounts from limit sources such as CLIProxyAPI. Choose a named limit such as **Weekly · Fable** to pin it to that provider. You can also enter a custom limit ID. Press the key to see every reported limit for that provider, including weekly and model-specific limits such as Fable. Press a limit there to refresh it. If an account has an available reset, select it and confirm **Use reset** to spend one credit. **Back** cancels the confirmation or returns to your layout.
- **Usage graph**: usage over time as the Usage page charts it, a line per provider, with the total above it. Press it for a page of options (cost or tokens, and 24 hours, 7, 30 or 90 days), then **Back** to return. Select the graph key in **Settings → Stream Deck → Keys** to edit its metric and period. Each graph remembers its own choices, whether you change them in Settings or on the deck. The graph re-reads usage every 10 minutes and when you change the span.
- **Context window**: how full the thread's context is.
- **Threads needing you**: counts threads with a request, a failure or an unread result. Press to open the most urgent one.
- **Open a thread** shows a short title and a status icon. A blue background marks the open thread or selected usage option. A grey chat bubble means the thread is idle. A green check means the thread finished and has an unread result. Threads waiting on you come first, followed by the rest in order of when you last messaged them. Working threads are left out. Press a thread to open it. Press the open thread again for **Settle**, **Pin** or **Unpin**, and **Snooze** when available. Snooze opens a page with **1 hour**, the presets configured for the thread’s environment, and **Indefinitely**. Each timed option shows the wake time. **Back** returns to thread actions. When more threads are available, quickly tap two thread keys in the same row, right to left for the next group or left to right for the previous one. A counter on the first thread key shows your place.
- **Answer an approval** opens the pending request on the deck. Tap the request text to read the next part of a long request. Choose a response, or press **Back** to leave it pending. Tapping a selected thread with a shield opens its pending request directly. **Back** returns to thread actions. In Settings you can assign a fixed decision to a dedicated key.
- **Answer a question**: picks one option of a single-choice question. Other questions are answered in the app.
- **Send a reply**: sends a message you wrote, such as "Continue."
- **Run a command**: presses a command's keyboard shortcut, so the command needs one in [Keybindings](./keybindings.md). Holding the key holds the shortcut.
- **Send the message, or stop**: sends what you have typed in the composer. While the thread is running it stops the run instead.
- **Dictation** uses the microphone configured in Voice settings. Hold to record and release to finish. The bars below the mic show the input level while recording. Double-tap for hands-free dictation, then tap once to finish. A single tap while idle opens the key’s **Send on release** setting. With it enabled, finishing either way sends the draft. With it off, the transcript stays in the composer. Press **Back** to return.
- **Clear the message** empties the composer. During dictation it discards the recording and keeps your existing draft.
- **Revert last step** opens a confirmation page. Choose **Revert** to rewind the last turn and return its prompt to the composer, keeping your file changes. Choose **Back** to cancel.
- **Stop the agent** and **Turn the page**.

## Changing the layout

Select a key under **Settings → Stream Deck → Keys** to change what it does. Drag a key onto an empty slot to move it, or onto another action to swap them. The preview shows what the deck shows. Add pages with **+**, and give each page a **Turn the page** key so you can leave it. **Reset keys** brings back the default layout.
