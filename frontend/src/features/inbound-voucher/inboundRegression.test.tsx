import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getReceiptDocuments, getReceiptById, getSavedReceipts, updateReceipt, cancelReceipt } from './receiptStorage';
import { mapSavedReceiptsToRows } from './receiptMapper';
import { getReceiptPermissions } from './receiptPermissions';
import InboundVoucherFormPage from './InboundVoucherFormPage';
import InboundVoucherDetailPage from './InboundVoucherDetailPage';
import MainLayout from '../../layouts/MainLayout';
import InboundLayout from './InboundLayout';
vi.mock('./ReceiptExcelImportModal',()=>({default:()=>null}));
const WAREHOUSE_PERMS = ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'];
const GENERAL_PERMS = ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','journal:update','journal:cancel','history:view','stock:view','stocktake:manage','stocktake:approve','recovery:manage','ccdc:manage','costing:adjust','report:export','user:manage','ai:use'];
const auth = vi.hoisted(() => ({ role: 'WAREHOUSE_ACCOUNTANT', permissions: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'] }));
vi.mock('../auth/AuthContext',()=>({useAuth:()=>({user:auth})}));
beforeEach(()=>{localStorage.clear(); auth.role = 'WAREHOUSE_ACCOUNTANT'; auth.permissions = [...WAREHOUSE_PERMS];});
afterEach(()=>cleanup());
describe('Inbound voucher độc lập',()=>{
 it('mẫu xem được, cập nhật không nhân đôi và đọc lại giữ thay đổi',()=>{
  expect(getReceiptDocuments()).toHaveLength(4);
  expect(getSavedReceipts()).toHaveLength(0);
  const receipt=getReceiptById('3')!;
  expect(updateReceipt({...receipt,documentNumber:'UPDATED'})).toBe(true);
  expect(getReceiptDocuments()).toHaveLength(4);
  expect(getReceiptById('3')?.documentNumber).toBe('UPDATED');
 });
 it('hủy mẫu phải có lý do và không hủy lại',()=>{
  expect(cancelReceipt('1',' ')).toBe(false);
  expect(cancelReceipt('1','Nhập sai chứng từ')).toBe(true);
  expect(getReceiptById('1')?.status).toBe('cancelled');
  expect(cancelReceipt('1','Lần hai')).toBe(false);
  expect(getReceiptDocuments()).toHaveLength(4);
 });
 it('mapper giữ nhóm và người xác nhận',()=>{
  const rows=mapSavedReceiptsToRows([getReceiptById('1')!]);
  expect(rows[0].materialGroup).toBe('network');
  expect(rows[0].confirmedBy).toBe('Kế toán kho');
 });
 it('ánh xạ quyền Authentication sang đúng thao tác nhập kho',()=>{
  // Tương thích ngược theo tên vai trò cũ.
  expect(getReceiptPermissions('warehouse_accountant')).toMatchObject({canCreate:true,canConfirm:true,canCancel:true,canEdit:false});
  // Theo bảng chuẩn (authorization-matrix.md + seed MATRIX): GENERAL_ACCOUNTANT có
  // inbound:manage + journal:update + journal:cancel nên toàn quyền phiếu nhập.
  expect(getReceiptPermissions('general_accountant')).toMatchObject({canCreate:true,canConfirm:true,canCancel:true,canEdit:true});
  // Ánh xạ theo mã quyền mới: KHO (inbound:manage) tự hủy DRAFT của mình — Phase 2.
  expect(getReceiptPermissions(['inbound:manage','journal:view'])).toMatchObject({canCreate:true,canConfirm:true,canCancel:true,canEdit:false});
  expect(getReceiptPermissions(['inbound:manage','journal:view','journal:update','journal:cancel'])).toMatchObject({canCreate:true,canConfirm:true,canCancel:true,canEdit:true});
 });
 it('trang chi tiết phiếu hủy hiện đúng nhãn',()=>{
  render(<MemoryRouter initialEntries={['/4']}><Routes><Route path="/:id" element={<InboundVoucherDetailPage/>}/></Routes></MemoryRouter>);
  expect(screen.getByText(/Đã hủy/)).toBeInTheDocument();
  expect(screen.queryByText('Nháp')).not.toBeInTheDocument();
 });
 it('route chính thức tái sử dụng Header và Sidebar điều hướng Nhập kho',()=>{
  render(<MemoryRouter initialEntries={['/inbound-voucher']}><Routes><Route element={<MainLayout/>}><Route path="/inbound-voucher" element={<InboundLayout/>}><Route index element={<div>VOUCHER</div>}/></Route></Route></Routes></MemoryRouter>);
  expect(screen.getByRole('banner')).toBeInTheDocument();
  expect(screen.getByRole('complementary',{name:'Nhóm chức năng'})).toBeInTheDocument();
  expect(screen.getByText('Danh sách phiếu nhập')).toBeInTheDocument();
  expect(screen.getByText('Tạo phiếu nhập')).toBeInTheDocument();
  expect(screen.queryByText('Tiếp nhận và kiểm đếm')).not.toBeInTheDocument();
  expect(screen.queryByText('Yêu cầu giao hàng')).not.toBeInTheDocument();
  expect(screen.queryByText('Kiểm tra chất lượng')).not.toBeInTheDocument();
  expect(screen.queryByText('Trả NCC và giao bù')).not.toBeInTheDocument();
  expect(screen.getByText('VOUCHER')).toBeInTheDocument();
 });
 it('GA có đầy đủ quyền nhập kho nên tiếp tục và lưu phiếu nháp mẫu',async()=>{
  auth.role = 'GENERAL_ACCOUNTANT';
  auth.permissions = [...GENERAL_PERMS];
  render(<MemoryRouter initialEntries={['/3/edit']}><Routes><Route path="/:id/edit" element={<InboundVoucherFormPage/>}/><Route path="/inbound-voucher" element={<div>DONE</div>}/></Routes></MemoryRouter>);
  // Theo bảng chuẩn GENERAL có inbound:manage nên phiếu nháp đi luồng tiếp nhận
  // (Lưu nháp / Xác nhận), không còn đi luồng sửa (Lưu thay đổi) như bản cũ.
  expect(screen.getByRole('button',{name:'Lưu nháp'})).toBeInTheDocument();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Lưu nháp'}));});
  await waitFor(()=>expect(getSavedReceipts()).toHaveLength(1));
  expect(getReceiptById('3')?.status).toBe('draft');
 }, 90000);
 it('kế toán kho xác nhận nháp trên cùng ID và giữ mã lô đã nhập',async()=>{
  const draft=getReceiptById('3')!;
  updateReceipt({...draft,materials:draft.materials.map(line=>({...line,countedQuantity:line.quantity,qualityResult:'passed'}))});
  render(<MemoryRouter initialEntries={['/3/edit']}><Routes><Route path="/:id/edit" element={<InboundVoucherFormPage/>}/><Route path="/inbound-voucher" element={<div>DONE</div>}/></Routes></MemoryRouter>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập kho'}));});
  await waitFor(()=>expect(getReceiptById('3')?.status).toBe('recorded'));
  expect(getSavedReceipts()).toHaveLength(1);
  expect(getReceiptById('3')?.lotCode).toBe('LO-KCTY-261012');
  expect(getReceiptById('3')?.materials[0].lotCode).toBe(getReceiptById('3')?.lotCode);
  expect(getReceiptById('3')?.confirmedBy).toBe('Kế toán kho');
 }, 90000);
 it('ghi nhận phiếu mới từ kết quả nhập tại form mà chưa lưu nháp', async () => {
  const draft = getReceiptById('3')!;
  const importedReceipt = {
   ...draft,
   documentNumber: 'MH999901',
   materials: draft.materials.map(line => ({ ...line, unitPrice: 0 })),
  };
  render(
   <MemoryRouter initialEntries={[{ pathname: '/create', state: { importedReceipt } }]}>
    <Routes>
     <Route path="/create" element={<InboundVoucherFormPage />} />
     <Route path="/inbound-voucher" element={<div>DONE</div>} />
    </Routes>
   </MemoryRouter>,
  );
  fireEvent.change(screen.getByPlaceholderText('Kế toán kho nhập (trống = lô mới)'), { target: { value: 'LO-NHAP-TAY' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Số lượng thực nhận dòng 1' }), {
   target: { value: String(draft.materials[0].quantity) },
  });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Chất lượng dòng 1' }));
  fireEvent.click(await screen.findByText('Đạt', { exact: true }));
  expect(getSavedReceipts()).toHaveLength(0);

  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Xác nhận nhập kho' })); });

  await waitFor(() => expect(getSavedReceipts()).toHaveLength(1), { timeout: 15000 });
  expect(getSavedReceipts()[0]).toMatchObject({
   documentNumber: 'MH999901',
   status: 'recorded',
   materials: [{ lotCode: 'LO-NHAP-TAY', qualityResult: 'passed' }],
  });
 }, 90000);
 it('chặn xác nhận khi có yêu cầu giao bù đang mở',async()=>{
  const draft=getReceiptById('3')!;
  updateReceipt({...draft,materials:draft.materials.map(line=>({...line,countedQuantity:line.quantity,qualityResult:'passed'}))});
  localStorage.setItem('wms_supplier_returns',JSON.stringify([{id:'RET',receiptId:'3',status:'waiting_redelivery'}]));
  render(<MemoryRouter initialEntries={['/3/edit']}><Routes><Route path="/:id/edit" element={<InboundVoucherFormPage/>}/></Routes></MemoryRouter>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Xác nhận nhập kho'}));});
  await screen.findByText('Hãy hoàn tất giao bù và xác nhận tiếp nhận trước khi ghi nhận phiếu.', {}, { timeout: 15000 });
  expect(getReceiptById('3')?.status).toBe('draft');
  expect(getReceiptById('3')?.lotCode).toBe('LO-KCTY-261012');
 }, 90000);
});
