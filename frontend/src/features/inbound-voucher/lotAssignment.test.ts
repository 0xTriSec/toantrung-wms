import { describe, expect, it } from 'vitest';
import { assignConfirmedLot } from './lotAssignment';
describe('Sinh lô khi xác nhận',()=>{
 it('gắn lô mới vào từng dòng, giữ mã nguồn và không sửa dữ liệu nháp',()=>{
 const lines=[{materialCode:'A',lotCode:'NCC-01'},{materialCode:'B'}];
 const result=assignConfirmedLot(lines,new Date(2026,10,5));
 expect(result.lotCode).toMatch(/^LOT-20261105-/);
 expect(result.materials[0].lotCode).toBe(result.lotCode);
 expect(new Set(result.materials.map(line => line.lotCode)).size).toBe(2);
 expect(result.materials[0].supplierLotCode).toBe('NCC-01');
 expect(lines[0].lotCode).toBe('NCC-01');
 expect(lines[1].lotCode).toBeUndefined();
 });
 it('hai lần tạo sinh hai mã khác nhau',()=>{
 expect(assignConfirmedLot([]).lotCode).not.toBe(assignConfirmedLot([]).lotCode);
 });
});
