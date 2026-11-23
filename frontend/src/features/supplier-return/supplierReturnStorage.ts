import {
  getSavedReceipts,
  updateReceipt,
} from './supplierReturnReceiptAdapter';
import { newLocalId } from '../../utils/newLocalId';
import type {
  CreateRedeliveryInput,
  CreateSupplierReturnInput,
  SupplierReturn,
  SupplierReturnStatus,
} from './supplierReturn.types';

const STORAGE_KEY = 'wms_supplier_returns';

// ==========================================
// 1. ĐỌC DANH SÁCH TRẢ HÀNG
// ==========================================

export function getSupplierReturns(): SupplierReturn[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some(item =>
    !item?.material || !Array.isArray(item.redeliveries)
  )) {
    throw new Error('Dữ liệu trả hàng đã lưu không hợp lệ.');
  }
  return parsed as SupplierReturn[];
}

// ==========================================
// 2. LƯU DANH SÁCH
// ==========================================

function saveSupplierReturns(
  returns: SupplierReturn[],
): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(returns),
  );
}

// ==========================================
// 3. LẤY YÊU CẦU TRẢ HÀNG THEO ID
// ==========================================

export function getSupplierReturnById(
  id: string,
): SupplierReturn | null {
  return (
    getSupplierReturns().find(
      (item) => item.id === id,
    ) ?? null
  );
}

// ==========================================
// 4. LẤY TRẢ HÀNG THEO PHIẾU NHẬP
// ==========================================

export function getSupplierReturnsByReceipt(
  receiptId: string,
): SupplierReturn[] {
  return getSupplierReturns().filter(
    (item) => item.receiptId === receiptId,
  );
}

export function needsRedeliveryAcceptance(
  item: SupplierReturn,
  appliedIds: readonly string[] = [],
): boolean {
  return item.status === 'completed' && item.reason !== 'other' &&
    !appliedIds.includes(item.id);
}

// ==========================================
// 5. TÍNH SỐ LƯỢNG ĐÃ GIAO ĐẠT
// ==========================================

export function getAcceptedRedeliveryQuantity(
  item: SupplierReturn,
): number {
  return item.redeliveries
    .filter(
      (delivery) =>
        delivery.qualityResult === 'passed',
    )
    .reduce(
      (total, delivery) =>
        total + delivery.quantity,
      0,
    );
}

// ==========================================
// 6. TÍNH SỐ LƯỢNG CÒN THIẾU
// ==========================================

export function getRemainingRedeliveryQuantity(
  item: SupplierReturn,
): number {
  return Math.max(
    0,
    item.material.returnQuantity -
      getAcceptedRedeliveryQuantity(item),
  );
}

// ==========================================
// 7. XÁC ĐỊNH TRẠNG THÁI
// ==========================================

export function calculateSupplierReturnStatus(
  item: SupplierReturn,
): SupplierReturnStatus {
  const acceptedQuantity =
    getAcceptedRedeliveryQuantity(item);

  if (
    acceptedQuantity >=
    item.material.returnQuantity
  ) {
    return 'completed';
  }

  if (acceptedQuantity > 0) {
    return 'partially_redelivered';
  }

  return 'waiting_redelivery';
}

// ==========================================
// 8. TẠO MÃ TRẢ HÀNG
// ==========================================

function generateReturnCode(): string {
  const date = new Date();

  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('');

  const randomPart = Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase();

  return `TH-${datePart}-${randomPart}`;
}

// ==========================================
// 9. TẠO YÊU CẦU TRẢ HÀNG
// ==========================================

export function createSupplierReturn(
  input: CreateSupplierReturnInput,
): SupplierReturn {
  const currentReturns = getSupplierReturns();
  const source = getSavedReceipts().find(item => item.id === input.receiptId);
  const matches = source?.materials.filter(item => item.materialCode === input.material.materialCode) ?? [];
  if (!source || source.status !== 'draft' || matches.length !== 1) {
    throw new Error('Chỉ xử lý phiếu nháp có một dòng vật tư khớp. Dòng trùng mã cần được phân biệt trước khi trả hàng.');
  }
  const line = matches[0];
  const expected = line.quantity;
  const counted = line.countedQuantity;
  if (expected === undefined || !Number.isFinite(expected) || expected <= 0 ||
      (counted !== undefined && (!Number.isFinite(counted) || counted < 0))) {
    throw new Error('Số lượng trên phiếu nguồn không hợp lệ.');
  }
  if (input.reason === 'quantity_shortage' &&
      (line.qualityResult !== 'passed' || counted === undefined || expected <= counted ||
        input.material.returnQuantity !== expected - counted)) {
    throw new Error('Chỉ yêu cầu giao bù thiếu cho hàng đã đạt kiểm định và theo đúng số lượng thiếu.');
  }
  if (input.reason === 'quality_failed' &&
      (line.qualityResult !== 'failed' || input.material.returnQuantity > (counted ?? expected))) {
    throw new Error('Số lượng trả hàng không đạt không được vượt số đã đếm hoặc số chứng từ khi chưa đếm.');
  }
  if (input.reason === 'other' && !input.reasonNote.trim()) {
    throw new Error('Vui lòng ghi rõ lý do xử lý.');
  }
  input = { ...input, documentNumber: source.documentNumber, supplierName: source.inboundParty,
    material: { ...input.material, expectedQuantity: expected, countedQuantity: counted,
      materialName: line.materialName ?? '', unit: line.unit ?? '' } };


  if (
    !input.receiptId ||
    !input.material.materialCode ||
    !Number.isInteger(
      input.material.returnQuantity,
    ) ||
    input.material.returnQuantity <= 0
  ) {
    throw new Error(
      'Thông tin yêu cầu trả hàng không hợp lệ',
    );
  }

  // Một vật tư không được có hai yêu cầu
  // giao bù đang mở trên cùng phiếu.
  const duplicatedActiveReturn =
    currentReturns.some(
      (item) =>
        item.receiptId === input.receiptId &&
        item.material.materialCode ===
          input.material.materialCode &&
        (item.status !== 'completed' ||
          needsRedeliveryAcceptance(item, source.appliedReturnIds)),
    );

  if (duplicatedActiveReturn) {
    throw new Error(
      'Vật tư này đã có yêu cầu trả hàng đang xử lý',
    );
  }

  const now = new Date().toISOString();

  const newReturn: SupplierReturn = {
    id: newLocalId(),
    returnCode: generateReturnCode(),

    receiptId: input.receiptId,
    documentNumber: input.documentNumber,
    supplierName: input.supplierName,

    material: { ...input.material },

    reason: input.reason,
    reasonNote: input.reasonNote.trim(),

    status: 'waiting_redelivery',
    redeliveries: [],

    createdAt: now,
    updatedAt: now,
  };

  saveSupplierReturns([
    newReturn,
    ...currentReturns,
  ]);

  return newReturn;
}

