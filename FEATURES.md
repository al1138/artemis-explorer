# Artemis Preset Explorer — Feature Backlog

Status key: ✅ Done · 🔜 Next · 📋 Planned · 🔭 Long-term

---

## ✅ Completed

- Bank browser (A–H tabs, factory/user badges)
- Preset sidebar with search, mini bars, mode badges, heuristic classification
- Detail view (collapsible cards: VCO, VCF, envelopes, LFOs, FX, Seq/Arp, global)
- Modulation matrix (5 sources, non-zero assignments highlighted)
- Panel view — the preset on an SVG drawing of the front panel, a value readout above each knob and slider; VCA and effect page buttons as on the machine; MENU sub-panel (play mode, legato, glide, drive, level, BPM, instability, amp velocity, delay sync); MOD MATRIX: pick a source, the knobs and sliders set its amounts
- Always editable (no Edit mode); the browser asks before leaving while edits are not sent or downloaded; Send / Download clear the edited marks
- Table view (sortable, filterable by play mode)
- Compare view (right-click 2–3 presets, diffs in orange)
- Drag-and-drop / file picker `.syx` import
- Load Factory button (fetches factory `.bin` per bank)
- Download All (zip of all loaded banks as `.syx`)
- Web MIDI receive — bank dump (65 messages) and single preset (2 messages)
- Web MIDI send — Send Preset (audition) and Send Bank (with destination prompt)
- In-app user guide (? button → modal)
- GitHub issues link in header
- TypeScript + Vite + Vitest + GitHub Actions CI/CD
- Regression test: all HTML onclick handlers verified against window exports
- Preset editing — sliders, dropdowns, toggles, name input; per-preset dirty dot (orange ●) in sidebar; bank tab dirty badge
- MIDI footer bar — persistent bottom strip replacing floating panel; IN/OUT sections with connectivity dots (red/green); buttons disabled until port selected
- Firmware 1.2.0 compatibility — presets upgraded to `format_schema` 2 on send and download; four new modulation sources and the two new BBD effects shown
- Effect settings editable (algorithm, mix and per-algorithm settings are written inside their effect block); bipolar sliders for -1..1 parameters; Seq/Arp shown read-only
- Send Bank refuses an incomplete bank; non-ASCII preset names are escaped so they can be sent over SysEx
- Library — banks kept in the browser (IndexedDB) under a name, restored on reload; open in any tab, rename, delete, download; backup and restore as one .zip (`library.json` + one `.syx` per bank)
- Backup Artemis — guided capture of all eight banks into the library, then automatic .zip download; back-to-back exports are split per bank and interrupted banks are rejected
- Warning banner when the page opens in a browser that cannot reach the Artemis (Firefox, Safari)
- Artemis ports selected automatically for MIDI IN and OUT when connected
- Live edit — with Follow on, an edit is sent to the Artemis as a MIDI CC (CC list of the 1.2.0 manual: knobs, switches, effect algorithms and their five sliders)
- Up / Down arrow keys walk the preset list, as filtered
- Follow — selecting a preset recalls the same bank and slot on the Artemis (CC 0 Bank Select + Program Change, chosen MIDI channel); off by default, remembered
- Update from the Artemis — a bank exported again updates its library copy instead of duplicating it; stars, styles and origins follow each preset (same slot, moved, or retouched); asks before replacing or dropping a sound
- Pack names for purchased sounds, and "Mark a purchased pack…": the pack's .syx file is used to find and mark its presets across the library (identical sound, or same name and only edited)
- Origin (Factory / Personal / Purchased) per bank, overridable per preset; badge, filter and table column
- Style classifier describes the sound only (a stored sequence no longer makes everything "Sequence"); filter-envelope plucks, bass/lead told apart by the register of stored sequence notes; SEQ / ARP shown as a separate marker
- Stars (1–5) and style per preset, stored beside the presets (never sent to the machine); filters in the sidebar, columns in the table view
- Sidebar preset names no longer include category suffix (badge already shows it)
- Panel view by default; both envelopes side by side; each effect with its own five knobs and algorithm bar; sawtooth / square / triangle drawn round WAVE
- LFO rings — a knob or slider moved by LFO 1 (yellow) or LFO 2 (blue) is ringed in that colour; the LFO titles open their page of the mod matrix; a click elsewhere or Esc leaves it
- Double-click puts a control centred on 0 back at 0 (LEVEL: 0 dB)
- Shortcuts — Cmd+S send the preset, Cmd+Z undo (a drag is one step), Cmd+0 back to the last saved state, Cmd+D duplicate into the next free slot (init sound) and send it

---

## 🐛 Known Bugs

### MIDI connectivity dots don't go red on device power-off
The IN/OUT dots correctly turn green when ports are selected, but do not reliably
turn red when the Artemis is powered off. Chrome fires `onstatechange` but port
state in `midiAccess.inputs`/`outputs` maps appears stale at the time of the
callback even with `setTimeout(0)` deferral. Root cause is a Chrome Web MIDI
quirk. Workaround: re-select ports manually after reconnecting.

---

## 🔜 Near-term

### Librarian features
- Rename presets (edit `name` field in sidebar or detail header)
- Copy/paste preset between slots and banks
- Reorder presets by drag-and-drop in the sidebar

### Unsaved changes warning
- `beforeunload` prompt if dirty banks: "You have unsaved changes. Download your banks before leaving."

---

## 📋 Medium-term

### Keyboard navigation
- `↑` / `↓` arrows to move through preset list
- `Escape` to close open panels (MIDI, help modal)
- `A`–`H` to switch bank tabs

### Export single preset
- Button in detail view header (or right-click menu) to download the selected
  preset as a standalone `.syx` file, useful for sharing individual sounds.

### Patch sharing via URL
- Compress a single preset's JSON to base64 and store in the URL hash (`#preset=…`)
- Anyone opening that URL sees the preset loaded automatically
- Zero backend required

### Cross-bank search
- Global search across all loaded banks, not just the active one
- Results show bank letter + slot, clicking navigates there

### Embedded presets in HTML for offline use
- "Download Offline Copy" bakes current preset data into a self-contained HTML file
  that works from `file://` without a server (no fetch for `.bin` files)

---

## 🔭 Long-term

### Patch hub
- Browsable community preset library
- Upload, tag, search, download individual presets
- Needs a backend (Firebase / Supabase / GitHub-backed JSON store)
- Dreadbox team expressed interest in collaboration here
