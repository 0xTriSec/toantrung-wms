import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { useAuth } from '../auth/AuthContext';
// NOTE: không dùng report-liquid-glass.css ở trang này nữa.
// File đó có selector chung `.rpt-liquid-page input[type="text"]{height:42px !important; border...}`
// đè lên input-inner của AntD (wrapper 38px chứa input 42px) gây vỡ ô lọc ở cả 4 tab.
import {
  fetchActivity,
  fetchInventorySummary,
  fetchRestock,
  fetchReuse,
  fetchThresholdConfig,
  upsertThreshold,
  type ActivityItem,
  type RestockItem,
  type ReuseItem,
} from './aiReportService';
import { postAiLowStock, postAiReport, postAiReusable } from './aiService';
import {
  filterByKeyword,
  filterByMaterial,
  filterByWarehouse,
  thresholdSourceColor,
  thresholdSourceLabel,
  toWarehouseOptions,
  type WarehouseOption,
} from './warehouseThreshold';
import { fetchWarehouses } from '../stock-report/stockReportApi';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { ExportOutlined, ReloadOutlined, RobotOutlined, SearchOutlined } from '@ant-design/icons';

type MainTab = 'period' | 'lowstock' | 'reusable' | 'activity';

const DATE_FMT = 'DD/MM/YYYY';
const CTRL_H = 38;
const ctrlStyle: React.CSSProperties = { width: '100%', height: CTRL_H, marginTop: 6, borderRadius: 10 };
const labelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, lineHeight: '20px', marginBottom: 0, whiteSpace: 'nowrap' };
const headerBtnStyle: React.CSSProperties = { height: CTRL_H, borderRadius: 10, fontWeight: 600, display: 'inline-flex', alignItems: 'center' };
const fmtN = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('vi-VN');
};
const toISO = (d: Dayjs | null) => (d ? d.format('YYYY-MM-DD') : undefined);
const nowHM = (iso?: string) => {
  try {
    const d = iso ? new Date(iso) : new Date();
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  } catch { return ''; }
};

