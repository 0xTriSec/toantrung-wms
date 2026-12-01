import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import {
  fetchStockCard,
  fetchStockReports,
  type StockCardApiRow,
} from '../stock-report/stockReportApi';
import { Badge, DataTable, FilterSelect, PageHeader } from './components';

/**
 * Thẻ kho đọc số THẬT từ GET /stock-cards/:materialCode.
 *
 * Trước Giai đoạn 2: màn hình này đọc `inventoryData.ts` (dữ liệu mẫu tĩnh
 * trong code) — số hiển thị không phải tồn kho thật.
 */

interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  warehouse: string;
}

interface LedgerRow {
  movement: StockCardApiRow;
  balance: string | null;
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export default function StockCardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCode = searchParams.get('material');
  const [materialCode, setMaterialCode] = useState(requestedCode ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [voucher, setVoucher] = useState<StockCardApiRow | null>(null);
  const [options, setOptions] = useState<MaterialOption[]>([]);
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [summary, setSummary] = useState({
    opening: 0,
    inbound: 0,
    outbound: 0,
    closing: 0,
  });
  const [unit, setUnit] = useState('');
  const [asOf, setAsOf] = useState('');
  const [runningBalanceUnavailable, setRunningBalanceUnavailable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Danh sách mã vật tư có phát sinh — lấy từ báo cáo tồn thật.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const report = await fetchStockReports();
        if (cancelled) return;
        const seen = new Map<string, MaterialOption>();
        report.items.forEach((row) => {
          if (seen.has(row.materialCode)) return;
          seen.set(row.materialCode, {
            code: row.materialCode,
            name: row.materialName,
            unit: row.unit,
            warehouse: row.warehouseCode,
          });
        });
        const list = Array.from(seen.values()).sort((a, b) =>
          a.code.localeCompare(b.code),
        );
        setOptions(list);
        if (!materialCode && list.length) {
          setMaterialCode(list[0].code);
          setSearchParams({ material: list[0].code });
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh mục vật tư.');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // Thẻ kho của mã vật tư đang chọn.
  useEffect(() => {
    if (!materialCode) {
      setRows([]);
      setSummary({ opening: 0, inbound: 0, outbound: 0, closing: 0 });
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const card = await fetchStockCard(materialCode, {
          from: from || undefined,
          to: to || undefined,
        });
        if (cancelled) return;
        const unavailable = card.runningBalanceStatus !== 'VERIFIED' || card.orderStatus === 'DISPLAY_ONLY';
        setRunningBalanceUnavailable(unavailable);
        setRows(
          card.items.map((movement) => ({
            movement,
            balance: unavailable || typeof movement.balance !== 'string' ? null : movement.balance,
          })),
        );
        setSummary({
          opening: Number(card.opening ?? 0),
          inbound: Number(card.inbound ?? 0),
          outbound: Number(card.outbound ?? 0),
          closing: Number(card.closing ?? 0),
        });
        setUnit(card.items[0]?.unit ?? '');
        setAsOf(card.asOf ? card.asOf.slice(0, 10) : '');
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setRows([]);
        setSummary({ opening: 0, inbound: 0, outbound: 0, closing: 0 });
        setError(err instanceof Error ? err.message : 'Không thể tải thẻ kho.');
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [materialCode, from, to, reloadKey]);

  const handleMaterialChange = (code: string) => {
    setMaterialCode(code);
    setSearchParams({ material: code });
  };

  const clearPeriod = () => {
    setFrom('');
    setTo('');
  };

  const onRetry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const invalidPeriod = Boolean(from && to && from > to);

  const transactionRows = useMemo(
    () =>
      rows.map(({ movement, balance }) => [
        formatDate(movement.documentDate),
        <button
          className="table-link"
          type="button"
          onClick={() => setVoucher(movement)}
        >
          {movement.documentNumber}
        </button>,
        <span className={`type ${movement.direction === 'IN' ? 'in' : 'out'}`}>
          {movement.direction === 'IN' ? 'Nhập kho' : 'Xuất kho'}
        </span>,
        movement.warehouseCode,
        movement.projectCode || '—',
        movement.direction === 'IN' ? (
          <b className="positive">+{movement.quantity}</b>
        ) : (
          '—'
        ),
        movement.direction === 'OUT' ? (
          <b className="negative">−{movement.quantity}</b>
        ) : (
          '—'
        ),
        balance ?? '—',
        movement.description || '—',
      ]),
    [rows],
  );

  const materialOptions = options.map((item) => ({
    value: item.code,
    label: `${item.code} — ${item.name}`,
  }));

  const selected = options.find((item) => item.code === materialCode);
  const warehouseLabel = selected?.warehouse ?? '—';

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb="Tồn kho / Thẻ kho"
        title="Thẻ kho"
        description={
          asOf
            ? `Biến động nhập – xuất của từng mã vật tư đến ngày ${formatDate(asOf)}`
            : 'Biến động nhập – xuất của từng mã vật tư'
        }
        action={<span className="journal-mode">Dữ liệu trực tiếp</span>}
      />
      <section className="card ledger">
        <div className="ledger-filters">
          <div className="filter-field filter-field-wide">
            <span>Mã vật tư</span>
            <FilterSelect
              label="Mã vật tư"
              value={materialCode}
              onChange={handleMaterialChange}
              options={materialOptions}
            />
          </div>
          <div className="filter-field">
            <span>Mã lô</span>
            <div className="readonly-field">Chưa quản lý lô</div>
          </div>
          <div className="filter-field">
            <span>Kho</span>
            <div className="readonly-field">{warehouseLabel}</div>
          </div>
          <div className="filter-field">
            <span>Từ ngày</span>
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              aria-label="Từ ngày thẻ kho"
            />
          </div>
          <div className="filter-field">
            <span>Đến ngày</span>
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              aria-label="Đến ngày thẻ kho"
            />
          </div>
          <div className="filter-field">
            <span>Đơn vị tính</span>
            <div className="readonly-field">{unit || '—'}</div>
          </div>
          <div className="ledger-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={clearPeriod}
              disabled={!from && !to}
            >
              Xóa khoảng ngày
            </button>
          </div>
        </div>
        {invalidPeriod && (
          <div className="journal-validation" role="alert">
            Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.
          </div>
        )}
        {error && (
          <div className="journal-validation" role="alert">
            {error}{' '}
            <button type="button" className="btn btn-secondary" onClick={onRetry}>
              Thử lại
            </button>
          </div>
        )}
        <div className="balance-row">
          <div>
            <span>Tồn đầu kỳ</span>
            <b>
              {summary.opening} {unit}
            </b>
          </div>
          <div>
            <span>Tổng nhập</span>
            <b className="positive">
              +{summary.inbound} {unit}
            </b>
          </div>
          <div>
            <span>Tổng xuất</span>
            <b className="negative">
              −{summary.outbound} {unit}
            </b>
          </div>
          <div>
            <span>Tồn cuối kỳ</span>
            <b>
              {summary.closing} {unit}
            </b>
          </div>
        </div>
        {!loading && !error && rows.length > 0 && runningBalanceUnavailable && (
          <div className="journal-validation" role="status">
            Chưa có thứ tự ghi sổ đã xác minh. Tồn sau từng giao dịch chưa được hiển thị;
            tổng đầu kỳ, nhập, xuất và cuối kỳ vẫn theo sổ cái.
          </div>
        )}
        <DataTable
          headers={[
            'Ngày',
            'Số CT',
            'Loại',
            'Kho',
            'Mã công trình',
            'SL nhập',
            'SL xuất',
            'Tồn sau giao dịch',
            'Diễn giải',
          ]}
          rows={loading ? [] : transactionRows}
          emptyMessage={
            loading
              ? 'Đang tải thẻ kho...'
              : invalidPeriod
                ? 'Khoảng ngày không hợp lệ.'
                : 'Chưa có giao dịch của vật tư này trong khoảng thời gian đã chọn.'
          }
        />
      </section>

      {voucher && (
        <div className="modal-backdrop" onMouseDown={() => setVoucher(null)}>
          <div
            className="modal voucher-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết chứng từ ${voucher.documentNumber}`}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setVoucher(null)}
              aria-label="Đóng"
            >
              <AppIcon name="close" />
            </button>
            <div className="detail-head">
              <div>
                <span>Chi tiết chứng từ · đã ghi sổ</span>
                <b>{voucher.documentNumber}</b>
              </div>
              <Badge tone="green">Đã ghi sổ</Badge>
            </div>
            <div className="info-grid">
              <div>
                <span>Loại phiếu</span>
                <b>{voucher.direction === 'OUT' ? 'Xuất kho' : 'Nhập kho'}</b>
              </div>
              <div>
                <span>Ngày chứng từ</span>
                <b>{formatDate(voucher.documentDate)}</b>
              </div>
              <div>
                <span>Mã công trình</span>
                <b>{voucher.projectCode || '—'}</b>
              </div>
              <div>
                <span>Đối tượng</span>
                <b>{voucher.partnerCode || '—'}</b>
              </div>
              <div>
                <span>Kho</span>
                <b>{voucher.warehouseCode}</b>
              </div>
              <div>
                <span>Diễn giải</span>
                <b>{voucher.description || '—'}</b>
              </div>
            </div>
            <DataTable
              headers={['Mã VT', 'Tên vật tư', 'Mã lô', 'ĐVT', 'Số lượng']}
              rows={[
                [
                  voucher.materialCode,
                  voucher.materialName,
                  voucher.lotCode || 'Chưa quản lý lô',
                  voucher.unit,
                  voucher.quantity,
                ],
              ]}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setVoucher(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
