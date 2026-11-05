import type { ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import { AUTH_COLORS, AUTH_POINTS, BRAND } from './brand';
import logoUrl from '../../assets/brand/toantrung-logo.png';
import heroUrl from '../../assets/brand/login-hero.jpg';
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
        {/* Cột trái: nền sáng, giới thiệu sản phẩm */}
        <div className="auth-left">
          <div className="auth-left-inner">
            <img
              className="auth-logo"
              src={logoUrl}
              alt="Toàn Trung"
              width={220}
              height={56}
            />
            <h1 className="auth-product">{BRAND.productName}</h1>
            <p className="auth-subtitle">{BRAND.productSubtitle}</p>
            {/* Ảnh trang trí: alt rỗng + aria-hidden để trình đọc màn hình bỏ qua */}
            <figure className="auth-hero">
              <img
                src={heroUrl}
                alt=""
                aria-hidden
                width={1120}
                height={740}
                decoding="async"
              />
            </figure>
            <ul className="auth-points">
              {AUTH_POINTS.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
          <footer className="auth-copyright">{BRAND.copyright}</footer>
        </div>

        {/* Cột phải: thẻ biểu mẫu căn giữa theo chiều dọc */}
        <main className="auth-right">
          <div className="auth-card">{children}</div>
        </main>
      </div>
    </ConfigProvider>
  );
}
