// What the member wears (frame, picture, title), shared by every avatar on the page and by every mount.
// Two rules fix the avatar that flipped between the picture and the initial:
//  - the last good answer is kept for the account, so a new mount paints the picture at once;
//  - a failed read (cold start, 429, offline) never erases it; it only schedules a bounded retry.
export type EquippedItem = { kind: string; name: string; icon: string; frameStyle: string; avatarKey: string };
export type EquipmentState = { readonly data?: EquippedItem[]; readonly failed: boolean; readonly loadedAt?: number };
type Load = () => Promise<EquippedItem[]>;
type Entry = {
  state: EquipmentState;
  listeners: Set<() => void>;
  running: boolean;
  again: boolean;
  failures: number;
  timer?: ReturnType<typeof setTimeout>;
  load?: Load;
};

export const equipmentRetryDelays = [2000, 6000, 15000] as const;
const idle: EquipmentState = { failed: false };

export function createEquipmentStore(options: { now?: () => number; staleAfterMs?: number } = {}) {
  const now = options.now ?? Date.now;
  const staleAfter = options.staleAfterMs ?? 30_000;
  const entries = new Map<string, Entry>();
  const entry = (key: string): Entry => {
    const found = entries.get(key) ?? { state: idle, listeners: new Set(), running: false, again: false, failures: 0 };
    entries.set(key, found);
    return found;
  };
  const publish = (item: Entry, state: EquipmentState) => {
    item.state = state;
    for (const listener of [...item.listeners]) listener();
  };

  async function run(item: Entry) {
    if (!item.load) return;
    if (item.running) { item.again = true; return; }
    item.running = true;
    try {
      do {
        item.again = false;
        clearTimeout(item.timer);
        item.timer = undefined;
        try {
          const data = await item.load();
          item.failures = 0;
          publish(item, { data, failed: false, loadedAt: now() });
        } catch {
          // The previous answer stays; only the failed flag changes.
          publish(item, { ...item.state, failed: true });
          const delay = equipmentRetryDelays[item.failures++];
          if (delay !== undefined && item.listeners.size > 0) item.timer = setTimeout(() => void run(item), delay);
        }
      } while (item.again);
    } finally {
      item.running = false;
    }
  }

  return {
    read: (key: string): EquipmentState => entry(key).state,
    /** Calls `listener` on every change of this account's state; returns the unsubscribe. */
    subscribe(key: string, listener: () => void) {
      const item = entry(key);
      item.listeners.add(listener);
      return () => {
        item.listeners.delete(listener);
        if (item.listeners.size === 0) { clearTimeout(item.timer); item.timer = undefined; }
      };
    },
    /** Reads again unless a fresh answer is held; `force` (after an equip/unequip) always reads and queues behind a running read. */
    refresh(key: string, load: Load, force = false) {
      const item = entry(key);
      item.load = load;
      const { loadedAt } = item.state;
      if (!force && (item.running || (loadedAt !== undefined && now() - loadedAt < staleAfter && !item.state.failed))) return;
      void run(item);
    },
  };
}

export const rewardEquipment = createEquipmentStore();
