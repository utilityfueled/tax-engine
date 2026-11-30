import { Buffer } from 'node:buffer';
import { LIMITS } from './profile.mjs';

const SCHOOL_CASE_FILE = 'oh-school-district-part-year-native.spec.ts';
const SCHOOL_ENTRY_PHASES = ['school-entry', 'school-first-confirmation'];
const REVIEW_PHASES = ['saved-reopen', 'review-download', 'pdf-inspection', 'filing-rejection'];
const PHASES = [...SCHOOL_ENTRY_PHASES, 'header-entry', 'header-first-confirmation', ...REVIEW_PHASES];
const PHASE_ORDERS = [
  PHASES,
  // Older instrumented runs did not time the first header confirmation.
  [...SCHOOL_ENTRY_PHASES, 'header-entry', ...REVIEW_PHASES],
  // The native test always emits header entry and later phases, including without the timing flag.
  ['header-entry', ...REVIEW_PHASES],
  // Older diagnostic observations retained only the original five phases.
  [...SCHOOL_ENTRY_PHASES, 'header-entry', 'header-first-confirmation', 'review-download'],
];
const MARKER_NAME = `OH_SCHOOL_PY_PHASE (${PHASES.join('|')})`;
const MARKER_PREFIX = new RegExp(`^${MARKER_NAME}(?=\\s|$)`, 'mu');
const MARKER = new RegExp(`^${MARKER_NAME} (begin|end) (0|[1-9][0-9]{0,4})(?:\\r?\\n)?$`, 'u');
const MAX_STDOUT_ENTRIES = 64;
const MAX_STDOUT_BYTES = 8192;
const ACTIONS = ['label', 'fill', 'select', 'tab'];
const ACTION_PREFIX = /^OH_SCHOOL_PY_ACTIONS(?=\s|$)/mu;
const ACTION_MARKER = /^OH_SCHOOL_PY_ACTIONS(?: (?:0|[1-9][0-9]{0,4})){8}\r?\n?$/u;

function own(value, key) {
  const descriptor = value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key) : undefined;
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function unavailablePhases() {
  return Object.fromEntries(PHASES.map(phase => [phase, { status: 'unavailable' }]));
}

function readActions(marker, durationMs) {
  if (ACTION_MARKER.exec(marker)?.[0] !== marker) return undefined;
  const values = marker.trimEnd().split(' ').slice(1).map(Number);
  const [labels, , fills, , selections, , tabs] = values;
  if (labels < 1 || labels > 250 || labels !== fills + selections || tabs !== fills) return undefined;
  let totalWallMs = 0;
  const actions = Object.fromEntries(ACTIONS.map((key, index) => {
    const [count, wallMs] = values.slice(index * 2, index * 2 + 2);
    totalWallMs += wallMs;
    return [key, { count, wallMs }];
  }));
  // The four independent totals and the enclosing phase use rounded milliseconds.
  if (totalWallMs > durationMs + 2 || Object.values(actions).some(x => x.count === 0 && x.wallMs !== 0)) return undefined;
  return actions;
}

function projectSchoolPhases(stdout) {
  const phases = unavailablePhases();
  const count = own(stdout, 'length');
  const unavailable = () => ({ schoolPhases: unavailablePhases() });
  if (!Array.isArray(stdout) || count > MAX_STDOUT_ENTRIES) return unavailable();
  let bytes = 0;
  let next = 0;
  let orders = PHASE_ORDERS;
  let actionMarker;
  for (let index = 0; index < count; index++) {
    const entry = own(stdout, index);
    const text = own(entry, 'text');
    if (typeof text !== 'string') {
      // Playwright can report binary chunks. These cannot contain console.info markers.
      const buffer = own(entry, 'buffer');
      if (typeof buffer !== 'string') return unavailable();
      bytes += Buffer.byteLength(buffer);
      if (bytes > MAX_STDOUT_BYTES) return unavailable();
      continue;
    }
    bytes += Buffer.byteLength(text);
    if (bytes > MAX_STDOUT_BYTES) return unavailable();
    if (ACTION_PREFIX.test(text)) {
      actionMarker = actionMarker === undefined && next === 2 && phases['school-entry'].status === 'completed' ? text : null;
      continue;
    }
    if (!MARKER_PREFIX.test(text)) continue;
    const match = MARKER.exec(text);
    if (!match || match[0].length !== text.length) return unavailable();
    const [, phase, step, milliseconds] = match;
    const durationMs = Number(milliseconds);
    const starting = next % 2 === 0;
    if (step !== (starting ? 'begin' : 'end') || durationMs > LIMITS.periodMs || (starting && durationMs !== 0)) {
      return unavailable();
    }
    orders = orders.filter(order => order[Math.floor(next / 2)] === phase);
    if (orders.length === 0) return unavailable();
    phases[phase] = starting ? { status: 'started' } : { status: 'completed', durationMs };
    next++;
  }
  const actions = actionMarker ? readActions(actionMarker, phases['school-entry'].durationMs) : undefined;
  return { schoolPhases: phases, ...(actions ? { schoolEntryActions: actions } : {}) };
}

export function projectSchoolCasePhases(row) {
  if (own(row, 'file') !== SCHOOL_CASE_FILE) return {};
  const result = own(own(row, 'results'), '0');
  return projectSchoolPhases(own(result, 'stdout'));
}
