import { useEffect, useMemo, useState } from 'react';
import { Alert, AutoComplete, Button, DatePicker, Input, Modal, Select, Table, Tag, message } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useAuth } from '../auth/AuthContext';
import { roleLabel } from '../user-role/roleLabels';
import { fetchMaterials, fetchWarehouses, type MaterialApi } from '../material-catalog/catalogApi';
import { fetchStockReports } from '../stock-report/stockReportApi';
import { createStocktake, stocktakeErrorMessage, type StocktakeDoc } from './stocktakeApi';
import { formatViQty } from './format';
import { isDuplicateLine, lineKey, normalizeCode, validateCreateLines, type CreateLine } from './stocktakeCreate';

interface Props {
  open: boolean;
  onCancel: () => void;
  onCreated: (doc: StocktakeDoc) => void;
  connectionLost: boolean;
  connectionNotice: string | null;
}

interface WarehouseOpt {
  value: string;
  label: string;
}

/**
 * Form tạo đợt kiểm kê (R5): kho + ngày nghiệp vụ + người phụ trách chỉ đọc
 * là tài khoản đang đăng nhập; vật tư chọn bằng gợi ý, cho gõ tay mã,
 * hỗ trợ nhiều dòng, chặn trùng, báo ngay mã ngoài danh mục.
 */
