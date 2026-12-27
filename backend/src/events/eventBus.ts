import { EventEmitter } from 'node:events';

export type TrustNetEventType =
  | 'agent:updated'
  | 'agent:quarantined'
  | 'agent:released'
  | 'agent:replaced'
  | 'agent:teleport'
  | 'paradox:state'
  | 'task:created'
  | 'task:updated'
  | 'task:completed'
  | 'task:stopped'
  | 'subtask:updated'
  | 'message:created'
  | 'reputation:changed'
  | 'security:event'
  | 'approval:requested'
  | 'approval:decided'
  | 'network:pulse'
  | 'audit:appended'
  | 'lab:step';

export interface TrustNetEvent<T = Record<string, unknown>> {
  id: string;
  type: TrustNetEventType;
  timestamp: string;
  data: T;
}

class TrustNetEventBus extends EventEmitter {
  private seq = 0;

  publish<T extends Record<string, unknown>>(type: TrustNetEventType, data: T): TrustNetEvent<T> {
    this.seq += 1;
    const event: TrustNetEvent<T> = {
      id: `evt-${Date.now()}-${this.seq}`,
      type,
      timestamp: new Date().toISOString(),
      data,
    };
    this.emit('event', event);
    return event;
  }
}

export const eventBus = new TrustNetEventBus();