// ==========================================
// 10. GHI NHẬN NCC GIAO LẠI
// ==========================================

export function addSupplierRedelivery(
  returnId: string,
  input: CreateRedeliveryInput,
): SupplierReturn {
  const currentReturns = getSupplierReturns();

  const target = currentReturns.find(
    (item) => item.id === returnId,
  );

  if (!target) {
    throw new Error(
      'Không tìm thấy yêu cầu trả hàng',
    );
  }

  if (target.status === 'completed') {
    throw new Error(
      'Yêu cầu này đã giao đủ hàng',
    );
  }


  const source = getSavedReceipts().find(item => item.id === target.receiptId);
  const matches = source?.materials.filter(item => item.materialCode === target.material.materialCode) ?? [];
  const line = matches.length === 1 ? matches[0] : undefined;
  if (!source || source.status !== 'draft' || !line ||
      line.quantity !== target.material.expectedQuantity ||
      line.countedQuantity !== target.material.countedQuantity) {
    throw new Error('Phiếu nguồn đã thay đổi. Kiểm tra lại trước khi ghi nhận giao bù.');
  }
  if (!['passed', 'failed'].includes(input.qualityResult)) {
    throw new Error('Phải ghi nhận chất lượng hàng giao lại.');
  }
  const remaining =
    getRemainingRedeliveryQuantity(target);

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0 ||
    (
      input.qualityResult === 'passed' &&
      input.quantity > remaining
    )
  ) {
    throw new Error(
      'Số lượng giao lại không hợp lệ',
    );
  }

  const now = new Date().toISOString();

  const newDelivery = {
    id: newLocalId(),
    deliveredAt: now,
    quantity: input.quantity,
    qualityResult: input.qualityResult,
    note: input.note.trim(),
  };

  const updatedReturn: SupplierReturn = {
    ...target,
    redeliveries: [
      ...target.redeliveries,
      newDelivery,
    ],
    updatedAt: now,
  };

  updatedReturn.status =
    calculateSupplierReturnStatus(
      updatedReturn,
    );

  const updatedReturns = currentReturns.map(
    (item) =>
      item.id === returnId
        ? updatedReturn
        : item,
  );

  saveSupplierReturns(updatedReturns);

  return updatedReturn;
}

// Chỉ cập nhật sau thao tác xác nhận của người tiếp nhận. Dấu áp dụng nằm
// cùng bản ghi phiếu để retry/reload không cộng số lượng hai lần.
export function acceptCompletedRedelivery(returnId: string): void {
  const request = getSupplierReturns().find(item => item.id === returnId);
  if (!request || request.status !== 'completed') throw new Error('Nhà cung cấp chưa giao đủ hàng đạt.');
  const receipt = getSavedReceipts().find(item => item.id === request.receiptId);
  if (!receipt || receipt.status !== 'draft') throw new Error('Chỉ cập nhật tiếp nhận trên phiếu nháp.');
  if (receipt.appliedReturnIds?.includes(returnId)) return;
  const matches = receipt.materials.filter(item => item.materialCode === request.material.materialCode);
  if (matches.length !== 1) throw new Error('Không xác định được dòng vật tư nguồn.');
  const line = matches[0];
  const expectedQuality = request.reason === 'quality_failed' ? 'failed' : 'passed';
  if (request.reason !== 'other' && line.qualityResult !== expectedQuality) {
    throw new Error('Kết quả kiểm định của dòng nguồn đã thay đổi.');
  }
  if (line.quantity !== request.material.expectedQuantity || line.countedQuantity !== request.material.countedQuantity) {
    throw new Error('Phiếu nguồn đã thay đổi; cần đối chiếu trước khi tiếp nhận.');
  }
  if (request.reason === 'other') throw new Error('Lý do khác cần đối chiếu thủ công, không tự thay đổi kiểm đếm.');
  const accepted = getAcceptedRedeliveryQuantity(request);
  const materials = receipt.materials.map(item => item !== line ? item : {
    ...item,
    countedQuantity: request.reason === 'quantity_shortage' ? (item.countedQuantity ?? 0) + accepted : item.countedQuantity,
    // Hàng thay thế đạt không chứng minh phần hàng còn lại đạt: yêu cầu kiểm tra lại.
    qualityResult: request.reason === 'quality_failed' ? 'pending' as const : item.qualityResult,
  });
  if (!updateReceipt({ ...receipt, materials, appliedReturnIds: [...(receipt.appliedReturnIds ?? []), returnId] })) {
    throw new Error('Không lưu được kết quả tiếp nhận.');
  }
}
