import { decodeSyxMessage, groupDumps } from './dump';
import { buildSyx, buildBankSyx, splitSyxMessages } from './sysex-builder';
import { recallMessages, BANK_SETTLE_MS } from './program';
import { artemisPortId } from './ports';
import type { PortInfo } from './ports';
import type { ArtemisPreset, BankLetter } from './types';

const BANK_LETTERS: BankLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const INTER_MESSAGE_DELAY_MS = 10;

// Callbacks set by main.ts
export interface MidiCallbacks {
  /**
   * `identified` is false when the dump did not say which bank it is and a
   * free tab was picked. May return a line to show instead of the default one.
   */
  onBankLoaded: (letter: BankLetter, presets: ArtemisPreset[], identified: boolean) => string | void;
  onPresetLoaded: (letter: BankLetter, slot: number, preset: ArtemisPreset) => void;
  onStatus: (html: string) => void;
  getActiveBank: () => BankLetter | null;
  getActivePresetIdx: () => number;
  isBankLoaded: (letter: BankLetter) => boolean;
}

let midiAccess: MIDIAccess | null = null;
let midiInput: MIDIInput | null = null;
let midiOutput: MIDIOutput | null = null;
let midiListening = false;
let midiBuffer: Uint8Array[] = [];
let midiTimeout: ReturnType<typeof setTimeout> | null = null;
let callbacks: MidiCallbacks | null = null;
let isSending = false;

export function initMidiCallbacks(cb: MidiCallbacks): void {
  callbacks = cb;
}

function setStatus(html: string): void {
  callbacks?.onStatus(html);
}

export function updateMidiDots(): void {
  const inSel = document.getElementById('midiPortSelect') as HTMLSelectElement | null;
  const hasInputPorts = midiAccess !== null && (midiAccess.inputs as unknown as Map<string, MIDIInput>).size > 0;
  const inPortSelected = hasInputPorts && (inSel?.value ?? '') !== '';

  const inDot = document.getElementById('midiInDot');
  if (inDot) inDot.classList.toggle('connected', inPortSelected);

  const outDot = document.getElementById('midiOutDot');
  if (outDot) outDot.classList.toggle('connected', midiOutput !== null);

  for (const id of ['listenBtn', 'clearMidiBtn']) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (btn) btn.disabled = !inPortSelected;
  }

  const outConnected = midiOutput !== null;
  for (const id of ['sendPresetBtn', 'sendBankBtn']) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (btn) btn.disabled = !outConnected;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function initMidi(): Promise<void> {
  if (!navigator.requestMIDIAccess) {
    setStatus('Web MIDI not supported in this browser. Use Chrome or Edge.');
    return;
  }
  try {
    midiAccess = await navigator.requestMIDIAccess({ sysex: true });
    populateMidiPorts();
    midiAccess.onstatechange = () => {
      // Defer so the browser finishes updating port states in the maps —
      // Chrome fires onstatechange before updating map state.
      setTimeout(() => {
        const inputs = midiAccess!.inputs as unknown as Map<string, MIDIInput>;
        const outputs = midiAccess!.outputs as unknown as Map<string, MIDIOutput>;
        if (midiInput) {
          const p = inputs.get(midiInput.id);
          if (!p || p.state !== 'connected') {
            midiInput.onmidimessage = null;
            midiInput = null;
            midiListening = false;
          }
        }
        if (midiOutput) {
          const p = outputs.get(midiOutput.id);
          if (!p || p.state !== 'connected') midiOutput = null;
        }
        populateMidiPorts();
      }, 0);
    };
  } catch {
    setStatus('MIDI access denied. Please allow SysEx access when prompted.');
    updateMidiDots();
  }
}

function connected(ports: Map<string, MIDIInput | MIDIOutput>): PortInfo[] {
  return [...ports.values()].filter(p => p.state === 'connected');
}

