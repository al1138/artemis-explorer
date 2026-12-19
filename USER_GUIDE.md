# Artemis Preset Explorer — User Guide

A browser-based tool for browsing, comparing, and transferring presets on the [Dreadbox Artemis](https://dreadbox-fx.com/artemis/) synthesizer.

---

## Quick Start

### 1. Use the right browser
- Use **Chrome** or **Edge** on a computer (Brave, Opera and Vivaldi work too).
- **Firefox and Safari will not work**: they cannot talk to the synth over MIDI. The page says so in a banner when it opens.

### 2. Connect the Artemis
1. Plug the Artemis into the computer with a **USB cable** (presets only travel over USB, not the DIN MIDI sockets).
2. Open the page. The browser asks for permission to use MIDI devices: click **Allow**.
3. In the bar at the bottom, IN and OUT should both show **Artemis (Dreadbox)**. They are picked automatically; if not, choose them in the two menus.

If the Artemis is not listed, unplug and replug the USB cable and reload the page.

### 3. Back up your synth (do this first)
1. Click **Backup Artemis** in the bottom bar.
2. On the Artemis: Menu → **EXPORT** → **BANK A**. The letter A turns green on screen.
3. Repeat for BANK B to BANK H, in any order.
4. After the eighth bank a `.zip` backup downloads by itself. Keep it somewhere safe.

The synth cannot be asked for its presets: every export has to be started from its own menu.

### 4. Browse, rate and sort
- Click a bank tab (A–H), then a preset. The **Up / Down arrow keys** also move through the list.
- Click the **stars** to rate a preset, and use the menus next to them to set its style (Bass, Lead, Pad…) and its origin (Factory, Personal, Purchased).
- Filter the list by rating, style or origin with the menus under the search box.

### 5. Make the Artemis follow the editor
1. On the Artemis, in the global menu, set **PC IN** and **CC IN** to **ON**.
2. In the bottom bar, tick **Follow** and set **CH** to the MIDI channel of your Artemis (any channel works if the Artemis is set to OMNI).
3. Select a preset: the Artemis loads the same bank and slot.
4. Move a slider or a knob: the change is sent to the Artemis at once, so you hear it while you play.

An edit made this way only changes the sound currently playing. Press **Save** on the Artemis to keep it there.

### 6. Send a single sound to the Artemis
Select a preset and click **Send Preset**. It is playable at once, but the Artemis screen does not change; press **Save** on the synth to store it in a slot.

**Send Bank** overwrites all 64 presets of a bank on the synth. Make a backup first.

### Good to know
- Your library (banks, stars, styles) is stored **in your browser, on your computer**. It is not uploaded anywhere, and it is not shared between browsers or computers.
- Clearing your browser data erases it. Use **Library → Download backup** regularly, and **Restore backup** to load it on another computer.
- After changing sounds on the Artemis, export that bank again: the editor updates its copy and keeps your stars and styles.

---

## Getting Started

Open the app in Chrome or Edge; other Chromium browsers such as Brave or Opera work too. Firefox and Safari cannot talk to the Artemis: the page then opens with a warning banner, and only browsing presets and loading files work.

The app loads the Dreadbox factory banks automatically on startup. If they are available, bank tabs will show a cyan **F** badge and a green dot.

---

## Bank Tabs

Eight bank tabs (A–H) run across the top of the screen.

| Indicator | Meaning |
|-----------|---------|
| Green dot | Bank is loaded |
| Cyan **F** badge | Factory preset bank |
| Green **U** badge | User-loaded bank |
| Bold/highlighted | Currently active bank |

Click any bank tab to switch to it. If the bank is empty you will see an empty state with options to load presets.

---

## Loading Presets

### Load .syx file
Click **Load .syx** or drag and drop one or more `.syx` files onto the window. The app reads the SysEx data and loads it into the appropriate bank slot.

- Files named with a bank letter (e.g. `bank-a.syx`, `mypresets_B.syx`) are placed in that bank.
- Files without a recognizable bank letter go into the first empty bank slot.
- A bank file may contain up to 64 presets.

### Load Factory
Select a bank tab and click **Load Factory** to fetch the Dreadbox factory preset file for that bank. Requires an internet or local server connection to the `.bin` files.

### Receive from Artemis via MIDI
See the [MIDI — Receive](#receive-from-artemis) section below.

---

## Preset Sidebar

The sidebar on the left lists all 64 presets in the active bank.

- **Filter box** — type to filter by name or play mode.
- **Mini bars** — a small visualization of cutoff, resonance, attack, and release.
- **Mode badge** — shows POLY, MONO, UNI, TRI, or DUO.
- **Left-click** a preset to select it and view its details.
- **Right-click** a preset to add it to the compare selection (up to 3).

---

## Views

Switch between views using the **Detail / Panel / Table / Compare** tabs in the header. The app opens on the Panel view.

### Detail View

Shows all parameters for the selected preset, organized into collapsible cards:

| Card | Parameters |
|------|-----------|
| VCO — Oscillators | Wave/Morph, Mix, Sub/Noise, Sync, VCO2 Tune, Detune, Glide, PW, FM |
| VCF — Low Pass | Cutoff, Resonance, Poles, Key Track, Env Amount, Filter FM |
| VCF — High Pass | Cutoff, Resonance |
| Env — Amplitude | Attack, Decay, Sustain, Release |
| Env — Filter/FM | Attack, Decay, Sustain, Release |
| LFO 1 | Rate, Fade In, Wave, VCO Target, VCO/VCF amounts |
| LFO 2 | Rate, X-Mod, Wave, Sync, Morph/PW amounts |
| Global | Play Mode, Legato, Glide, Drive, Spread, Level, BPM, Instability, Amp Velocity |
| FX — Distortion/Modulation/Delay/Reverb | Algorithm, Mix, and algorithm-specific parameters |
| Seq / Arp | Type, length, gate, step grid with notes and ties |

Click a card header to collapse or expand it.

**Modulation Matrix** — below the cards, tabs show the routing for each modulation source: Mod Wheel, Velocity, Aftertouch, CC74, and Key Track. Presets from firmware 1.2.0 also have LFO 1, LFO 2, Amp Env, and Filter Env. A small orange dot on a tab means that source has active (non-zero) routing. The amounts are changed in the Panel view (**MOD MATRIX**).

**Editing** — every setting can be changed straight away: sliders for amounts, menus for choices, ON/OFF buttons for switches; click the preset name to rename it. See [Edits and leaving the page](#edits-and-leaving-the-page).

### Panel View

Shows the selected preset on a drawing of the Artemis front panel: each knob, slider and button sits where it is on the machine and shows the value the preset stores. A small screen above each knob and slider shows its value, a coloured arc or line marks the amount, and red LEDs show the switches that are on.

As on the machine:

- **ENV** shows both envelopes side by side: the filter/FM envelope (FILTER · FM), then the amplitude envelope (VCA), four sliders each. On the machine they share four sliders, switched with the VCA button.
- **FX** — below the panel, each of the four effects (DISTORTION, MODULATION, DELAY, REVERB) has its own five knobs, all shown at once: the four settings of its current algorithm, then its mix. A knob the algorithm does not use is dimmed. On the machine they share sliders 1 to 5, switched with DIST / MOD / DELAY / REV.

Around **WAVE**, the three shapes it blends are drawn where they sit on the knob, as the Artemis manual gives them: sawtooth (fully left), square (centre), triangle (fully right). The one nearest the knob is lit.

Moving the controls:

- **Knobs and sliders** — drag up or down. Hold **Shift** for fine moves. **Double-click** a control centred on 0 (VCO2, SUB · NOISE, the bipolar effect settings such as damping or pitch, and every modulation amount) to put it back at 0, and the LEVEL menu value to put it back at 0 dB. You can also click a control and use the arrow keys (Shift: finer; Page Up / Page Down: bigger steps; Home / End: lowest / highest).
- **Buttons** (1/2, WAV, SYNC, ENV, 12DB, TRK, NOISE) — each click steps to the next value; Shift-click goes back. The current value of a multi-way button is printed under it.
- **An effect's name bar** (its algorithm is shown on the right, in violet) — click for the next algorithm (Shift-click: the previous one).

**MENU** — the strip below the panel holds the settings the Artemis keeps in its menu: play mode, legato, glide, drive, preset level, BPM, instability, amp velocity and delay BPM sync. Click a choice to step through it (Shift-click: back); drag a number up or down, or click it and use the arrow keys. VCO1 TUNE is shown but cannot be changed yet (the exact format the machine expects is not established).

**MOD MATRIX** — as on the Artemis, pick a modulation source, then set its amounts with the panel controls:

1. Click a source: LFO 1, LFO 2, VCA EG, Filter EG, Velocity, Modwheel, Aftertouch, Key Track or CC74. Its LED lights and the screen shows *MOD · source*. For the LFOs, clicking the **LFO 1** or **LFO 2** title at the top of the panel does the same.
2. Every knob and slider now shows how much that source moves it, from −100 to +100, and dragging sets that amount. Double-click a control to set it back to 0. Each effect and each envelope has its own controls here too.
3. What the source cannot reach (the buttons, the menu) is dimmed.
4. Click anywhere else (a dimmed control, an empty part of the panel, the rest of the page), or press **Esc**, to return to the sound. Clicking the source again does the same. The panel buttons (another source, an effect's algorithm) keep the matrix open.

An orange dot on a source marks the ones that already move something in this preset.

**LFO rings** — a coloured ring around a knob or slider shows that an LFO moves it: **yellow for LFO 1**, **blue for LFO 2** (both rings when both do). Hover the control to read the amounts. The rings show in every mode, and the LFO's amounts take its colour while it is picked in the matrix.

Edits behave as in the Detail view: they mark the preset as edited and are saved in the library, and with **Follow** on they are sent to the Artemis as you move the control. Modulation amounts are the exception: the Artemis cannot receive them while you play, so use **Send Preset** to hear them. The sequencer is shown in the Detail view only.

### Edits and leaving the page

There is no edit mode: every setting can be changed in the Detail and Panel views. Each edit is saved in the library, in this browser, as you make it, so it is still there after a reload.

The orange **●** next to a preset (and on its bank tab) means the edit has not yet reached the Artemis or a file. It goes away when you **Send Preset** (or press Cmd+S), **Send Bank**, **Download All**, or download the bank or the library. While any preset has one, the browser asks you to confirm before you close or reload the page. The question is worded by the browser (for example *Leave site? Changes you made may not be saved*): a page cannot show its own question there. Leaving is safe for your library; what you would leave behind is only the sending.

### Table View

Displays all presets in a sortable table. Click any column header to sort; click again to reverse. Use the mode filter chips (ALL / POLY / MONO / etc.) to narrow the list. Click any row to select the preset and jump to it in the sidebar.

### Compare View

After right-clicking 2 or 3 presets in the sidebar, the Compare view shows their parameters side by side. Parameters that differ between presets are highlighted in orange.

---

## Library

Everything you bring into the app is kept in the **Library**, stored in your browser, so it is still there after a reload.

- A bank received from the Artemis is saved as `Bank A · <date> <time>`; a bank loaded from a file is saved under the file's name.
- A bank received again **updates** its copy instead of adding a new one (see [Keeping the library up to date](#keeping-the-library-up-to-date-with-the-artemis)).
- A factory bank joins the library (as `Factory A`, ...) the first time you edit or rate one of its presets.
- The name of the bank shown in the current tab is displayed above the preset list.

Click **Library** in the header to see all saved banks. For each one you can:

| Button | What it does |
|--------|--------------|
| **Open in A** | Shows the bank in the current tab. The bank that was there stays in the library. |
| **Rename** | Gives the bank a name of your own ("Purchased pack X", "My sounds"). |
| **.syx** | Downloads that bank as a `.syx` file. |
| **Delete** | Removes the bank, its stars and its styles for good. |

**Load Factory** puts the factory bank back in the current tab; the bank it replaces stays in the library.

### Backing up the whole Artemis

**Backup Artemis** (in the MIDI bar and in the Library panel) saves all eight banks in one go:

1. Connect the Artemis by USB and click **Backup Artemis**. The app selects the Artemis input and starts listening.
2. On the Artemis, open the menu, go to **EXPORT** and choose **BANK A**. Its letter turns green in the app.
3. Repeat for **BANK B** to **BANK H**, in any order.

Each bank is filed in the library as it arrives (a bank already there is updated, keeping your stars, styles and origins), and the backup `.zip` downloads by itself after the eighth. The exports have to be started on the machine: the Artemis has no command to export on request. A bank that arrives cut short is not kept; export it again.

### Keeping the library up to date with the Artemis

The app and the Artemis cannot stay in sync by themselves: the machine sends nothing when you save a sound on it, and it cannot be asked for its content. What you do instead is export again the bank you changed (or run **Backup Artemis** for all eight). The app then updates the copy it already has of that bank:

- **Stars, styles and origins are kept** on every preset still in the bank, including presets you moved to another slot.
- A preset you retouched on the machine keeps its stars and style; a brand-new sound arrives unrated.
- The bank keeps its origin, its place in the tabs, and, if you renamed it, its name. An automatic name (`Bank H · <date> <time>`) gets the new date.
- The status line sums up the update, e.g. `Bank H updated in the library: 2 new, 1 changed, 61 unchanged`.

When the update would replace or drop a sound the library holds (a preset retouched since, or one no longer on the machine), the app lists them and asks first: **OK** updates the bank, **Cancel** leaves it as it is and adds the received bank as a new one.

Nothing goes the other way: stars, styles and origins exist only in the app, and a preset edited in the app reaches the machine only with **Send Preset** or **Send Bank**.

### Backing up the library

The library exists only in this browser, for this web address. Clearing the browser's data erases it.

- **Download backup (.zip)** saves every bank as a `.syx` file plus `library.json`, which holds the names, stars and styles.
- **Restore backup** reads such a `.zip` back. Banks already in the library are replaced by the backup's version, after confirmation.

### Stars and styles

- Click the stars next to a preset's name to rate it from 1 to 5. Click the current rating again to clear it.
- In the **Table** view, the ★, Style and Origin columns can be sorted.
- Below the search box, three menus filter the list by minimum rating, by style, and by origin or pack name. The search box also matches styles.

**Style** says what kind of sound a preset is: Sub Bass, Bass, Lead, Sync Lead, Aggressive Lead, Pad, Ambient Pad, Evolving Pad, Drone, Keys, Pluck, Stab, Motion, Poly.

- To change it, select the preset and pick a style in the first menu right of the stars.
- **Auto** goes back to the guess made from the sound's settings (voice mode, envelopes, filter, LFOs, effects). It is a guess: correct it when it is wrong.
- A sequence or arpeggio stored with the preset does not change its style. It is shown as `SEQ` or `ARP` next to the style.

**Origin** says where a sound comes from: Factory, Personal or Purchased.

- For a whole bank: open **Library** and use the menu on the bank's line.
- For one preset that differs from its bank (your own sound saved in a factory bank): select it and use the second menu right of the stars. Its first entry, `Bank · ...`, follows the bank again.
- Choosing **Purchased** asks for the name of the sound pack, for example `Creatures (Limbic Bits)`. The name is optional.
- The preset list shows the origin as a badge: **F**, **P** or **$**. Hover the badge to see the pack name. The search box and the origin filter also find presets by pack name.

**Marking a pack you bought.** Rather than marking presets one by one:

1. Open **Library** and click **Mark a purchased pack…**.
2. Choose the `.syx` file that came with the pack.
3. Type the pack's name.

The app then looks through every bank of the library. A bank made mostly of the pack's presets is marked Purchased as a whole. In the other banks, it marks the presets that sound exactly like one of the pack's (even renamed) and those that carry a pack preset's name and have only been tweaked. A preset that merely shares a name with a pack preset but is a different sound is left alone, and so are presets you gave an origin of their own. The pack file itself is added to the library as a bank, so the original sounds are part of your backup.
- The app cannot tell by itself where a sound comes from. A bank received from the Artemis or loaded from a file starts as "Origin unknown"; the bundled factory banks are marked Factory.

Stars and styles are stored beside the presets, never inside them: nothing extra is sent to the Artemis.

## MIDI

Click the **MIDI** button in the header to open the MIDI panel. This requires Chrome or Edge with SysEx access granted.

When the Artemis is connected by USB, the app selects it by itself for both the input and the output, including when you plug it in after opening the page. You can still pick another port in the menus.

### Receive from Artemis

1. Check that your Artemis is selected in the **INPUT** dropdown (it is chosen automatically when connected).
2. Click **Start Listening**.
3. On your Artemis, trigger a preset export or bank export from the front panel.
4. The app shows progress as SysEx messages arrive.
5. After a brief pause the data is parsed and loaded automatically.

**Single preset** — loads into the currently selected bank slot (shown in the status line while listening). The slot flashes green when received.

**Bank dump** — all 64 presets load into the bank identified in the SysEx header (or the first free bank if unidentified). If the library already holds a copy of that machine bank, the copy is updated and keeps its stars, styles and origins.

Click **Stop Listening** to stop, or **Clear Buffer** to discard buffered messages without processing them.

### Send to Artemis

1. Select your Artemis from the **OUTPUT** dropdown.
2. Use the sidebar to select the preset or bank you want to send.
3. Click **Send Preset** or **Send Bank**.

**Send Preset** — sends the currently selected preset to the Artemis in preview mode. The Artemis loads it into temporary memory; use the front panel to save it if you want to keep it.

**Send Bank** — sends all 64 presets from the active bank. The Artemis will prompt you to choose which bank slot to load into before saving.

---

### Follow: recall on the Artemis the preset you select

Tick **Follow** in the MIDI bar (OUT side). From then on, selecting a preset in the app makes the Artemis load the preset it holds in the same bank and slot, and show its name.

- On the Artemis, set **PC IN** and **CC IN** to ON in the global menu, and choose its MIDI channel in the menu next to the box (any channel works when the Artemis is on OMNI).
- The app sends CC 0 (Bank Select) and a Program Change; it does not send the sound. What you hear is the machine's own preset, so this assumes the bank on screen is an up-to-date copy of the Artemis (see [Keeping the library up to date](#keeping-the-library-up-to-date-with-the-artemis)).
- A bank received from the Artemis recalls its own machine bank, whichever tab it is shown in. Any other bank stands for the bank of its tab.
- Nothing is written on the machine, but a tweak you have not saved there is replaced by the recalled preset.
- Clicking a bank tab (or opening a bank from the Library) recalls the first preset of that bank on the Artemis.
- The bank is sent when it changes, followed by the preset a third of a second later (the Artemis ignores a Program Change that comes right after a Bank Select); within a bank the preset goes at once. If you change bank on the Artemis itself, click the bank's tab here to bring the two back together.
- The box and the channel are remembered.

**Editing with Follow ticked.** Change a setting: the app also sends it to the Artemis as a MIDI CC, so you hear the change at once, as if you had moved the control on the panel.

- The edit is kept in the app's library. On the Artemis it only changes the sound being played: press **Save** on the machine to keep it there, otherwise it is gone when another preset is loaded.
- A CC has 128 steps, so a value set from the app is slightly coarser on the machine than in the app (BPM moves in steps of about 2).
- Not sent, because the Artemis has no CC for them: the sequencer and arpeggiator, the modulation matrix, and the delays' BPM Sync.

## Export

Click **Download All** to export all loaded banks as a `.zip` file containing one `.syx` file per bank, ready to back up or share.

---

## Keyboard / Browser Tips

- **Up / Down arrows** select the previous or next preset of the list, as filtered. With **Follow** ticked the Artemis changes preset at the same time. The arrows are left alone while you type in a field or use a menu.
- **Cmd+S** (Ctrl+S on Windows and Linux) sends the selected preset to the Artemis, like **Send Preset**, and clears its orange **●**. Your edits are already saved in the library as you make them, so this is the only saving left to do; without an Artemis output port selected, the shortcut just says so. As with Send Preset, press **Save** on the Artemis to store the sound in a slot.
- **Cmd+Z** (Ctrl+Z) undoes the latest edit of the selected preset; press it again to go further back, as far as the first edit of this session. A drag, or a quick run of arrow keys on one control, is undone in one step. In the name field, Cmd+Z is the field's own undo.
- **Cmd+0** (Ctrl+0; the 0 key, à on a French keyboard) returns the selected preset to its last saved state: as it was loaded, or as it was last sent to the Artemis or downloaded. Its orange **●** goes away. Cmd+Z takes this back. The history lasts until the page is reloaded.
- **Cmd+D** (Ctrl+D) duplicates the selected preset, with its stars, style and origin, into the first free slot of its bank after it (then from the start of the bank). A free slot is one that holds the init sound, unnamed and with no modulation: the sound of the unused factory slots (C39 to C64, and banks D to H). The copy is selected and sent to the Artemis's temporary memory; then press **Save** on the Artemis and choose the slot the status line names (with **Follow** on, the Artemis is already on that slot). The Artemis cannot be told by MIDI to write one slot, hence this last step. The free slot is found in the app's copy of the bank: keep it up to date with a backup (Backup Artemis) so that it matches the machine.
- The app is entirely client-side — no data leaves your browser except via MIDI.
- Multiple `.syx` files can be dropped at once to load several banks in one go.
- The app works offline once loaded (factory banks require a server connection).
- If MIDI ports are not appearing, disconnect and reconnect the USB cable and refresh the browser.
