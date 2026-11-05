import '@testing-library/jest-dom/vitest';

// Polyfill cho Ant Design khi chạy trong jsdom.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof window.ResizeObserver;
}

if (!window.scrollTo) {
  window.scrollTo = () => {};
}

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom không hỗ trợ tham số pseudo của getComputedStyle, Ant Design có thể gọi kèm.
// Bỏ qua tham số thứ hai để tránh lỗi khi render component Ant Design.
const originalGetComputedStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = ((el: Element, _pseudo?: string | null) =>
  originalGetComputedStyle(el)) as typeof window.getComputedStyle;
