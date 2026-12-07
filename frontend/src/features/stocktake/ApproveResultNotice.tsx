import { useEffect } from "react";

/**
 * BA 2026-12-06 (V2.12) — Hộp thông báo kết quả DUYỆT CHÊNH LỆCH.
 *
 * Yêu cầu của anh:
 * 1. Sau khi duyệt chênh lệch -> hiện BẢNG THÔNG BÁO rõ ràng (không phải
 *    toast nhỏ của antd) nói đã duyệt, có tồn/bút toán đã ghi sổ.
 * 2. Tự đóng sau 20 giây (thanh đếm ngược cho thấy).
 * 3. Có nút ✕ và nút "Đã hiểu" để đóng ngay.
 *
 * Vì sao KHÔNG dùng `message.success` của antd:
 *   - Toast mặc định của antd tự ẩn sau 3s -> kế toán không kịp đọc.
 *   - Toast nằm góc trên phải, chồng lên header/bảng, dễ bị bỏ sót khi đang
 *     kiểm tra số liệu tồn kho.
 *   - Hộp thông báo ở giữa màn hình, có tiến trình đếm ngược, nút tắt rõ
 *     ràng -> đúng tinh thần yêu cầu ở module Xuất kho (đã làm trước đó).
 *
 * Thuầnần FE: không gọi API, không ảnh hưởng hợp đồng nào.
 */

export type StocktakeNoticeKind = "success" | "info" | "warning";

export interface StocktakeNoticeState {
  open: boolean;
  kind: StocktakeNoticeKind;
  title: string;
  body: string;
  hint?: string;
}

export const EMPTY_NOTICE: StocktakeNoticeState = {
  open: false,
  kind: "info",
  title: "",
  body: "",
  hint: "",
};

const TONE: Record<
  StocktakeNoticeKind,
  {
    accent: string;
    softBg: string;
    softBorder: string;
    title: string;
    bar: string;
    chipBg: string;
    chipBorder: string;
    chipColor: string;
  }
> = {
  success: {
    accent: "#047857",
    softBg: "#ecfdf5",
    softBorder: "#a7f3d0",
    title: "#065f46",
    bar: "linear-gradient(90deg, #10b981 0%, #047857 100%)",
    chipBg: "#047857",
    chipBorder: "#047857",
    chipColor: "#ffffff",
  },
  info: {
    accent: "#1d4ed8",
    softBg: "#eff6ff",
    softBorder: "#bfdbfe",
    title: "#1e3a8a",
    bar: "linear-gradient(90deg, #3b82f6 0%, #1d4ed8 100%)",
    chipBg: "#1d4ed8",
    chipBorder: "#1d4ed8",
    chipColor: "#ffffff",
  },
  warning: {
    accent: "#b45309",
    softBg: "#fffbeb",
    softBorder: "#fde68a",
    title: "#92400e",
    bar: "linear-gradient(90deg, #f59e0b 0%, #b45309 100%)",
    chipBg: "#b45309",
    chipBorder: "#b45309",
    chipColor: "#ffffff",
  },
};

/** Bảng thông báo 20s, có nút ✕ + "Đã hiểu". */
export default function StocktakeNotice({
  notice,
  onClose,
  autoCloseMs = 20_000,
}: {
  notice: StocktakeNoticeState;
  onClose: () => void;
  autoCloseMs?: number;
}) {
  useEffect(() => {
    if (!notice.open) return;
    const timer = window.setTimeout(onClose, autoCloseMs);
    return () => window.clearTimeout(timer);
  }, [notice.open, notice.title, notice.body, autoCloseMs, onClose]);

  if (!notice.open) return null;

  const tone = TONE[notice.kind];

  return (
    <div
      role="status"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "rgba(15, 23, 42, 0.38)",
        fontFamily:
          'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      }}
    >
      <div
        role="alert"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: 540,
          maxWidth: "100%",
          overflow: "hidden",
          background: "#ffffff",
          borderRadius: 16,
          border: `1px solid ${tone.softBorder}`,
          boxShadow:
            "0 24px 56px rgba(15, 23, 42, 0.28), 0 4px 12px rgba(15, 23, 42, 0.10)",
          animation: "wmsPopIn 180ms cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        {/* Thanh tiến trình đếm ngược 20s */}
        <div aria-hidden="true" style={{ height: 4, background: tone.softBorder, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: "100%",
              background: tone.bar,
              transformOrigin: "left center",
              animation: `wmsCountdown ${autoCloseMs}ms linear forwards`,
            }}
          />
        </div>

        <div style={{ display: "flex", gap: 16, padding: "22px 24px 20px" }}>
          {/* Icon — SVG, không phụ thuộc font */}
          <div
            aria-hidden="true"
            style={{
              flexShrink: 0,
              width: 46,
              height: 46,
              borderRadius: "50%",
              background: tone.softBg,
              border: `1px solid ${tone.softBorder}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke={tone.accent}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {notice.kind === "success" ? (
                <>
                  <path d="M20 6 9 17l-5-5" />
                </>
              ) : (
                <>
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                </>
              )}
            </svg>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            {notice.title && (
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: tone.title,
                  letterSpacing: 0.2,
                  lineHeight: 1.35,
                  marginBottom: 6,
                }}
              >
                {notice.title}
              </div>
            )}
            <div
              style={{
                fontSize: 15,
                fontWeight: 600,
                color: "#1f2937",
                lineHeight: 1.6,
                whiteSpace: "pre-line",
              }}
            >
              {notice.body}
            </div>
            {notice.hint && (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 13,
                  fontWeight: 400,
                  color: "#6b7280",
                  lineHeight: 1.6,
                }}
              >
                {notice.hint}
              </div>
            )}
          </div>

          {/* Nút đóng — SVG, không phụ thuộc font */}
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={onClose}
            style={{
              flexShrink: 0,
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid #e5e7eb",
              background: "#f9fafb",
              color: "#6b7280",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", padding: "0 24px 20px" }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "9px 20px",
              borderRadius: 9,
              border: `1px solid ${tone.chipBorder}`,
              background: tone.chipBg,
              color: tone.chipColor,
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
}
