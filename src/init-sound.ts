import type { PresetBase } from './types';

/**
 * The sound of an empty slot: the "init" preset that fills the unused slots
 * of the factory banks (346 of them, from C39 on), as exported by the
 * Artemis. A slot holding it, unnamed and with no modulation, is free.
 */
export const INIT_BASE: PresetBase = {
  "lfo_1_rate": 0.2,
  "lfo_1_fade": 0,
  "lfo_1_wave": "Sine",
  "lfo_1_vco_target": "Vco12",
  "lfo_1_vco_amount": 0,
  "lfo_1_vcf_amount": 0,
  "lfo_2_rate": 0.2,
  "lfo_2_xmod": 0,
  "lfo_2_wave": "Sine",
  "lfo_2_sync_mode": "Free",
  "lfo_2_morph_amount": 0,
  "lfo_2_vco_1_pw_amount": 0,
  "vco_sub_noise": 0,
  "vco_mix": 0,
  "vco_morph": 0,
  "vco_sync": false,
  "vco_2_tune": 0,
  "vco_detune": 0,
  "vco_glide": 0,
  "vco_pw": 0,
  "vco_fm_eg": false,
  "vco_fm": 0,
  "lpf_cut": 1,
  "lpf_cut_eg_amount": 0.5,
  "lpf_reson": 0,
  "lpf_poles": false,
  "lpf_track": "Off",
  "lpf_ffm": 0,
  "lpf_ffm_noise_source": false,
  "hpf_cut": 0,
  "hpf_reson": 0,
  "spread": 0,
  "vca_eg_a": 0,
  "vca_eg_d": 0.26,
  "vca_eg_s": 1,
  "vca_eg_r": 0.18,
  "eg_a": 0,
  "eg_d": 0.26,
  "eg_s": 0,
  "eg_r": 0.26,
  "play_mode": "Poly",
  "legato": "Off",
  "glide": "On",
  "drive_mode": "Low",
  "level": 1,
  "bpm": 120,
  "instability_depth": 0,
  "amp_velocity": 0,
  "distortions": {
    "typ": "Exponential",
    "gain": 0.6,
    "level": 0.1,
    "decimator_frequency": 0,
    "decimator_bitcrush": 0,
    "mix": 0
  },
  "modulations": {
    "typ": "Chorus",
    "chorus": {
      "depth": 0.65,
      "feedback": 0.2,
      "speed": 0.5,
      "width": 0.5
    },
    "ensemble": {
      "depth": 0.65,
      "feedback": 0.2,
      "speed": 0.5,
      "width": 0.5
    },
    "tape_chorus": {
      "depth": 0.65,
      "feedback": 0.2,
      "speed": 0.5,
      "width": 0.5
    },
    "bbd_chorus": {
      "depth": 0.65,
      "feedback": 0.4,
      "speed": 0.5,
      "width": 0.5
    },
    "flanger": {
      "depth": 0.8,
      "feedback": 0.75,
      "speed": 0.15,
      "width": 0.5
    },
    "bbd_flanger": {
      "depth": 0.8,
      "feedback": 0.7,
      "speed": 0.15,
      "width": 0.5
    },
    "through_zero_flanger": {
      "depth": 1,
      "feedback": -0.7,
      "speed": 0.15,
      "width": 0.5
    },
    "phaser": {
      "mod_frequency": 0.15,
      "mod_depth": 0.75,
      "feedback": 0.65,
      "phase_shift": 0.5
    },
    "barber_pole_phaser": {
      "mod_frequency": -0.1,
      "mod_depth": 0,
      "feedback": 0.65,
      "phase_shift": 0.5
    },
    "double_notch": {
      "depth": 1,
      "notch": 0.35,
      "speed": 0.25,
      "width": 0.5
    },
    "pitch_shifter": {
      "pitch_left": 0.6,
      "pitch_right": 0.6,
      "feedback": 0.4,
      "damping": 0
    },
    "mix": 0
  },
  "delays": {
    "typ": "Stereo",
    "stereo": {
      "left_time": 0.5,
      "right_time": 0.5,
      "feedback": 0.65,
      "damping": -0.4
    },
    "ping_pong": {
      "time": 0.5,
      "pan": false,
      "feedback": 0.65,
      "damping": -0.4
    },
    "bbd": {
      "time": 0.25,
      "feedback": 0.7,
      "mod_frequency": 0.5,
      "mod_depth": 0.35
    },
    "random_repeater": {
      "length": 0.5,
      "envelope": 0.5,
      "repeats": 0.5,
      "probability": 1
    },
    "mix": 0,
    "bpm_sync": false
  },
  "reverbs": {
    "typ": "Large",
    "small": {
      "pre_delay": 0,
      "size": 0.6,
      "feedback": 0.6,
      "damping": 0.1
    },
    "large": {
      "pre_delay": 0,
      "size": 0.8,
      "feedback": 0.8,
      "damping": -0.2
    },
    "huge": {
      "size": 0.9,
      "feedback": 0.9,
      "speed": 0.5,
      "mod_depth": 0.5
    },
    "shimmer": {
      "pitch": 1,
      "size": 0.8,
      "decay": 0.9,
      "damping": 0
    },
    "granular": {
      "grains": 1,
      "grain_size": 0.5,
      "detune": 0.2,
      "feedback": 0.6
    },
    "mix": 0
  },
  "seq": {
    "typ": "None",
    "arpeggiator": {
      "play_mode": "Up",
      "divisions": "X4",
      "probability": 1,
      "swing": 0,
      "gate": 0.5
    },
    "sequencer": {
      "length": 16,
      "divisions": "X4",
      "probability": 1,
      "swing": 0,
      "gate": 0.5,
      "steps": [
        {
          "notes": [
            {
              "note": 36,
              "vel": 100
            }
          ],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [
            {
              "note": 48,
              "vel": 100
            }
          ],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [
            {
              "note": 60,
              "vel": 100
            }
          ],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [
            {
              "note": 72,
              "vel": 100
            }
          ],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        },
        {
          "notes": [],
          "tied": false
        }
      ]
    }
  }
} as unknown as PresetBase;
