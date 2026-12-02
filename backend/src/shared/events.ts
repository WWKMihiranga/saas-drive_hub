/**
 * ApplicationEventPublisher with synchronous @EventListener semantics: listeners run one after
 * the other, in the publisher's async context, so they join its transaction, and an exception in a
 * listener propagates to the publisher (rolling its change back).
 */
import { Injectable } from '@nestjs/common';

type Ctor<T> = abstract new (...args: never[]) => T;
type Listener<T> = (event: T) => Promise<void> | void;

@Injectable()
export class Events {
  private readonly listeners = new Map<Ctor<unknown>, Listener<unknown>[]>();

  on<T>(type: Ctor<T>, listener: Listener<T>) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener as Listener<unknown>);
    this.listeners.set(type, list);
  }

  async publish(event: object) {
    for (const [type, list] of this.listeners) {
      if (event instanceof (type as unknown as new () => object)) {
        for (const l of list) await l(event);
      }
    }
  }
}
