import type { ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import { AUTH_COLORS, AUTH_POINTS, BRAND } from './brand';
import logoUrl from '../../assets/brand/toantrung-logo.png';
// Ảnh banner LED gian hàng triển lãm của công ty (1600x900, có sẵn SĐT/địa chỉ
// theo ảnh bạn gửi nên giữ nguyên, hiển thị dạng cover cắt nhẹ 2 mép).
import heroUrl from '../../assets/brand/company-banner.jpg';
import './auth-layout.css';

// Bố cục dùng chung cho các trang xác thực: cột trái giới thiệu, cột phải thẻ biểu mẫu.
// Chỉ dùng màu thương hiệu trong phạm vi .auth-layout, không đổi theme toàn ứng dụng.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: AUTH_COLORS.primary,
          fontFamily: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        },
      }}
    >
      <div className="auth-layout">
        {/* Cột trái: logo công ty + ảnh banner + giới thiệu sản phẩm */}
        <div className="auth-left">
          <div className="auth-left-inner">
            {/* Logo công ty (đã có chữ TOÀN TRUNG trong ảnh) */}
            <img
              className="auth-logo auth-anim"
              src={logoUrl}
              alt="Toàn Trung"
              width={200}
              height={44}
            />
            {/* Tên sản phẩm tách riêng khỏi logo: không lặp chữ trong logo */}
            <div className="auth-heading auth-anim auth-anim-1">
              <p className="auth-eyebrow">{BRAND.heroEyebrow}</p>
              <h1 className="auth-product">{BRAND.heroTitle}</h1>
              <p className="auth-subtitle">{BRAND.heroSubtitle}</p>
            </div>
            {/* Ảnh banner LED: ảnh thật của công ty, alt rỗng + aria-hidden vì chỉ trang trí */}
            <figure className="auth-hero auth-anim auth-anim-2">
              <img
                src={heroUrl}
                alt=""
                aria-hidden
                width={1600}
                height={900}
                decoding="async"
                fetchPriority="high"
              />
              <figcaption className="auth-hero-cap">Gian hàng màn hình LED Toàn Trung</figcaption>
            </figure>
            <ul className="auth-points auth-anim auth-anim-3">
              {AUTH_POINTS.map((point) => (
                <li key={point}>
                  <span aria-hidden className="auth-dot" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <footer className="auth-copyright">{BRAND.copyright}</footer>
        </div>

        {/* Cột phải: thẻ biểu mẫu căn giữa theo chiều dọc */}
        <main className="auth-right">
          <div className="auth-card auth-anim auth-anim-1">{children}</div>
        </main>
      </div>
    </ConfigProvider>
  );
}