export function populateMidiPorts(): void {
  if (!midiAccess) return;

  // Input ports
  const inSel = document.getElementById('midiPortSelect') as HTMLSelectElement | null;
  if (inSel) {
    const prevIn = inSel.value;
    inSel.innerHTML = '<option value="">— Select MIDI Input —</option>';
    const inputs = midiAccess.inputs as unknown as Map<string, MIDIInput>;
    inputs.forEach((port, id) => {
      if (port.state !== 'connected') return;
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = port.name + (port.manufacturer ? ` (${port.manufacturer})` : '');
      inSel.appendChild(opt);
    });
    const prevInOpt = inSel.querySelector<HTMLOptionElement>(`option[value="${prevIn}"]`);
    if (prevIn && prevInOpt) inSel.value = prevIn;
    else inSel.value = artemisPortId(connected(inputs)) ?? ''; // nothing chosen: take the Artemis when it is there
  }

  // Output ports
  const outSel = document.getElementById('midiOutputSelect') as HTMLSelectElement | null;
  if (outSel) {
    const prevOut = outSel.value;
    outSel.innerHTML = '<option value="">— Select MIDI Output —</option>';
    const outputs = midiAccess.outputs as unknown as Map<string, MIDIOutput>;
    outputs.forEach((port, id) => {
      if (port.state !== 'connected') return;
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = port.name + (port.manufacturer ? ` (${port.manufacturer})` : '');
      outSel.appendChild(opt);
    });
    const prevOutOpt = outSel.querySelector<HTMLOptionElement>(`option[value="${prevOut}"]`);
    if (prevOut && prevOutOpt) outSel.value = prevOut;
    else {
      // Nothing chosen, or the port disappeared: take the Artemis when it is there.
      const artemis = artemisPortId(connected(outputs));
      outSel.value = artemis ?? '';
      midiOutput = artemis ? outputs.get(artemis) ?? null : null;
    }
  }

  const inputs = midiAccess.inputs as unknown as Map<string, MIDIInput>;
  setStatus(
    inputs.size === 0
      ? 'No MIDI devices found. Connect your Artemis via USB and refresh.'
      : midiOutput && inSel?.value ? 'Artemis connected: MIDI input and output selected.' : 'Select your Artemis MIDI ports above.'
  );

  updateMidiDots(); // after dropdowns are rebuilt so select values are current
}

export function selectOutputPort(id: string): void {
  if (!midiAccess) return;
  midiOutput = (midiAccess.outputs as unknown as Map<string, MIDIOutput>).get(id) ?? null;
  updateMidiDots();
}

// ---------------------------------------------------------------------------
// Send to Artemis
// ---------------------------------------------------------------------------

function clearEchoBuffer(): void {
  midiBuffer = [];
  if (midiTimeout) { clearTimeout(midiTimeout); midiTimeout = null; }
}

/** Send one preset to the Artemis; true once it is sent. */
export async function sendPreset(preset: ArtemisPreset): Promise<boolean> {
  if (!midiOutput) { setStatus('Select a MIDI output port first.'); return false; }
  const messages = splitSyxMessages(buildSyx([preset]));
  setStatus(`Sending preset... (${messages.length} messages)`);
  isSending = true;
  try {
    for (const msg of messages) {
      midiOutput.send(Array.from(msg));
      await delay(INTER_MESSAGE_DELAY_MS);
    }
    setStatus('Preset sent — it is playable now, but the Artemis display does not change. Press Save on the Artemis to see its name and keep it.');
    return true;
  } finally {
    isSending = false;
    clearEchoBuffer();
  }
}

/** Make the Artemis load the preset it holds at `bank`/`slot`. Nothing is written on the machine. */
let recalledBank = '';
let pendingProgram: ReturnType<typeof setTimeout> | null = null;

/**
 * The bank is selected when it differs from the last one recalled (or when
 * `selectBank` asks for it), and the Program Change then waits for the machine
 * to be ready; within a bank the Program Change goes at once.
 */
export function recallPreset(bank: BankLetter, slot: number, channel: number, selectBank = false): void {
  if (!midiOutput) { setStatus('Follow: select a MIDI output port first.'); return; }
  if (isSending) return;
  const out = midiOutput;
  const [bankSelect, programChange] = recallMessages(bank, slot, channel) as [number[], number[]];
  const key = `${out.id}:${channel}:${bank}`;
  const settling = pendingProgram !== null; // a Bank Select just went out: the machine is not ready yet
  if (pendingProgram) clearTimeout(pendingProgram);
  pendingProgram = null;
  if (selectBank || key !== recalledBank) { out.send(bankSelect); recalledBank = key; }
  else if (!settling) { out.send(programChange); return void recalled(bank, slot, channel); }
  pendingProgram = setTimeout(() => {
    pendingProgram = null;
    out.send(programChange);
    recalled(bank, slot, channel);
  }, BANK_SETTLE_MS);
}

function recalled(bank: BankLetter, slot: number, channel: number): void {
  setStatus(`Artemis: preset <span class="count">${bank}${slot + 1}</span> recalled (channel ${channel}).`);
}

/** Send one Control Change: the Artemis applies it to the sound being played. */
export function sendControlChange(cc: number, value: number, channel: number): void {
  if (!midiOutput) { setStatus('Follow: select a MIDI output port first.'); return; }
  if (isSending) return;
  midiOutput.send([0xb0 | (channel - 1), cc, value]);
  setStatus(`Artemis: CC <span class="count">${cc}</span> = <span class="count">${value}</span> (channel ${channel}).`);
}

