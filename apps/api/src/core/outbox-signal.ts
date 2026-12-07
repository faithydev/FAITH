import { EventEmitter } from 'node:events';

/**
 * Tells the worker loop in this process that a new outbox event was written, so it drains it in
 * a fraction of a second instead of at its next scheduled look. The loop still looks on its own
 * every few seconds (more rarely while idle): events written by another process, retries that
 * come due, and an event whose transaction was still open at the signal are all picked up then.
 */
export const outboxSignal = new EventEmitter();
outboxSignal.setMaxListeners(1);

export function outboxWritten() {
  outboxSignal.emit('written');
}
