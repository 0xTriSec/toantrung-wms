import { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Input, Select, Space, Table, Tag, message } from 'antd';
import type { RangePickerProps } from 'antd/es/date-picker';
import dayjs, { type Dayjs } from 'dayjs';
import { api } from '../../services/api';
import { toApiError, authErrorMessage } from '../auth/authErrors';

export interface LoginHistoryItem {
  id: string;
  username: string | null;
  fullName: string | null;
  createdAt: string;
  ip: string | null;
  ipKind: 'UNKNOWN' | 'LOOPBACK' | 'DOCKER_GATEWAY' | 'PRIVATE_LAN' | 'PUBLIC' | null;
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  status: 'SUCCESS' | 'FAILED';
  failReason: string | null;
}

const FAIL_REASON_VI: Record<string, string> = {
  INVALID_CREDENTIALS: 'Sai tên đăng nhập hoặc mật khẩu',
  ACCOUNT_LOCKED: 'Tài khoản bị khóa',
  ACCOUNT_DISABLED: 'Tài khoản ngừng sử dụng',
  PASSWORD_EXPIRED: 'Mật khẩu tạm hết hạn',
};

function errMsg(e: unknown, fallback: string) {
  const { status, code, message: msg } = toApiError(e);
  const mapped = authErrorMessage(status, code, msg ?? fallback);
  return msg && mapped !== msg ? `${mapped} (${msg})` : mapped;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  return `${date} · ${time}`;
}

export default function LoginHistoryPage() {
  const [data, setData] = useState<LoginHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page: nextPage, pageSize };
      if (q.trim()) params.q = q.trim();
      if (status) params.status = status;
      if (range?.[0]) params.from = range[0].startOf('day').toISOString();
      if (range?.[1]) params.to = range[1].endOf('day').toISOString();
      const res = await api.get('/users/login-history', { params });
      setData(res.data.items ?? []);
      setTotal(res.data.total ?? 0);
      setPage(res.data.page ?? nextPage);
    } catch (e: unknown) {
      message.error(errMsg(e, 'Tải lịch sử đăng nhập thất bại'));
    } finally {
      setLoading(false);
    }
  }, [q, status, range]);

  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSearch = () => {
    setPage(1);
    void load(1);
  };

  const onReset = () => {
    setQ('');
    setStatus(undefined);
    setRange(null);
    setPage(1);
    // Gọi trực tiếp để tránh state async chưa kịp cập nhật
    void (async () => {
      setLoading(true);
      try {
        const res = await api.get('/users/login-history', { params: { page: 1, pageSize } });
        setData(res.data.items ?? []);
        setTotal(res.data.total ?? 0);
        setPage(1);
      } catch (e: unknown) {
        message.error(errMsg(e, 'Tải lịch sử đăng nhập thất bại'));
      } finally {
        setLoading(false);
      }
    })();
  };

  const onRangeChange: RangePickerProps['onChange'] = (values) => {
    if (!values) {
      setRange(null);
      return;
    }
    setRange([values[0] ?? null, values[1] ?? null]);
  };

  return (
    <div className="al-user-page" style={{ padding: 16 }}>
      <Space style={{ marginBottom: 12 }} wrap size={8}>
        <Input
          placeholder="Tìm tài khoản / họ tên"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onPressEnter={onSearch}
          size="middle"
          style={{ width: 260, height: 38, fontSize: 13.5 }}
        />
        <Select
          placeholder="Trạng thái"
          allowClear
          size="middle"
          style={{ width: 190, height: 38, fontSize: 13.5 }}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'SUCCESS', label: 'Thành công' },
            { value: 'FAILED', label: 'Thất bại' },
          ]}
        />
        <DatePicker.RangePicker
          format="DD/MM/YYYY"
          value={range as [Dayjs | null, Dayjs | null] | undefined}
          onChange={onRangeChange}
          style={{ height: 38 }}
          placeholder={['Từ ngày', 'Đến ngày']}
        />
        <Button size="middle" style={{ height: 38, fontSize: 13.5, fontWeight: 600 }} onClick={onSearch}>
          Tìm
        </Button>
        <Button size="middle" style={{ height: 38, fontSize: 13.5 }} onClick={onReset}>
          Xóa lọc
        </Button>
      </Space>
      <Table
        className="al-table al-user-table"
        rowKey="id"
        loading={loading}
        dataSource={data}
        size="middle"
        scroll={{ x: 1180 }}
        pagination={{
          current: page,
          total,
          pageSize,
          showTotal: (t) => `Tổng ${t}`,
          onChange: (p) => {
            setPage(p);
            void load(p);
          },
        }}
        columns={[
          { title: 'Tài khoản', dataIndex: 'username', width: 170, ellipsis: true, render: (v: string | null) => v ?? 'Không xác định' },
          { title: 'Họ tên', dataIndex: 'fullName', width: 190, ellipsis: true, render: (v: string | null) => v ?? 'Không xác định' },
          {
            title: 'Thời điểm đăng nhập',
            dataIndex: 'createdAt',
            width: 190,
            render: (v: string) => formatTime(v),
          },
          {
            title: 'Địa chỉ IP',
            dataIndex: 'ip',
            width: 200,
            ellipsis: true,
            render: (v: string | null, r: LoginHistoryItem) => {
              if (!v) return 'Không xác định';
              if (r.ipKind === 'DOCKER_GATEWAY')
                return (
                  <span>
                    <div>{v}</div>
                    <div style={{ fontSize: 12, color: '#8a94a0' }}>Gateway Docker (IP thật bị NAT che)</div>
                  </span>
                );
              if (r.ipKind === 'LOOPBACK')
                return (
                  <span>
                    <div>{v}</div>
                    <div style={{ fontSize: 12, color: '#8a94a0' }}>Máy chủ (truy cập trực tiếp)</div>
                  </span>
                );
              if (r.ipKind === 'PRIVATE_LAN')
                return (
                  <span>
                    <div>{v}</div>
                    <div style={{ fontSize: 12, color: '#8a94a0' }}>Mạng nội bộ</div>
                  </span>
                );
              return v;
            },
          },
          {
            title: 'Trình duyệt',
            width: 170,
            ellipsis: true,
            render: (_: unknown, r: LoginHistoryItem) =>
              r.browser ? `${r.browser}${r.browserVersion ? ` ${r.browserVersion}` : ''}` : 'Không xác định',
          },
          { title: 'Hệ điều hành', dataIndex: 'os', width: 170, ellipsis: true, render: (v: string | null) => v ?? 'Không xác định' },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            width: 170,
            render: (s: string, r: LoginHistoryItem) => (
              <span>
                <Tag color={s === 'SUCCESS' ? 'green' : 'red'}>
                  {s === 'SUCCESS' ? 'Thành công' : 'Thất bại'}
                </Tag>
                {s === 'FAILED' && (
                  <div style={{ fontSize: 12, color: '#8a94a0', marginTop: 4 }}>
                    {r.failReason ? (FAIL_REASON_VI[r.failReason] ?? r.failReason) : 'Không xác định'}
                  </div>
                )}
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}