/** Send a whole bank to the Artemis; true once it is sent. */
export async function sendBank(bankLetter: BankLetter, presets: ArtemisPreset[]): Promise<boolean> {
  if (!midiOutput) { setStatus('Select a MIDI output port first.'); return false; }
  const messages = splitSyxMessages(buildBankSyx(bankLetter, presets));
  isSending = true;
  try {
    for (let i = 0; i < messages.length; i++) {
      setStatus(`Sending bank ${bankLetter}... <span class="count">${i + 1}/${messages.length}</span>`);
      midiOutput.send(Array.from(messages[i]!));
      await delay(INTER_MESSAGE_DELAY_MS);
    }
    setStatus(`Bank ${bankLetter} sent. Artemis will prompt you to choose a destination slot.`);
    return true;
  } finally {
    isSending = false;
    clearEchoBuffer();
  }
}

// ---------------------------------------------------------------------------
// Receive from Artemis
// ---------------------------------------------------------------------------

export function toggleListen(): void {
  midiListening ? stopListening() : startListening();
}

export function startListening(): void {
  if (!midiAccess) return;
  const sel = document.getElementById('midiPortSelect') as HTMLSelectElement | null;
  if (!sel?.value) { setStatus('Please select a MIDI input port first.'); return; }
  if (midiInput) midiInput.onmidimessage = null;
  midiInput = (midiAccess.inputs as unknown as Map<string, MIDIInput>).get(sel.value) ?? null;
  if (!midiInput) { setStatus('Port not found. Try refreshing.'); return; }

  midiBuffer = [];
  midiInput.onmidimessage = handleMidiMessage;
  midiListening = true;

  const listenBtn = document.getElementById('listenBtn');
  listenBtn?.classList.add('active');
  if (listenBtn) listenBtn.textContent = 'Stop';

  const activeBank = callbacks?.getActiveBank();
  const slot = callbacks?.getActivePresetIdx() ?? 0;
  const slotName = activeBank ? activeBank + String(slot + 1).padStart(2, '0') : '?';
  setStatus(
    `Listening on ${midiInput.name}...<br>Trigger a preset or bank export from your Artemis now.<br>Single presets will load into <span class="count">${slotName}</span>.`
  );
}

export function stopListening(): void {
  if (midiInput) midiInput.onmidimessage = null;
  midiListening = false;
  const listenBtn = document.getElementById('listenBtn');
  if (listenBtn) listenBtn.textContent = 'Listen';
  listenBtn?.classList.remove('active');
  setStatus(`Stopped listening. ${midiBuffer.length} SysEx message(s) in buffer.`);
}

function handleMidiMessage(e: MIDIMessageEvent): void {
  if (isSending) return;
  const d = e.data;
  if (!d || d[0] !== 0xf0) return;
  midiBuffer.push(new Uint8Array(d));
  const count = midiBuffer.length;
  setStatus(
    `Receiving... <span class="count">${count}</span> SysEx message(s)<br>` +
    (count === 1
      ? 'Got header — waiting for preset data...'
      : count <= 65 ? `Receiving presets... ${count - 1}/64` : `Received ${count} messages`)
  );
  if (midiTimeout) clearTimeout(midiTimeout);
  midiTimeout = setTimeout(() => processMidiBuffer(), 1500);
}

function processMidiBuffer(): void {
  if (!midiBuffer.length || !callbacks) return;
  const count = midiBuffer.length;
  const dumps = groupDumps(midiBuffer.map(decodeSyxMessage));
  midiBuffer = [];
  if (!dumps.length) {
    setStatus(`Received ${count} SysEx messages but could not parse any presets.`);
    return;
  }

  // Exports started back to back arrive together: handle each dump in turn.
  const report: string[] = [];
  for (const dump of dumps) {
    if (dump.kind === 'bank') {
      const target = dump.bank ?? findFreeBank();
      const note = callbacks.onBankLoaded(target, dump.presets, dump.bank != null);
      report.push(note || `Bank ${target} loaded! <span class="count">64</span> presets received via MIDI.`);
    } else if (dump.kind === 'incomplete') {
      report.push(`Bank ${dump.bank ?? '?'} arrived incomplete (<span class="count">${dump.received}/64</span>) and was not kept — export it again.`);
    } else {
      const activeBank = callbacks.getActiveBank();
      if (!activeBank) continue;
      const slot = callbacks.getActivePresetIdx();
      callbacks.onPresetLoaded(activeBank, slot, dump.preset);
      report.push(`Preset received → <span class="count">${activeBank + String(slot + 1).padStart(2, '0')}</span>`);
    }
  }
  setStatus(report.join('<br>'));
}

function findFreeBank(): BankLetter {
  for (const l of BANK_LETTERS) {
    if (!callbacks?.isBankLoaded(l)) return l;
  }
  return 'A';
}

export function clearMidiBuffer(): void {
  midiBuffer = [];
  setStatus(midiListening && midiInput ? `Buffer cleared. Listening on ${midiInput.name}...` : 'Buffer cleared.');
}

export function getMidiAccess(): MIDIAccess | null { return midiAccess; }
export function isListening(): boolean { return midiListening; }
