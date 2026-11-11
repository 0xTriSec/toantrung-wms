import AiSettingsCard from './AiSettingsCard';

export default function AiSettingsPage() {
  return (
    <div className="dashboard-main ai-settings-page">
      <div className="page-head">
        <div>
          <div className="breadcrumb">Thiet lap / Tro ly AI</div>
          <h1 className="page-title">Cai dat Tro ly AI</h1>
          <p className="page-subtitle">Bat/tat tro ly, nap lai tri thuc, xem thong ke su dung.</p>
        </div>
      </div>
      <AiSettingsCard />
    </div>
  );
}