export default function CreateStocktakeModal({ open, onCancel, onCreated, connectionLost, connectionNotice }: Props) {
  const { user } = useAuth();
  const [warehouse, setWarehouse] = useState('KCTY');
  const [warehouseOpts, setWarehouseOpts] = useState<WarehouseOpt[]>([
    { value: 'KCTY', label: 'KCTY — Kho công ty' },
    { value: 'KHOTP', label: 'KHOTP — Kho thành phẩm' },
    { value: 'THUHOI', label: 'THUHOI — Kho thu hồi' },
  ]);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [catalog, setCatalog] = useState<MaterialApi[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [refQty, setRefQty] = useState<Record<string, number>>({});
  const [materialInput, setMaterialInput] = useState('');
  const [batchInput, setBatchInput] = useState('');
  const [lines, setLines] = useState<CreateLine[]>([]);
  const [creating, setCreating] = useState(false);
  const [addingAll, setAddingAll] = useState(false);

  // Nạp kho và danh mục một lần khi mở form.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const whs = await fetchWarehouses();
        if (!cancelled && whs.length) {
          setWarehouseOpts(whs.map((w) => ({ value: w.warehouseCode, label: `${w.warehouseCode} — ${w.warehouseName}` })));
        }
      } catch {
        // Giữ danh sách kho mặc định, không chặn tạo đợt.
      }
      try {
        const mats = await fetchMaterials({ isActive: true });
        if (!cancelled) {
          setCatalog(mats.filter((m) => m.isActive !== false));
          setCatalogLoaded(true);
        }
      } catch {
        if (!cancelled) setCatalogLoaded(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open ]);

  // Tồn tham khảo trong kho đã chọn (nhãn rõ "tham khảo").
  useEffect(() => {
    if (!open || !warehouse) return;
    let cancelled = false;
    void (async () => {
      try {
        const rep = await fetchStockReports({ warehouseCode: warehouse });
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const r of rep.items) {
          const n = Number(r.closing);
          if (Number.isFinite(n)) map[normalizeCode(r.materialCode)] = n;
        }
        setRefQty(map);
      } catch {
        if (!cancelled) setRefQty({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, warehouse]);

  const catalogByCode = useMemo(() => {
    const map = new Map<string, MaterialApi>();
    for (const m of catalog) map.set(normalizeCode(m.code), m);
    return map;
  }, [catalog]);

  const suggestions = useMemo(() => {
    const q = materialInput.trim().toLowerCase();
    const pool = (q
      ? catalog.filter(
          (m) => m.code.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
        )
      : catalog
    ).slice(0, 20);
    return pool.map((m) => ({
      value: m.code,
      label: (
        <span>
          <strong>{m.code}</strong> · {m.name} · {m.unit}
          {refQty[normalizeCode(m.code)] !== undefined ? ` · tham khảo: ${formatViQty(refQty[normalizeCode(m.code)])}` : ''}
        </span>
      ),
    }));
  }, [catalog, materialInput, refQty]);

  const resetAll = () => {
    setMaterialInput('');
    setBatchInput('');
    setLines([]);
    setDate(dayjs());
  };

  const handleClose = () => {
    if (creating) return;
    onCancel();
  };

  const addLine = () => {
    const code = normalizeCode(materialInput);
    if (!code) {
      message.warning('Nhập mã vật tư trước khi thêm vào đợt.');
      return;
    }
    const known = catalogByCode.get(code);
    if (catalogLoaded && !known) {
      message.error(`Không tìm thấy vật tư ${code} trong danh mục.`);
      return;
    }
    const candidate = { materialCode: code, batchCode: normalizeCode(batchInput) || undefined };
    if (isDuplicateLine(lines, candidate)) {
      message.warning(`Vật tư ${code} đã có trong đợt, không thêm trùng.`);
      return;
    }
    const next: CreateLine = {
      materialCode: code,
      batchCode: candidate.batchCode,
      materialName: known?.name ?? null,
      unit: known?.unit ?? null,
      refQty: refQty[code] ?? null,
    };
    setLines((prev) => [...prev, next]);
    setMaterialInput('');
    setBatchInput('');
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => lineKey(l) !== key));
  };

  const addAllInStock = () => {
    const candidates = Object.entries(refQty)
      .filter(([, qty]) => qty > 0)
      .map(([code, qty]) => {
        const known = catalogByCode.get(code);
        return { materialCode: code, materialName: known?.name ?? null, unit: known?.unit ?? null, refQty: qty } as CreateLine;
      })
      .filter((c) => !isDuplicateLine(lines, c));
    if (candidates.length === 0) {
      message.info('Kho này không còn vật tư tồn tham khảo nào chưa thêm.');
      return;
    }
    const room = 500 - lines.length;
    if (room <= 0) {
      message.warning('Đợt đã đủ 500 dòng, không thêm được nữa.');
      return;
    }
    const picked = candidates.slice(0, room);
    Modal.confirm({
      title: `Thêm ${picked.length} vật tư tồn tham khảo vào đợt?`,
      content: 'Hệ thống chốt tồn chính thức lúc tạo đợt để đối chiếu với số thực kiểm.',
      okText: `Thêm ${picked.length} dòng`,
      cancelText: 'Để sau',
      onOk: () => {
        setAddingAll(true);
        try {
          setLines((prev) => [...prev, ...picked]);
          message.success(`Đã thêm ${picked.length} dòng vào đợt.`);
        } finally {
          setAddingAll(false);
        }
      },
    });
  };

  const submit = async () => {
    if (creating) return;
    if (connectionLost) {
      message.error(connectionNotice ?? 'Không tải được dữ liệu kiểm kê. Vui lòng thử lại.');
      return;
    }
    if (!warehouse) {
      message.warning('Chọn kho kiểm kê.');
      return;
    }
    if (!date || !date.isValid()) {
      message.warning('Chọn ngày kiểm kê hợp lệ.');
      return;
    }
    const err = validateCreateLines(lines);
    if (err) {
      message.warning(err);
      return;
    }
    setCreating(true);
    try {
      const d = date;
      const stockTakeNumber = `KK-${warehouse}-${d.format('YYYYMMDD')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const doc = await createStocktake({
        warehouseId: warehouse,
        stockTakeNumber,
        stockTakePeriod: d.format('YYYY-MM'),
        stockTakeDate: d.format('YYYY-MM-DD'),
        lines: lines.map((l) => ({ materialCode: l.materialCode, batchId: l.batchCode || undefined })),
      });
      message.success(`Đã tạo đợt ${doc.stockTakeNumber} với ${lines.length} dòng.`);
      resetAll();
      onCreated(doc);
    } catch (e) {
      const parsed = stocktakeErrorMessage(e);
      if (parsed.status === 403) message.error('Bạn không có quyền tạo đợt kiểm kê.');
      else if (parsed.code === 'INVALID_MATERIAL') message.error('Mã vật tư không có trong danh mục, kiểm tra lại từng dòng.');
      else if (parsed.code === 'INVALID_WAREHOUSE') message.error('Kho kiểm kê không hợp lệ, chọn lại kho.');
      else message.error(parsed.message);
    } finally {
      setCreating(false);
    }
  };

  const ownerName = user?.fullName || user?.username || '—';
  const ownerRole = user?.role ? roleLabel(user.role) : '';

  return (
    <Modal
      title="Tạo đợt kiểm kê"
      open={open}
      onCancel={handleClose}
      width={760}
      destroyOnClose
      maskClosable={!creating}
      footer={null}
    >
      <Alert
        type="info"
        showIcon
        message="Hệ thống chốt tồn lúc tạo đợt để đối chiếu"
        description="Hệ thống sẽ chụp lại tồn kho của các vật tư này tại thời điểm tạo đợt để đối chiếu với số thực kiểm. Tạo đợt không làm thay đổi tồn kho; khi duyệt chênh lệch, hệ thống mới ghi bút toán điều chỉnh để tồn hệ thống bằng số thực kiểm."
        style={{ marginBottom: 12 }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 4 }}>
        <div>
          <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Kho kiểm kê *</label>
          <Select
            value={warehouse}
            onChange={setWarehouse}
            options={warehouseOpts}
            style={{ width: '100%' }}
            showSearch
            optionFilterProp="label"
            disabled={creating}
          />
        </div>
        <div>
          <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Ngày kiểm kê *</label>
          <DatePicker value={date} onChange={(v) => v && setDate(v)} format="DD/MM/YYYY" style={{ width: '100%' }} disabled={creating} />
        </div>
      </div>

      <div style={{ margin: '10px 0 14px', padding: '10px 12px', border: '1px solid #e2ecf4', borderRadius: 8, background: '#f8fafc' }}>
        <Tag color="blue">Người phụ trách</Tag>
        <strong style={{ marginLeft: 8 }}>{ownerName}</strong>
        {ownerRole ? <span style={{ color: '#667889' }}> · {ownerRole}</span> : null}
        <div style={{ color: '#667889', fontSize: 12, marginTop: 4 }}>Bạn là người chịu trách nhiệm đợt kiểm kê này.</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 200px auto', gap: 8, alignItems: 'end' }}>
        <div>
          <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Vật tư kiểm kê</label>
          <AutoComplete
            value={materialInput}
            onChange={setMaterialInput}
            options={suggestions}
            onSelect={(v) => setMaterialInput(v)}
            style={{ width: '100%' }}
          >
            <Input
              placeholder="Gõ mã hoặc tên vật tư, ví dụ N_A35"
              maxLength={50}
              disabled={creating}
              onPressEnter={addLine}
            />
          </AutoComplete>
        </div>
        <div>
          <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Mã lô</label>
          <Input value={batchInput} onChange={(e) => setBatchInput(e.target.value)} placeholder="Để trống nếu gộp" maxLength={128} disabled={creating} onPressEnter={addLine} />
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={addLine} disabled={creating} style={{ minHeight: 32 }}>
          Thêm vào đợt
        </Button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 10px' }}>
        <strong style={{ fontSize: 15 }}>Danh sách vật tư ({lines.length} dòng)</strong>
        <Button onClick={addAllInStock} disabled={creating || addingAll || !warehouse}>
          Thêm tất cả vật tư có tồn trong kho
        </Button>
      </div>

      <Table
        className="st-create-table"
        size="middle"
        rowKey={(r: CreateLine) => lineKey(r)}
        dataSource={lines}
        pagination={false}
        scroll={{ y: 260 }}
        locale={{ emptyText: 'Chưa có dòng nào. Thêm ít nhất một vật tư.' }}
        columns={[
          { title: 'Mã vật tư', dataIndex: 'materialCode', width: 150 },
          { title: 'Tên vật tư', dataIndex: 'materialName', render: (v: string | null, r: CreateLine) => v ?? r.materialCode },
          { title: 'Lô', dataIndex: 'batchCode', width: 120, render: (v: string | undefined) => v || '—' },
          { title: 'Tồn tham khảo', dataIndex: 'refQty', width: 150, render: (v: number | null) => (v === null || v === undefined ? '—' : formatViQty(v)) },
          {
            title: '',
            width: 48,
            render: (_, r: CreateLine) => (
              <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeLine(lineKey(r))} disabled={creating} title="Xóa dòng này" />
            ),
          },
        ]}
      />

      <div className="st-modal-actions" style={{ marginTop: 14 }}>
        <Button onClick={handleClose} disabled={creating}>
          Hủy
        </Button>
        <Button type="primary" onClick={submit} loading={creating} disabled={creating || lines.length === 0}>
          Tạo đợt kiểm kê
        </Button>
      </div>
    </Modal>
  );
}
