import type { ArtemisPreset, BankLetter } from './types';

const BANK_LETTERS: BankLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const BANK_SIZE = 64;
const HEADER_LEN = 6; // F0 00 21 35 00 09

/** What the Artemis sent, once its SysEx messages are put back together. */
export type Dump =
  | { kind: 'bank'; bank: BankLetter | null; presets: ArtemisPreset[] }
  | { kind: 'incomplete'; bank: BankLetter | null; received: number }
  | { kind: 'preset'; preset: ArtemisPreset };

/** The JSON value carried by one SysEx message, or undefined if it carries none. */
export function decodeSyxMessage(message: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(message.slice(HEADER_LEN, message.length - 1)));
  } catch {
    return undefined;
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Sort a stream of decoded messages into dumps. A `{"BankBackup": N}` header
 * opens a bank; exports started back to back arrive as one stream and come
 * out as separate banks. A bank cut short is reported as incomplete.
 */
export function groupDumps(payloads: unknown[]): Dump[] {
  const dumps: Dump[] = [];
  let bank: BankLetter | null = null;
  let hasHeader = false;
  let run: ArtemisPreset[] = [];

  const closeRun = () => {
    if (hasHeader || run.length >= BANK_SIZE) {
      dumps.push(run.length >= BANK_SIZE
        ? { kind: 'bank', bank, presets: run.slice(0, BANK_SIZE) }
        : { kind: 'incomplete', bank, received: run.length });
    } else {
      for (const preset of run) dumps.push({ kind: 'preset', preset });
    }
    bank = null; hasHeader = false; run = [];
  };

  for (const payload of payloads) {
    if (payload === 'PresetBackup') { closeRun(); continue; }
    if (!isObject(payload)) continue;
    if ('BankBackup' in payload) {
      closeRun();
      hasHeader = true;
      bank = BANK_LETTERS[Number(payload['BankBackup'])] ?? null;
      continue;
    }
    run.push(payload as ArtemisPreset);
  }
  closeRun();
  return dumps;
}
