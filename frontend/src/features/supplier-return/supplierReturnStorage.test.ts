import { beforeEach, describe, expect, it } from 'vitest';
import { acceptCompletedRedelivery, createSupplierReturn, addSupplierRedelivery, getAcceptedRedeliveryQuantity } from './supplierReturnStorage';
const input = { receiptId: 'r1', documentNumber: 'PN1', supplierName: 'NCC', material: {
 materialCode: 'VT1', materialName: 'Vật tư', unit: 'Cái', expectedQuantity: 10, countedQuantity: 6, returnQuantity: 4
}, reason: 'quantity_shortage' as const, reasonNote: '' };
beforeEach(() => {
 localStorage.clear();
 localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([{id:'r1', documentNumber:'PN1', inboundParty:'NCC',status:'draft',materials:[{materialCode:'VT1',quantity:10,countedQuantity:6,qualityResult:'passed'}]}]));
});
describe('Trả NCC và giao bù', () => {
 it('chặn giao bù sai chênh lệch và yêu cầu trùng', () => {
  expect(() => createSupplierReturn({...input,material:{...input.material,returnQuantity:5}})).toThrow();
  createSupplierReturn(input);
  expect(() => createSupplierReturn(input)).toThrow();
 });
 it('không cộng hàng lỗi; giao đạt một phần rồi đủ và chặn vượt', () => {
  const request=createSupplierReturn(input);
  const failed=addSupplierRedelivery(request.id,{quantity:2,qualityResult:'failed',note:''});
  expect(getAcceptedRedeliveryQuantity(failed)).toBe(0);
  expect(addSupplierRedelivery(request.id,{quantity:2,qualityResult:'passed',note:''}).status).toBe('partially_redelivered');
  expect(() => addSupplierRedelivery(request.id,{quantity:3,qualityResult:'passed',note:''})).toThrow();
  expect(addSupplierRedelivery(request.id,{quantity:2,qualityResult:'passed',note:''}).status).toBe('completed');
 });
 it('chặn phiếu nguồn bị thay đổi', () => {
  const request=createSupplierReturn(input);
  localStorage.setItem('wms_mock_goods_receipts','[]');
  expect(() => addSupplierRedelivery(request.id,{quantity:1,qualityResult:'passed',note:''})).toThrow();
 });
 it('cho trả hàng không đạt trước kiểm đếm, rồi đưa dòng về chờ kiểm định lại', () => {
  localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([{
   id: 'r1', documentNumber: 'PN1', inboundParty: 'NCC', status: 'draft',
   materials: [{ materialCode: 'VT1', quantity: 10, qualityResult: 'failed' }],
  }]));
  const request = createSupplierReturn({ ...input, reason: 'quality_failed' });
  addSupplierRedelivery(request.id, { quantity: 4, qualityResult: 'passed', note: '' });
  acceptCompletedRedelivery(request.id);
  const receipt = JSON.parse(localStorage.getItem('wms_mock_goods_receipts')!)[0];
  expect(receipt.materials[0].qualityResult).toBe('pending');
  expect(receipt.materials[0].countedQuantity).toBeUndefined();
 });
});

it('xác nhận tiếp nhận giao bù chỉ cộng một lần, giữ dữ liệu sau đọc lại', () => {
 const request=createSupplierReturn(input);
 addSupplierRedelivery(request.id,{quantity:4,qualityResult:'passed',note:''});
 expect(() => createSupplierReturn(input)).toThrow('đang xử lý');
 acceptCompletedRedelivery(request.id);
 acceptCompletedRedelivery(request.id);
 const receipt=JSON.parse(localStorage.getItem('wms_mock_goods_receipts')!)[0];
 expect(receipt.materials[0].countedQuantity).toBe(10);
 expect(receipt.appliedReturnIds).toEqual([request.id]);
});
