import AiSettingsCard from './AiSettingsCard';

export default function AiSettingsPage() {
  return (
    <div className="dashboard-main ai-settings-page">
      <div className="page-head">
        <div>
          <div className="breadcrumb">Thiết lập / Trợ lý AI</div>
          <h1 className="page-title">Cài đặt Trợ lý AI</h1>
          <p className="page-subtitle">Bật/tắt trợ lý, nạp lại tri thức, xem thống kê sử dụng.</p>
        </div>
      </div>
      <AiSettingsCard />
    </div>
  );
}