function statusTag(s: string) {
  const t = String(s ?? '');
  if (t.includes('HẾT HÀNG') || t.includes('Hết hàng')) return <Tag color="red">{t}</Tag>;
  if (t.includes('Dưới ngưỡng')) return <Tag color="volcano">{t}</Tag>;
  if (t.includes('Sắp chạm')) return <Tag color="gold">{t}</Tag>;
  if (t.includes('An toàn')) return <Tag color="green">{t}</Tag>;
  if (t.includes('Thu hồi')) return <Tag color="blue">{t}</Tag>;
  return <Tag>{t}</Tag>;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function AiReportPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const perms = useMemo(() => user?.permissions ?? [], [user]);
  const canEditThreshold = perms.includes('catalog:manage');
  const canUseAi = perms.includes('ai:use');

  const [tab, setTab] = useState<MainTab>('period');
  const [from, setFrom] = useState<Dayjs | null>(() => dayjs().subtract(6, 'day'));
  const [to, setTo] = useState<Dayjs | null>(() => dayjs());
  const [warehouseCode, setWarehouseCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  // H3 (câu 40): danh sách kho để chọn (thay vì gõ tay) + kho đang chọn.
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string>('');

  // period state
  const [period, setPeriod] = useState<{ items: Array<Record<string, string>>; highlights: string[]; narrative: string; total: number; negativeCount: number; period?: { from: string; to: string } } | null>(null);
  const [periodPage, setPeriodPage] = useState(1);
  // restock — fetch 1 lần (pageSize 100), lọc KPI ở client cho mượt, không reload nháy
  const [restock, setRestock] = useState<{ items: RestockItem[]; total: number; kpi: Record<string, number>; highlights: string[]; narrative: string; window?: { from: string; to: string; monthsObserved: string } } | null>(null);
  const [restockPage, setRestockPage] = useState(1);
  const [pickedRestock, setPickedRestock] = useState<Set<string>>(new Set());
  const [thresholdNote, setThresholdNote] = useState<string>('');
  // reuse
  const [reuse, setReuse] = useState<{ items: ReuseItem[]; total: number; note: string } | null>(null);
  const [reusePage, setReusePage] = useState(1);
  const [pickedReuse, setPickedReuse] = useState<Set<string>>(new Set());
  // activity
  const [activity, setActivity] = useState<{ items: ActivityItem[]; total: number } | null>(null);
  const [activityPage, setActivityPage] = useState(1);
  const [activityEntity, setActivityEntity] = useState<string | undefined>(undefined);
  const [activityAction, setActivityAction] = useState<string | undefined>(undefined);
  // ai optional
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  // threshold drawer
  const [drawer, setDrawer] = useState<RestockItem | null>(null);
  const [manualVal, setManualVal] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const appliedLabel = useMemo(() => {
    if (tab === 'lowstock' && restock?.window) return `Cửa sổ quan sát ${restock.window.from} → ${restock.window.to} · ${restock.window.monthsObserved} tháng`;
    return `${from?.format('YYYY-MM-DD') ?? ''} → ${to?.format('YYYY-MM-DD') ?? ''}`;
  }, [tab, restock, from, to]);

  /**
   * H3 (câu 40): nạp danh sách kho để có ô chọn kho (thay vì gõ tay).
   * Lỗi không chặn trang — bộ lọc vẫn gõ tay được.
   */
  const loadWarehouses = useCallback(async () => {
    try {
      const rows = await fetchWarehouses();
      setWarehouses(
        rows.map((w) => ({
          warehouseCode: w.warehouseCode,
          warehouseName: w.warehouseName,
          warehouseType: w.warehouseType,
        })),
      );
    } catch {
      setWarehouses([]);
    }
  }, []);

  const loadPeriod = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetchInventorySummary({
        from: toISO(from), to: toISO(to),
        warehouseCode: warehouseCode.trim().toUpperCase() || undefined,
        materialCode: materialCode.trim().toUpperCase() || undefined,
        page: periodPage, pageSize: 20,
      });
      setPeriod({ items: res.items as unknown as Array<Record<string, string>>, highlights: res.highlights, narrative: res.narrative, total: res.total, negativeCount: res.negativeCount, period: res.period });
      setUpdatedAt(res.updatedAt);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Không tải được nhập xuất tồn. Hãy kiểm tra quyền stock:view/outbound:view rồi bấm Thử lại.';
      setError(msg); setPeriod(null);
    } finally { setLoading(false); }
  }, [from, to, warehouseCode, materialCode, periodPage]);

  const loadRestock = useCallback(async () => {
    // Fetch 1 lần pageSize 100 rồi lọc KPI/từ khóa ở client cho mượt, không reload nháy.
    setLoading(true); setError(null);
    try {
      const res = await fetchRestock({
        warehouseCode: warehouseCode.trim().toUpperCase() || undefined,
        materialCode: materialCode.trim().toUpperCase() || undefined,
        page: 1, pageSize: 100,
      });
      setRestock({ items: res.items, total: res.total, kpi: res.kpi as unknown as Record<string, number>, highlights: res.highlights, narrative: res.narrative, window: res.window });
      setUpdatedAt(res.updatedAt);
      try {
        const cfg = await fetchThresholdConfig();
        setThresholdNote(String((cfg as { note?: string }).note ?? ''));
      } catch { /* bỏ qua */ }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
        ?? (e as { message?: string })?.message
        ?? 'Không tổng hợp được gợi ý nhập kho.';
      setError(msg); setRestock(null);
    } finally { setLoading(false); }
  }, [warehouseCode, materialCode, restockPage]);

  const loadReuse = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetchReuse({
        warehouseCode: warehouseCode.trim().toUpperCase() || undefined,
        materialCode: materialCode.trim().toUpperCase() || undefined,
        q: keyword.trim() || undefined, page: reusePage, pageSize: 20,
      });
      setReuse({ items: res.items, total: res.total, note: res.note });
      setUpdatedAt(res.updatedAt);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Không tải được gợi ý thu hồi. Hãy bấm Thử lại.';
      setError(msg); setReuse(null);
    } finally { setLoading(false); }
  }, [warehouseCode, materialCode, keyword, reusePage]);

  const loadActivity = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetchActivity({
        entity: activityEntity, action: activityAction, q: keyword.trim() || undefined,
        from: toISO(from), to: toISO(to), page: activityPage, pageSize: 20,
      });
      setActivity({ items: res.items, total: res.total });
      setUpdatedAt(res.updatedAt);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Không tải được nhật ký. Cần quyền history:view.';
      setError(msg); setActivity(null);
    } finally { setLoading(false); }
  }, [activityEntity, activityAction, keyword, from, to, activityPage]);

  const reload = useCallback(() => {
    if (tab === 'period') void loadPeriod();
    else if (tab === 'lowstock') void loadRestock();
    else if (tab === 'reusable') void loadReuse();
    else void loadActivity();
  }, [tab, loadPeriod, loadRestock, loadReuse, loadActivity]);

  // Tự tải khi đổi tab / phân trang server (period/activity/reuse). Tab lowstock fetch 1 lần, KPI lọc client nên KHÔNG reload khi bấm KPI.
  useEffect(() => {
    setAiText(null);
    const t = setTimeout(() => { void reload(); }, tab === 'reusable' ? 400 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, periodPage, reusePage, activityPage, activityEntity, activityAction]);

  // H3 (câu 40): nạp danh sách kho MỘT LẦN khi mở trang (dùng cho ô chọn
  // kho ở tab cảnh báo tồn thấp). Lỗi -> bỏ qua, người dùng vẫn gõ tay.
  useEffect(() => {
    void loadWarehouses();
  }, [loadWarehouses]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (tab === 'lowstock') return; // lọc client, không fetch lại -> hết nháy
      if (tab === 'reusable') { setReusePage(1); void loadReuse(); }
      else if (tab === 'activity') { setActivityPage(1); void loadActivity(); }
      else { setPeriodPage(1); void loadPeriod(); }
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword, warehouseCode, materialCode, from, to]);

  // Lọc client cho tab gợi ý nhập: bấm KPI / gõ tìm kiếm không gọi API, không unmount -> mượt, không nháy.
  // H3 (câu 40): dùng helper chung để lọc THEO KHO / theo mã / theo từ khoá.
  const restockFiltered = useMemo(() => {
    const items = restock?.items ?? [];
    const byStatus = items.filter((r) => {
      if (statusFilter && statusFilter !== '__watch') {
        if (!String(r.status ?? '').includes(statusFilter)) return false;
      }
      if (statusFilter === '__watch') {
        const s = String(r.status ?? '');
        if (s.includes('HẾT HÀNG') || s.includes('Dưới ngưỡng') || s.includes('Sắp chạm') || s.includes('An toàn') || s.includes('Thu hồi')) return false;
      }
      return true;
    });
    const byWarehouse = filterByWarehouse(byStatus, warehouseCode);
    const byMaterial = filterByMaterial(byWarehouse, materialCode);
    return filterByKeyword(byMaterial, keyword);
  }, [restock, statusFilter, keyword, warehouseCode, materialCode]);

  const restockPaged = useMemo(() => {
    const start = (restockPage - 1) * 20;
    return restockFiltered.slice(start, start + 20);
  }, [restockFiltered, restockPage]);

  useEffect(() => { setRestockPage(1); }, [statusFilter, keyword, warehouseCode, materialCode]);

  const explainByAi = async () => {
    if (!canUseAi) { message.warning('Bạn chưa có quyền ai:use nên không dùng diễn giải AI. Số liệu code vẫn đầy đủ.'); return; }
    setAiLoading(true);
    try {
      if (tab === 'period') {
        const r = await postAiReport({ type: 'custom', from: toISO(from) ?? '', to: toISO(to) ?? '' });
        setAiText(r.summary);
      } else if (tab === 'lowstock') {
        const w = restock?.window;
        const r = await postAiLowStock({ from: w?.from, to: w?.to });
        setAiText(r.summary);
      } else {
        const r = await postAiReusable({});
        setAiText(r.summary);
      }
    } catch {
      setAiText(null);
      message.error('AI tạm thời không khả dụng — vẫn giữ diễn giải bằng code (0 token).');
    } finally { setAiLoading(false); }
  };

  const saveThreshold = async () => {
    if (!drawer || !canEditThreshold) return;
    setSaving(true);
    try {
      await upsertThreshold(drawer.materialCode, manualVal);
      message.success(`Đã lưu ngưỡng tay cho ${drawer.materialCode}`);
      setDrawer(null); setManualVal(null);
      void loadRestock();
    } catch {
      message.error('Không lưu được ngưỡng tay. Hãy thử lại.');
    } finally { setSaving(false); }
  };

  const createInboundDraft = () => {
    const items = (restock?.items ?? []).filter((x) => pickedRestock.has(`${x.warehouseCode}|${x.materialCode}`));
    if (!items.length) { message.warning('Hãy tích chọn ít nhất một mã gợi ý nhập.'); return; }
    navigate(ROUTES.inboundCreate, {
      state: {
        importedReceipt: {
          documentNumber: '', documentDate: dayjs().format('YYYY-MM-DD'),
          inboundParty: '', warehouseCode: items[0].warehouseCode,
          description: `Tạo từ gợi ý nhập kho Mela AI (${appliedLabel})`,
          materials: items.map((x) => ({ materialCode: x.materialCode, materialName: x.materialName, unit: x.unit || '', quantity: Math.max(1, Number(x.shortage) || 1) })),
        },
      },
    });
  };

  const createOutboundDraft = () => {
    const items = (reuse?.items ?? []).filter((x) => pickedReuse.has(`${x.warehouseCode}|${x.materialCode}`));
    if (!items.length) { message.warning('Hãy tích chọn ít nhất một mã thu hồi.'); return; }
    // OutboundManagement chưa đọc prefill: chuyển qua query + state để không vỡ module xuất kho.
    const codes = items.map((x) => `${x.materialCode}:${x.quantity}`).join(',');
    navigate(`${ROUTES.outbound}?reuse=${encodeURIComponent(codes)}`, { state: { reuseItems: items } });
    message.info(`Đã chuyển ${items.length} mã sang phiếu xuất. AI/hệ thống không tự tạo phiếu.`);
  };

  const periodColumns: TableColumnsType<Record<string, string>> = [
    { title: 'Kho', dataIndex: 'warehouseCode', key: 'warehouseCode', width: 110, sorter: (a, b) => String(a.warehouseCode).localeCompare(String(b.warehouseCode)) },
    { title: 'Mã VT', dataIndex: 'materialCode', key: 'materialCode', width: 140 },
    { title: 'Tên vật tư', dataIndex: 'materialName', key: 'materialName', ellipsis: true },
    { title: 'Tồn đầu', dataIndex: 'opening', key: 'opening', align: 'right', render: fmtN, sorter: (a, b) => Number(a.opening) - Number(b.opening) },
    { title: 'Nhập', dataIndex: 'inbound', key: 'inbound', align: 'right', render: fmtN, sorter: (a, b) => Number(a.inbound) - Number(b.inbound) },
    { title: 'Xuất', dataIndex: 'outbound', key: 'outbound', align: 'right', render: fmtN, sorter: (a, b) => Number(a.outbound) - Number(b.outbound) },
    {
      title: 'Tồn cuối', dataIndex: 'closing', key: 'closing', align: 'right', render: (v: string) => {
        const n = Number(v);
        return <span style={n < 0 ? { color: '#b91c1c', fontWeight: 800 } : undefined}>{fmtN(v)}</span>;
      },
      sorter: (a, b) => Number(a.closing) - Number(b.closing),
    },
  ];

  const restockColumns: TableColumnsType<RestockItem> = [
    { title: 'Kho', dataIndex: 'warehouseCode', key: 'warehouseCode', width: 100 },
    { title: 'Mã VT', dataIndex: 'materialCode', key: 'materialCode', width: 130 },
    { title: 'Tồn', dataIndex: 'closing', key: 'closing', align: 'right', width: 100, render: fmtN, sorter: (a, b) => Number(a.closing) - Number(b.closing) },
    {
      title: 'Tồn/Ngưỡng', key: 'bar', width: 150,
      render: (_, r) => {
        const pct = r.threshold && Number(r.threshold) > 0 ? Math.min(100, (Number(r.closing) / Number(r.threshold)) * 100) : 0;
        const color = r.status.includes('HẾT') || r.status.includes('Dưới') ? '#b91c1c' : r.status.includes('Sắp') ? '#d97706' : '#16a34a';
        return (
          <Tooltip title={`Tồn ${fmtN(r.closing)} / Ngưỡng ${fmtN(r.threshold)} · Công thức: MAX(1, CEIL(TB xuất × tháng dự phòng))`}>
            <div style={{ height: 8, borderRadius: 99, background: '#eef2f7', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: color, transition: 'width 200ms' }} />
            </div>
          </Tooltip>
        );
      },
    },
    { title: 'TB xuất/tháng', dataIndex: 'avgOutboundPerMonth', key: 'avg', align: 'right', width: 120, render: fmtN },
    { title: 'Nhóm', dataIndex: 'groupCode', key: 'group', width: 70, render: (v: string) => <Tag>{v || '—'}</Tag> },
    { title: 'Ngưỡng', dataIndex: 'threshold', key: 'threshold', align: 'right', width: 90, render: fmtN },
    { title: 'Thiếu', dataIndex: 'shortage', key: 'shortage', align: 'right', width: 90, render: fmtN },
    { title: 'Tình trạng', dataIndex: 'status', key: 'status', width: 220, render: (v: string) => statusTag(v) },
    {
      // H3 (câu 40): cho biết ngưỡng đang dùng lấy từ đâu — riêng theo kho,
      // chung theo mã, hay công thức BA.
      title: 'Nguồn ngưỡng', dataIndex: 'thresholdSource', key: 'thresholdSource', width: 150,
      render: (v: string | undefined) => (
        <Tag color={thresholdSourceColor(v)}>{thresholdSourceLabel(v)}</Tag>
      ),
    },
    {
      title: 'Thao tác', key: 'act', width: 130, fixed: 'right' as const,
      render: (_, r) => (
        <Space>
          <Tooltip title={canEditThreshold ? 'Nhập/sửa ngưỡng tay (catalog:manage)' : 'Cần quyền catalog:manage để sửa ngưỡng tay'}>
            <Button size="small" disabled={!canEditThreshold} onClick={() => { setDrawer(r); setManualVal(r.threshold ? Number(r.threshold) : null); }}>Ngưỡng tay</Button>
          </Tooltip>
        </Space>
      ),
    },
  ];

  const reuseColumns: TableColumnsType<ReuseItem> = [
    {
      title: 'Chọn', key: 'pick', width: 60, fixed: 'left' as const,
      render: (_, r) => {
        const k = `${r.warehouseCode}|${r.materialCode}`;
        return <input type="checkbox" aria-label={`Chọn ${r.materialCode}`} checked={pickedReuse.has(k)} onChange={() => setPickedReuse((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />;
      },
    },
    { title: 'Kho', dataIndex: 'warehouseCode', key: 'warehouseCode', width: 110 },
    { title: 'Mã VT', dataIndex: 'materialCode', key: 'materialCode', width: 140 },
    { title: 'Tên', dataIndex: 'materialName', key: 'materialName', ellipsis: true },
    { title: 'SL', dataIndex: 'quantity', key: 'quantity', align: 'right', width: 100, render: fmtN },
    {
      title: 'Tình trạng', key: 'qc', width: 150,
      render: (_, r) => <Tag color={r.qcBadge === 'Chưa QC' ? 'default' : 'green'}>{r.qcBadge}</Tag>,
    },
    {
      title: 'Ghi chú', key: 'note', ellipsis: true,
      render: (_, r) => (
        <Space direction="vertical" size={2}>
          <span>{r.note || '—'}</span>
          {r.baseCode && <Tag color={r.canCompensate ? 'blue' : 'default'}>{r.canCompensate ? `Có thể bù cho mã ${r.baseCode} đang thiếu` : `Mã gốc ${r.baseCode}`}</Tag>}
        </Space>
      ),
    },
  ];

  const activityColumns: TableColumnsType<ActivityItem> = [
    {
      title: 'Thời gian', dataIndex: 'createdAt', key: 'createdAt', width: 170,
      render: (v: string) => { try { return new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch { return v; } },
    },
    { title: 'Người thực hiện', key: 'actor', width: 180, render: (_, r) => r.actorName || r.actorUsername || 'Hệ thống' },
    { title: 'Hành động', dataIndex: 'action', key: 'action', width: 220 },
    { title: 'Loại chứng từ', dataIndex: 'entity', key: 'entity', width: 160, render: (v: string | null) => v || '—' },
    { title: 'Mã chứng từ', dataIndex: 'entityId', key: 'entityId', width: 200, render: (v: string | null) => v ? String(v).slice(0, 8).toUpperCase() : '—' },
  ];

  const kpi = restock?.kpi;
  const kpiTotal = Number(kpi?.total ?? 0) || 1;

  return (
    <main style={{ background: '#f3f7fb', padding: '24px 20px', minHeight: '100vh', boxSizing: 'border-box', fontFamily: 'Arial, sans-serif', color: '#102c4a' }}>
      <style>{`.ai-report-filter .ant-picker{height:${CTRL_H}px !important;border-radius:10px !important;width:100%;display:flex;align-items:center;}.ai-report-filter .ant-picker-input>input{height:28px !important;border:none !important;background:transparent !important;box-shadow:none !important;padding:0 !important;}.ai-report-filter .ant-input-affix-wrapper{height:${CTRL_H}px !important;border-radius:10px !important;display:flex;align-items:center;padding:0 11px !important;}.ai-report-filter .ant-input-affix-wrapper>input.ant-input{height:28px !important;min-height:28px !important;border:none !important;background:transparent !important;box-shadow:none !important;padding:0 !important;flex:1;min-width:0;}.ai-report-filter input.ant-input:not(.ant-input-affix-wrapper input){height:${CTRL_H}px !important;border-radius:10px !important;}.ai-report-filter .ant-select-selector{height:${CTRL_H}px !important;border-radius:10px !important;display:flex;align-items:center;}.ai-report-filter .ant-select-selection-search-input{height:36px !important;border:none !important;background:transparent !important;box-shadow:none !important;}.ai-report-filter .ant-btn{height:${CTRL_H}px !important;border-radius:10px !important;font-weight:600;display:inline-flex;align-items:center;}.ai-report-kpi{transition:box-shadow 150ms ease,transform 150ms ease,background 150ms ease !important;}.ai-report-kpi:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(15,60,107,.12);}.ai-report-kpi-active{box-shadow:0 0 0 2px #1677ff33,0 4px 14px rgba(22,119,255,.15) !important;background:#f0f6ff !important;}.ai-report-tabs .ant-tabs-tab{font-size:14.5px !important;font-weight:600 !important;padding:10px 4px !important;}.ai-report-tabs .ant-tabs-tab-active .ant-tabs-tab-btn{color:#0756a6 !important;font-weight:700 !important;}.ai-report-table .ant-table-thead>tr>th{font-size:13.5px !important;font-weight:700 !important;color:#1e3a56 !important;background:#eef4fa !important;padding:12px 12px !important;white-space:nowrap;}.ai-report-table .ant-table-tbody>tr>td{font-size:14px !important;color:#243d55 !important;padding:12px !important;line-height:1.55;}.ai-report-table .ant-table-tbody>tr:hover>td{background:#f2f8fe !important;}.ai-report-card .ant-card-head-title{font-size:15px !important;font-weight:700 !important;color:#16385b !important;white-space:normal;}.ai-report-card .ant-descriptions-item-label{font-size:13px !important;font-weight:700 !important;}.ai-report-card .ant-descriptions-item-content{font-size:13.5px !important;}`}</style>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
        <div style={{ padding: '10px 20px 11px', borderRadius: 16, border: '1px solid #e2eef8', background: '#fff', boxShadow: '0 1px 8px rgba(2,132,199,.08)' }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>Báo cáo / Mela AI beta</div>
          <h1 style={{ margin: '4px 0 7px', fontSize: 22, fontWeight: 700, color: '#1d3f5e', lineHeight: 1.3 }}>Báo cáo Mela AI beta nhập xuất tồn</h1>
          <p style={{ color: '#64748b', margin: 0 }}>Số liệu do backend tính từ kho thật, AI chỉ diễn giải. Không bịa số. Tồn cuối = Tồn đầu + Nhập − Xuất.</p>
        </div>
        <Space wrap size={8} align="center">
          <Tag color="green" style={{ height: CTRL_H, display: 'inline-flex', alignItems: 'center', borderRadius: 10, margin: 0 }}>Dữ liệu thời gian thực • cập nhật lúc {nowHM(updatedAt) || '--:--'}</Tag>
          <Button size="middle" style={headerBtnStyle} icon={<ReloadOutlined />} onClick={reload} loading={loading}>Làm mới</Button>
          <Tooltip title={canUseAi ? 'Gửi tối đa 20 dòng đã tổng hợp cho Gemini, lỗi thì giữ diễn giải code' : 'Cần quyền ai:use mới bật được diễn giải AI'}>
            <Button size="middle" style={headerBtnStyle} icon={<RobotOutlined />} onClick={explainByAi} loading={aiLoading} disabled={!canUseAi}>Diễn giải bằng AI</Button>
          </Tooltip>
          <Button
            size="middle" style={headerBtnStyle}
            icon={<ExportOutlined />}
            onClick={() => {
              if (tab === 'period' && period) downloadCsv('nhap-xuat-ton.csv', [['Kho', 'Mã VT', 'Tên', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối'], ...period.items.map((r) => [r.warehouseCode, r.materialCode, r.materialName, r.opening, r.inbound, r.outbound, r.closing])]);
              else if (tab === 'lowstock' && restock) downloadCsv('goi-y-nhap.csv', [['Kho', 'Mã', 'Tồn', 'TB xuất/tháng', 'Nhóm', 'Ngưỡng', 'Thiếu', 'Tình trạng'], ...restock.items.map((r) => [r.warehouseCode, r.materialCode, r.closing, r.avgOutboundPerMonth, r.groupCode, r.threshold, r.shortage, r.status])]);
              else if (tab === 'reusable' && reuse) downloadCsv('goi-y-xuat.csv', [['Kho', 'Mã', 'Tên', 'SL', 'Tình trạng'], ...reuse.items.map((r) => [r.warehouseCode, r.materialCode, r.materialName, r.quantity, r.qcBadge])]);
              else message.warning('Chưa có dữ liệu để xuất.');
            }}
          >
            Xuất CSV
          </Button>
        </Space>
      </header>

      <Tabs
        className="ai-report-tabs"
        activeKey={tab}
        onChange={(k) => { setTab(k as MainTab); setError(null); setStatusFilter(undefined); }}
        items={[
          { key: 'period', label: '1. Nhập xuất tồn' },
          { key: 'lowstock', label: '2. Gợi ý nhập kho (ngưỡng BA)' },
          { key: 'reusable', label: '3. Gợi ý xuất kho (thu hồi)' },
          { key: 'activity', label: '4. Nhật ký hoạt động tạo lệnh' },
        ]}
      />

      <Card size="small" className="ai-report-filter" style={{ marginBottom: 12, position: 'sticky', top: 0, zIndex: 5, borderRadius: 12 }}>
        <Row gutter={[12, 12]} align="top">
          {(tab === 'period' || tab === 'activity') && (
            <>
              <Col xs={12} md={tab === 'activity' ? 4 : 5}>
                <div style={labelStyle}>Từ ngày</div>
                <DatePicker value={from} onChange={setFrom} format={DATE_FMT} style={ctrlStyle} aria-label="Từ ngày" />
              </Col>
              <Col xs={12} md={tab === 'activity' ? 4 : 5}>
                <div style={labelStyle}>Đến ngày</div>
                <DatePicker value={to} onChange={setTo} format={DATE_FMT} style={ctrlStyle} aria-label="Đến ngày" />
              </Col>
            </>
          )}
          {tab === 'period' && (
            <>
              <Col xs={12} md={4}>
                <div style={labelStyle}>Kho (ví dụ KCTY)</div>
                <Input value={warehouseCode} onChange={(e) => setWarehouseCode(e.target.value)} placeholder="KCTY" style={ctrlStyle} aria-label="Kho" allowClear />
              </Col>
              <Col xs={12} md={4}>
                <div style={labelStyle}>Mã vật tư</div>
                <Input value={materialCode} onChange={(e) => setMaterialCode(e.target.value)} placeholder="LED-P3-01" style={ctrlStyle} aria-label="Mã vật tư" allowClear />
              </Col>
              <Col xs={24} md={6}>
                <div style={labelStyle}>Tìm trong bảng</div>
                <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm kho hoặc mã vật tư…" style={ctrlStyle} aria-label="Tìm trong bảng" allowClear prefix={<SearchOutlined style={{ color: '#94a3b8' }} />} />
              </Col>
            </>
          )}
          {(tab === 'lowstock' || tab === 'reusable') && (
            <>
              <Col xs={12} md={7}>
                {/*
                  H3 (câu 40): chọn KHO từ danh sách thật (kể cả kho thu hồi)
                  — mỗi kho một ngưỡng riêng. Vẫn gõ tay được nếu API kho lỗi.
                */}
                <div style={labelStyle}>Kho</div>
                <Select
                  value={warehouseCode || undefined}
                  onChange={(value) => setWarehouseCode(String(value ?? ''))}
                  placeholder="Tất cả kho"
                  style={ctrlStyle}
                  aria-label="Kho"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  options={toWarehouseOptions(warehouses)}
                  notFoundContent="Chưa tải được danh sách kho — có thể gõ mã kho"
                />
              </Col>
              <Col xs={12} md={7}>
                <div style={labelStyle}>Mã vật tư</div>
                <Input value={materialCode} onChange={(e) => setMaterialCode(e.target.value)} placeholder="Lọc theo mã vật tư" style={ctrlStyle} aria-label="Mã vật tư" allowClear />
              </Col>
              <Col xs={24} md={10}>
                <div style={labelStyle}>Tìm trong bảng</div>
                <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Gõ để lọc ngay trong bảng đã tải (không tải lại)…" style={ctrlStyle} aria-label="Tìm trong bảng" allowClear prefix={<SearchOutlined style={{ color: '#94a3b8' }} />} />
              </Col>
            </>
          )}
          {tab === 'activity' && (
            <>
              <Col xs={12} md={5}>
                <div style={labelStyle}>Loại chứng từ</div>
                <Select value={activityEntity} onChange={setActivityEntity} allowClear placeholder="Tất cả" style={ctrlStyle} options={[{ value: 'inbound-voucher', label: 'Phiếu nhập' }, { value: 'outbound-voucher', label: 'Phiếu xuất' }, { value: 'stocktake', label: 'Đợt kiểm kê' }]} />
              </Col>
              <Col xs={12} md={5}>
                <div style={labelStyle}>Hành động</div>
                <Select value={activityAction} onChange={setActivityAction} allowClear placeholder="Tất cả" style={ctrlStyle} options={[{ value: 'CREATE', label: 'Tạo' }, { value: 'UPDATE', label: 'Sửa' }, { value: 'CONFIRM', label: 'Xác nhận/duyệt' }, { value: 'CANCEL', label: 'Hủy/xóa' }, { value: 'STOCKTAKE', label: 'Kiểm kê' }]} />
              </Col>
              <Col xs={24} md={6}>
                <div style={labelStyle}>Mã chứng từ</div>
                <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Mã phiếu / đợt kiểm kê…" style={ctrlStyle} allowClear prefix={<SearchOutlined style={{ color: '#94a3b8' }} />} />
              </Col>
            </>
          )}
        </Row>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12, paddingTop: 12, borderTop: '1px solid #dbe5ef', color: '#64748b', fontSize: 12.5 }}>
          <span>{appliedLabel || 'Mặc định 7 ngày gần nhất · Tất cả kho'}</span>
          <span>{tab === 'lowstock' ? 'Bấm thẻ KPI để lọc ngay, không tải lại — không nháy. Công thức BA: TB/tháng = Tổng xuất ÷ số tháng; Ngưỡng = MAX(1, CEIL(TB × tháng dự phòng)).' : 'Thiếu quyền sẽ hiện thông báo rõ ràng thay vì bảng trống.'}</span>
        </div>
      </Card>

      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} action={<Button size="middle" style={headerBtnStyle} onClick={reload}>Thử lại</Button>} />}

      {loading && !period && !restock && !reuse && !activity && <Skeleton active paragraph={{ rows: 6 }} />}

      {tab === 'period' && period && (
        <>
          <Card size="small" className="ai-report-card" title="Tóm tắt cho kế toán (code tính, không tốn token AI)" style={{ marginBottom: 12 }}>
            <Descriptions size="small" column={{ xs: 1, sm: 2, md: 4 }} bordered style={{ marginBottom: 12 }}>
              <Descriptions.Item label="Kỳ báo cáo">{period.period?.from ?? ''} → {period.period?.to ?? ''}</Descriptions.Item>
              <Descriptions.Item label="Tổng dòng (kho × mã)">{period.total}</Descriptions.Item>
              <Descriptions.Item label="Công thức">Tồn cuối = Tồn đầu + Nhập − Xuất</Descriptions.Item>
              <Descriptions.Item label="Tồn cuối âm">{period.negativeCount > 0 ? `${period.negativeCount} dòng cần kiểm tra` : 'Không có'}</Descriptions.Item>
            </Descriptions>
            <Row gutter={[12, 12]}>
              {period.highlights.slice(1).map((h, i) => (
                <Col xs={24} md={8} key={i}>
                  <Card size="small" style={{ background: i === period.highlights.length - 2 && period.negativeCount > 0 ? '#fef2f2' : '#f8fafc', borderColor: '#dbe5ef' }}>
                    <Tag color={i === 0 ? 'blue' : i === 1 ? 'volcano' : period.negativeCount > 0 ? 'red' : 'green'}>
                      {i === 0 ? 'Nhập nhiều nhất' : i === 1 ? 'Xuất nhiều nhất' : 'Kiểm soát tồn'}
                    </Tag>
                    <div style={{ marginTop: 8, lineHeight: 1.6 }}>{h}</div>
                  </Card>
                </Col>
              ))}
            </Row>
            {period.negativeCount > 0 && <Alert type="warning" showIcon message={`${period.negativeCount} dòng tồn cuối âm cần kiểm tra phiếu xuất / hoàn nhập.`} style={{ marginTop: 12 }} />}
          </Card>
          <Card size="small" className="ai-report-card" title={`Bảng nhập xuất tồn · ${period.total} dòng · Tồn cuối = Tồn đầu + Nhập − Xuất`}>
            <Table className="ai-report-table"
              rowKey={(r) => `${r.warehouseCode}|${r.materialCode}`}
              columns={periodColumns}
              dataSource={period.items}
              loading={loading}
              pagination={{ current: periodPage, pageSize: 20, total: period.total, onChange: setPeriodPage, showSizeChanger: false }}
              scroll={{ x: 900 }}
              sticky
              locale={{ emptyText: <Empty description="Kỳ này chưa có số liệu phù hợp. Thử nới kỳ, bỏ lọc kho/mã." /> }}
            />
          </Card>
        </>
      )}

      {tab === 'lowstock' && restock && (
        <>
          <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
            {[
              { k: 'HẾT HÀNG', label: 'Hết hàng', color: '#b91c1c', v: (restock.kpi.outOfStock ?? 0) },
              { k: 'Dưới ngưỡng', label: 'Dưới ngưỡng', color: '#ea580c', v: (restock.kpi.below ?? 0) },
              { k: 'Sắp chạm ngưỡng', label: 'Sắp chạm ngưỡng', color: '#b45309', v: (restock.kpi.soon ?? 0) },
              { k: 'An toàn', label: 'An toàn', color: '#16a34a', v: (restock.kpi.safe ?? 0) },
              { k: '__watch', label: 'Theo dõi / Thiếu DL', color: '#64748b', v: (restock.kpi.watch ?? 0) },
              { k: 'Thu hồi – theo dõi tồn', label: 'Thu hồi', color: '#0756a6', v: (restock.kpi.recovered ?? 0) },
            ].map((c) => {
              const active = statusFilter === c.k;
              return (
              <Col xs={12} md={4} key={c.label}>
                <Card
                  size="small" hoverable
                  className={active ? 'ai-report-kpi ai-report-kpi-active' : 'ai-report-kpi'}
                  onClick={() => { setStatusFilter(active ? undefined : c.k); setRestockPage(1); }}
                  style={{ borderTop: `3px solid ${c.color}`, cursor: 'pointer', minHeight: 86, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}
                  aria-label={`Lọc ${c.label}`}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter(active ? undefined : c.k); setRestockPage(1); } }}
                >
                  <div style={{ fontSize: 12, color: '#64748b' }}>{c.label}{active ? ' · đang lọc (bấm lại để bỏ)' : ''}</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: c.color }}>{c.v} <span style={{ fontSize: 12, fontWeight: 400 }}>({(((c.v as number) / kpiTotal) * 100).toFixed(1)}%)</span></div>
                </Card>
              </Col>
              );
            })}
          </Row>
          <Card size="small" className="ai-report-card" title={`Gợi ý nhập kho theo ngưỡng BA · ${restock.window ? `${restock.window.from} → ${restock.window.to} (${restock.window.monthsObserved} tháng quan sát)` : ''}${statusFilter ? ` · đang lọc: ${statusFilter === '__watch' ? 'Theo dõi / Thiếu DL' : statusFilter}` : ''} · ${restockFiltered.length} dòng`} style={{ marginBottom: 12 }}>
            <Descriptions size="small" column={{ xs: 1, sm: 2, md: 4 }} bordered style={{ marginBottom: 12 }}>
              <Descriptions.Item label="Cửa sổ quan sát">{restock.window ? `${restock.window.from} → ${restock.window.to}` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Số tháng quan sát">{restock.window?.monthsObserved ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="Công thức ngưỡng" span={2}>TB xuất/tháng = Tổng xuất ÷ số tháng · Ngưỡng = MAX(1, CEIL(TB × tháng dự phòng))</Descriptions.Item>
              {/*
                H3 (câu 40): ngưỡng có thể khác nhau giữa các kho. Cột "Nguồn
                ngưỡng" trong bảng cho biết dòng này đang dùng ngưỡng riêng của
                kho hay ngưỡng chung theo mã.
              */}
              <Descriptions.Item label="Nguồn ngưỡng" span={2}>
                Ngưỡng riêng theo kho (ưu tiên) → ngưỡng chung theo mã → công thức BA A–H
              </Descriptions.Item>
            </Descriptions>
            <Row gutter={[12, 12]} style={{ marginBottom: 4 }}>
              <Col xs={24} md={8}>
                <Card size="small" style={{ background: '#f8fafc', borderColor: '#dbe5ef' }}>
                  <Statistic title="Đã xét (kho × mã)" value={restock.total} />
                  <div style={{ marginTop: 6, color: '#475569', fontSize: 12.5 }}>Số liệu thật từ tồn kho / giao dịch xuất trong cửa sổ quan sát.</div>
                </Card>
              </Col>
              <Col xs={24} md={8}>
                <Card size="small" style={{ background: '#fef2f2', borderColor: '#fecaca' }}>
                  <Tag color="red">Cần nhập ngay</Tag>
                  <div style={{ marginTop: 8, lineHeight: 1.6 }}>{restock.highlights[1] ?? '—'}</div>
                </Card>
              </Col>
              <Col xs={24} md={8}>
                <Card size="small" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                  <Tag color="gold">Sắp chạm ngưỡng</Tag>
                  <div style={{ marginTop: 8, lineHeight: 1.6 }}>{restock.highlights[2] ?? '—'}</div>
                </Card>
              </Col>
            </Row>
            {thresholdNote && <p style={{ color: '#64748b', fontSize: 12.5 }}>{thresholdNote}</p>}
            {aiText && <Alert type="info" showIcon message="Diễn giải bổ sung bằng AI (tùy chọn)" description={<span style={{ whiteSpace: 'pre-wrap' }}>{aiText}</span>} style={{ marginTop: 12 }} />}
            <Space style={{ marginTop: 12 }} wrap size={8} align="center">
              <Button type="primary" size="middle" style={headerBtnStyle} onClick={createInboundDraft} disabled={pickedRestock.size === 0}>Tạo phiếu nhập nháp từ gợi ý ({pickedRestock.size})</Button>
              <span style={{ color: '#64748b', fontSize: 12.5 }}>AI/hệ thống không tự tạo phiếu. Người lập phiếu tích chọn rồi mang sang form nhập kho.</span>
            </Space>
          </Card>
          <Card size="small" className="ai-report-card" title={`Bảng cảnh báo tồn thấp · ${restockFiltered.length} dòng${statusFilter ? ' (đã lọc)' : ''}`}>
            <Table className="ai-report-table"
              rowKey={(r) => `${r.warehouseCode}|${r.materialCode}`}
              columns={restockColumns}
              dataSource={restockPaged}
              loading={loading}
              rowSelection={{
                selectedRowKeys: [...pickedRestock],
                onChange: (_, rows) => setPickedRestock(new Set((rows as RestockItem[]).map((r) => `${r.warehouseCode}|${r.materialCode}`))),
              }}
              expandable={{
                expandedRowRender: (r) => (
                  <div style={{ fontSize: 12.5, color: '#355575' }}>
                    Tồn: {fmtN(r.closing)} · TB xuất/tháng: {fmtN(r.avgOutboundPerMonth)} · Nhóm {r.groupCode} · Tháng dự phòng {fmtN(r.safetyMonths)} · Ngưỡng {fmtN(r.threshold)} · Thiếu {fmtN(r.shortage)} · Nguồn tồn: {r.actualCountDate ? `Thực kiểm ${String(r.actualCountDate).slice(0, 10)}` : 'Số sổ'}
            </div>
                ),
              }}
              pagination={{ current: restockPage, pageSize: 20, total: restockFiltered.length, onChange: setRestockPage, showSizeChanger: false }}
              scroll={{ x: 1100 }}
              sticky
              locale={{ emptyText: <Empty description={statusFilter ? `Không có mã nào thuộc "${statusFilter === '__watch' ? 'Theo dõi / Thiếu DL' : statusFilter}". Bấm lại thẻ KPI để bỏ lọc.` : 'Không có mã dưới ngưỡng trong cửa sổ quan sát.'} /> }}
            />
          </Card>
        </>
      )}

      {tab === 'reusable' && reuse && (
        <>
          <Card size="small" className="ai-report-card" title="Gợi ý xuất kho: vật tư thu hồi tái sử dụng" style={{ marginBottom: 12 }}>
            <p style={{ marginTop: 0, color: '#355575' }}>Liệt kê vật tư kho thu hồi có tồn &gt; 0. Ưu tiên trường QC/tình trạng đã có trong DB; DB chưa có cột QC thì hiện badge “Chưa QC”, sắp xếp đã-đạt-QC trước. {reuse.note}</p>
            <Space wrap size={8} align="center">
              <Button type="primary" size="middle" style={headerBtnStyle} onClick={createOutboundDraft} disabled={pickedReuse.size === 0}>Tạo phiếu xuất nháp từ mục đã chọn ({pickedReuse.size})</Button>
              <span style={{ color: '#64748b', fontSize: 12.5 }}>AI không tự tạo phiếu. Tick chọn mã rồi mang sang phiếu xuất nháp.</span>
            </Space>
          </Card>
          <Card size="small" className="ai-report-card" title={`Bảng thu hồi tái sử dụng · ${reuse.total} dòng`}>
            <Table className="ai-report-table"
              rowKey={(r) => `${r.warehouseCode}|${r.materialCode}`}
              columns={reuseColumns}
              dataSource={reuse.items}
              loading={loading}
              pagination={{ current: reusePage, pageSize: 20, total: reuse.total, onChange: setReusePage, showSizeChanger: false }}
              scroll={{ x: 900 }}
              sticky
              locale={{ emptyText: <Empty description="Đã kiểm tra kho thu hồi thật: hiện chưa có vật tư đủ điều kiện tái sử dụng." /> }}
            />
          </Card>
        </>
      )}

      {tab === 'activity' && activity && (
        <Card size="small" className="ai-report-card" title={`Nhật ký hoạt động tạo lệnh (audit-log thật) · ${activity.total} dòng`}>
          <p style={{ color: '#64748b' }}>Nguồn: bảng audit_logs — tạo / sửa / gửi duyệt / duyệt / từ chối / xóa phiếu nhập, phiếu xuất, đợt kiểm kê. Lỗi ghi log không làm hỏng nghiệp vụ.</p>
          <Table className="ai-report-table"
            rowKey="id"
            columns={activityColumns}
            dataSource={activity.items}
            loading={loading}
            pagination={{ current: activityPage, pageSize: 20, total: activity.total, onChange: setActivityPage, showSizeChanger: false }}
            scroll={{ x: 900 }}
            sticky
            locale={{ emptyText: <Empty description="Chưa có nhật ký phù hợp. Khi phiếu nhập/xuất được duyệt hoặc đợt kiểm kê được tạo, backend sẽ ghi vào audit_logs." /> }}
          />
        </Card>
      )}

      {!period && !restock && !reuse && !activity && !error && !loading && (
        <Card size="small"><Empty description="Chọn tab và bộ lọc, hệ thống tự tổng hợp. Không cần bấm Tổng hợp." /></Card>
      )}

      <Drawer title={drawer ? `Ngưỡng tay · ${drawer.materialCode}` : 'Ngưỡng tay'} open={!!drawer} onClose={() => setDrawer(null)} width={380}>
        {drawer && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Alert type="warning" showIcon message="Ngưỡng áp dụng = ngưỡng tay (nếu có), ngược lại = ngưỡng tính toán. Lưu người sửa + thời gian." />
            <div>Tồn hiện tại: <b>{fmtN(drawer.closing)}</b> · Ngưỡng tính toán: <b>{fmtN(drawer.threshold)}</b> · Nhóm {drawer.groupCode}</div>
            <InputNumber value={manualVal} onChange={(v) => setManualVal(typeof v === 'number' ? v : null)} min={0} style={{ width: '100%' }} placeholder="Để trống để xóa ngưỡng tay" aria-label="Ngưỡng nhập tay" />
            <Button type="primary" loading={saving} onClick={saveThreshold} disabled={!canEditThreshold}>Lưu ngưỡng tay</Button>
            {!canEditThreshold && <span style={{ color: '#b91c1c', fontSize: 12.5 }}>Cần quyền catalog:manage mới sửa được ngưỡng tay.</span>}
          </Space>
        )}
      </Drawer>
    </main>
  );
}
