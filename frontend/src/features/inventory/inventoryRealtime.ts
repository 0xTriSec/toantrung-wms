/** Kênh realtime nội bộ: phiếu nhập/xuất CONFIRMED -> nhật ký + tồn kho tự tươi.
 * Dùng BroadcastChannel để cross-tab tức thì + window CustomEvent để cùng-tab
 * (BroadcastChannel không bắn cho chính tab gửi). Không đổi API/nghiệp vụ.
 */
export const INVENTORY_LIFECYCLE_CHANNEL = 'wms-inbound-lifecycle';

export type InventoryLifecycleType =
  | 'inbound-changed'
  | 'supplier-order-changed'
  | 'outbound-changed';

export function notifyInventoryChanged(type: InventoryLifecycleType = 'inbound-changed'): void {
  try {
    new BroadcastChannel(INVENTORY_LIFECYCLE_CHANNEL).postMessage({
      type,
      at: Date.now(),
    });
  } catch {
    /* BroadcastChannel không khả dụng (SSR/test) — window event + poll vẫn bắt kịp */
  }
  try {
    const detail = { type, at: Date.now() };
    window.dispatchEvent(new CustomEvent('wms-inbound-changed', { detail }));
    window.dispatchEvent(new CustomEvent('wms-outbound-changed', { detail }));
  } catch {
    /* noop */
  }
}

export function subscribeInventoryChanged(onChange: () => void): () => void {
  let channel: BroadcastChannel | null = null;
  const fire = () => onChange();
  const onMessage = (ev: Event) => {
    try {
      const data = (ev as MessageEvent)?.data as { type?: string } | undefined;
      const fromWindow = (ev as CustomEvent)?.detail as { type?: string } | undefined;
      const msgType = data?.type ?? fromWindow?.type;
      if (
        msgType === 'inbound-changed'
        || msgType === 'supplier-order-changed'
        || msgType === 'outbound-changed'
        || ev.type.startsWith('wms-')
      ) {
        fire();
      }
    } catch {
      fire();
    }
  };
  try {
    channel = new BroadcastChannel(INVENTORY_LIFECYCLE_CHANNEL);
    channel.onmessage = onMessage as (ev: MessageEvent) => void;
  } catch {
    channel = null;
  }
  window.addEventListener('wms-inbound-changed', onMessage as EventListener);
  window.addEventListener('wms-outbound-changed', onMessage as EventListener);
  return () => {
    window.removeEventListener('wms-inbound-changed', onMessage as EventListener);
    window.removeEventListener('wms-outbound-changed', onMessage as EventListener);
    try {
      channel?.close();
    } catch {
      /* noop */
    }
  };
}
