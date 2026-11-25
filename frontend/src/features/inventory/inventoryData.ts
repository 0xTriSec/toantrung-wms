export type WarehouseCode = 'KCTY' | 'KHOTP' | 'THUHOI';

export interface InventoryMaterial {
  code: string;
  name: string;
  category: string;
  unit: string;
  warehouse: WarehouseCode;
  opening: number;
  inbound: number | null;
  outbound: number | null;
  closing: number;
  counted: number | null;
  note?: string;
  projectCodes?: string[];
}

export interface FinishedGood {
  code: string;
  name: string;
  unit: string;
  warehouse: 'KHOTP';
  inbound: number;
  outbound: number;
  closing: number;
  counted: number | null;
}

export interface StockTransaction {
  date: string;
  voucher: string;
  materialCode: string;
  materialName?: string;
  unit?: string;
  type: 'in' | 'out';
  operationType: 'PURCHASE_RECEIPT' | 'PROJECT_ISSUE' | 'WARRANTY_ISSUE' | 'PROJECT_RETURN' | 'CANCELLATION_REVERSAL' | 'RECEIPT_CANCELLATION';
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  quantity: number;
  unitPrice: number;
  cost?: number;
  amount: number;
  warehouse: WarehouseCode;
  projectCode?: string;
  spctCode?: string;
  contractCode?: string;
  departmentCode?: string;
  lotCode?: string;
  description: string;
  partner?: string;
}

export const inventoryAsOf = '24/09/2026';

export const inventoryMaterials: InventoryMaterial[] = [
  { code: 'N_A35', name: 'Bộ xử lý Colorlight A35', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 5, outbound: 4, closing: 1, counted: 1 },
  { code: 'N_A500_1', name: 'Máy xử lý dữ liệu hình ảnh tự động Colorlight A500', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 0, closing: 1, counted: 1 },
  { code: 'N_KLS2C_5', name: 'Bộ xử lý KOMMANDER KLS2C_5', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 18, outbound: 17, closing: 1, counted: 1, note: 'Đang gửi bảo hành' },
  { code: 'N_KLS4U_2', name: 'Bộ xử lý KOMMANDER KLS4U đợt 2', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 0, closing: 1, counted: 1 },
  { code: 'N_KP1_12', name: 'Bộ xử lý KP1_12', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 12, outbound: 11, closing: 1, counted: 1 },
  { code: 'N_KP2H_4', name: 'Bộ xử lý KP2H_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 5, inbound: 0, outbound: 1, closing: 4, counted: 4 },
  { code: 'N_KP2HC_4', name: 'Bộ xử lý KP2HC_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 10, inbound: 0, outbound: 7, closing: 3, counted: 3 },
  { code: 'N_KP4H_4', name: 'Bộ xử lý KP4H_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 6, inbound: 0, outbound: 0, closing: 6, counted: 6 },
  { code: 'N_G616_4', name: 'Card G616_4', category: 'Card', unit: 'Cái', warehouse: 'KCTY', opening: 72, inbound: 0, outbound: 71, closing: 1, counted: 1 },
];

export const recoveredMaterials: InventoryMaterial[] = [
  { code: 'N_G612C_1', name: 'Card G612C_1', category: 'Card', unit: 'Cái', warehouse: 'THUHOI', opening: 8, inbound: null, outbound: null, closing: 8, counted: 53, note: 'Cần xác minh chênh lệch lớn trong file kiểm kho' },
  { code: 'R_RV908V32_2', name: 'Card RV908V32_2', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 28, inbound: null, outbound: null, closing: 26, counted: 29, note: 'V32: 19 cái; M32: 10 cái' },
  { code: 'R_RV908T32', name: 'Card RV908T32', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 4, inbound: null, outbound: null, closing: 4, counted: 4, note: 'Tồn cuối được suy ra từ tồn đầu và thực kiểm do ô nguồn để trống' },
  { code: 'R_RV908H32', name: 'Card RV908H32', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2, note: 'Tồn cuối được suy ra từ tồn đầu và thực kiểm do ô nguồn để trống' },
  { code: 'R_P10DIP_1', name: 'Module P10 bóng DIP out_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 43, inbound: null, outbound: null, closing: 15, counted: 15, note: 'Bể mặt nạ nhiều, sử dụng các bảng gắn mica, để bên trong trên cao' },
  { code: 'R_Q2.5PI_8', name: 'Module Q2.5Pro đợt 8', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 6, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_Q2.5PI_DEMO', name: 'Module Q2.5 H_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 7, inbound: null, outbound: null, closing: 3, counted: 3 },
  { code: 'R_Q2HI_DEMO', name: 'Module Q2H indoor_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 37, counted: 30, note: 'Thiếu 7 cái so với tồn sổ' },
  { code: 'R_Q4EI_DEMO', name: 'Module Q4E_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 10, counted: 10 },
  { code: 'R_A8_1', name: 'R_Card A8_1', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_HDR501_1', name: 'R_Card HDR501_1', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_P10-3MO_1', name: 'R_Module P10-3 màu out_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 0, inbound: null, outbound: null, closing: 0, counted: null },
  { code: 'R_P10YLR', name: 'R_Module P10 YLR', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 0, inbound: null, outbound: null, closing: 0, counted: 10 },
  { code: 'R_P2I_1', name: 'R_Module P2 in_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 30, inbound: null, outbound: null, closing: 30, counted: null },
  { code: 'R_P3I192X96', name: 'R_Module P3 in_192x96', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 50, inbound: null, outbound: null, closing: 18, counted: 18 },
  { code: 'R_P4I CALLIANG', name: 'R_Module P4 in Calliang 160x320', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_P4I_1', name: 'R_Module P4 in_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 0, inbound: null, outbound: null, closing: 0, counted: 9 },
  { code: 'R_P4I_3', name: 'R_Module P4 in_3', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 23, inbound: null, outbound: null, closing: 23, counted: 21, note: '2 tấm bị bể' },
  { code: 'R_P4I_6', name: 'R_Module P4 in_6', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_P8O_2', name: 'R_Module P8 out_2', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 78, inbound: null, outbound: null, closing: 50, counted: 59, note: 'Bị ố vàng làm bảng trong meca' },
  { code: 'R_P8O_3', name: 'R_Module P8 out_3', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 7, inbound: null, outbound: null, closing: 1, counted: 1 },
  { code: 'R_Q2PI_1', name: 'R_Module Q2 Pro in_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 30, inbound: null, outbound: null, closing: 30, counted: 30 },
  { code: 'R_Q5PO_01ASIANAVANG', name: 'R_Module Q5 Pro  out_1 Asiana vàng', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 34, inbound: null, outbound: null, closing: 34, counted: 34, note: 'Bể mặt nạ nhiều, sử dụng các bảng gắn mica, để bên trong trên cao.' },
  { code: 'R_Q5POM22020835', name: 'R_Module Q5 Pro  out', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 4, inbound: null, outbound: null, closing: 4, counted: 4, note: 'M22020835' },
];

export const toolMaterials: InventoryMaterial[] = [
  { code: 'THANHTRUNG', name: 'Thanh Trung 12P', category: 'CCDC theo sổ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 12, outbound: 12, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | Ngoài DS kiểm kê 24/09 (nhập/xuất theo bảng kê)' },
  { code: 'NEPVUONG', name: 'Thanh nẹp vuông', category: 'CCDC theo sổ', unit: 'Cây', warehouse: 'KCTY', opening: 0, inbound: 35, outbound: 35, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | Ngoài DS kiểm kê 24/09 (nhập/xuất theo bảng kê)' },
  { code: 'NEP25X45', name: 'Nẹp điện lỗ 25x45', category: 'CCDC theo sổ', unit: 'Cây', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 1, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | PXK2602002 02/02' },
  { code: 'NEPBANNGUYET', name: 'Nẹp bán nguyệt 5P', category: 'CCDC theo sổ', unit: 'Cây', warehouse: 'KCTY', opening: 0, inbound: 2, outbound: 2, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | PXK2603031 21/03' },
  { code: 'NEP30X16', name: 'Nẹp điện 3P 30x16mm', category: 'CCDC theo sổ', unit: 'Cây', warehouse: 'KCTY', opening: 0, inbound: 38, outbound: 38, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | PXK2605020 19/05; PXK2607032 13/07; PXK2608029 15/08; PXK2609021 10/09' },
  { code: 'NEP40X25', name: 'Nẹp điện 4P 40X25mm', category: 'CCDC theo sổ', unit: 'Cây', warehouse: 'KCTY', opening: 0, inbound: 63, outbound: 63, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | PXK2605021 19/05; PXK2608025 13/08; PXK2608034 21/08' },
  { code: 'MAYTINH-DELL', name: 'Máy tính dell Slim ECS1250', category: 'CCDC theo sổ', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 1, closing: 0, counted: null, note: 'CCDC theo sổ (TK 1531) | Máy tính chạy SQL server, phần mềm Fast/Asia (TK 6423) | PXK2606004 04/06' },
  { code: 'HDMI50M', name: 'Bộ chuyển đổi HDMI Ugreen 50m', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 1, closing: 0, counted: null, note: 'Gắn tivi camera phòng giám đốc, dùng lâu dài | PXK2601014 08/01' },
  { code: 'N_USB16G_3', name: 'USB 16G_3', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 3, closing: -2, counted: null, note: 'USB test thiết bị, dùng nhiều lần | PXK2601053 26/01' },
  { code: 'SAT20X20X1', name: 'Sắt hộp 20x20x1', category: 'CCDC dùng nội bộ', unit: 'Cây', warehouse: 'KCTY', opening: 90, inbound: 268, outbound: 358, closing: 0, counted: 33, note: 'Sắt làm kệ kho module, kệ dùng lâu dài | SL CCDC: 5 cây | PXK2601062 30/01' },
  { code: 'N_KP4HC_2', name: 'Bộ xử lý KP4HC_2', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 0, outbound: 5, closing: -5, counted: null, note: 'Lắp bảng trưng bày Showroom, SL CCDC: 2 cái | PXK2603011 06/03' },
  { code: 'N_ACG7516_1', name: 'Card hình ảnh ACG 7516 cololight', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 96, inbound: 0, outbound: 48, closing: 48, counted: 48, note: 'Card cho 5 bảng đồ nghề tổ điện test; bảng Standee triển lãm | SL CCDC: 11 cái' },
  { code: 'N_RX2_1', name: 'Module RX2 đợt 1', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 0, outbound: 1, closing: -1, counted: null, note: 'Trưng bày Showroom / tổ bảo hành | SL CCDC: 1 cái | PXK2603039 26/03' },
  { code: 'N_Q2.6GOB_1', name: 'Module Q2.6GOB_1', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 464, outbound: 460, closing: 4, counted: 4, note: 'Trưng bày Showroom / tổ bảo hành | SL CCDC: 2 cái | PXK2603039 26/03' },
  { code: 'N_Q2.5HI_4', name: 'Module Q2.5H indoor_4', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 1534, outbound: 1640, closing: -106, counted: null, note: 'Trưng bày Showroom / tổ bảo hành | SL CCDC: 1 cái | PXK2603039 26/03' },
  { code: 'MHINHLCD_75IN', name: 'Màn hình LCD 75 Inch ZT-W75 hiệu Topsky', category: 'CCDC dùng nội bộ', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 1, closing: 0, counted: null, note: 'Dùng tại công ty | SL CCDC: 1 bộ | PXK2604033 16/04' },
  { code: 'N_Q2PIGOB_1', name: 'Module Q2Pro indoor GOB _1', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 152, outbound: 152, closing: 0, counted: null, note: 'Trưng bày Showroom | SL CCDC: 152 cái | PXK2607022 09/07' },
  { code: 'N_KR7516_2', name: 'Card KR7516_2', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 300, outbound: 180, closing: 120, counted: 120, note: 'Card lên tổ điện test thiết bị | SL CCDC: 5 cái | PXK2607067 29/07' },
  { code: 'N_Q1.8GOBI_3', name: 'Module Q1.8H GOB indoor_3', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 57, outbound: 57, closing: 0, counted: null, note: 'Bảng Standee triển lãm, dùng lại nhiều kỳ | SL CCDC: 57 cái | PXK2608014 07/08' },
  { code: 'N_A-350AK-5_14', name: 'Nguồn A-350AK-5_14', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 924, outbound: 924, closing: 0, counted: null, note: 'Bảng Standee triển lãm | SL CCDC: 6 cái | PXK2608014 07/08' },
  { code: 'PCCONGNGHIEP', name: 'Phích cắm công nghiệp', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 4, outbound: 4, closing: 0, counted: null, note: 'Dùng cho triển lãm, dùng lại | SL CCDC: 4 cái | PXK2608016 08/08' },
  { code: 'ALU 0.07', name: 'Alu lưng 0.07', category: 'CCDC dùng nội bộ', unit: 'Tấm', warehouse: 'KCTY', opening: 0, inbound: 208, outbound: 207.5, closing: 0.5, counted: 1, note: 'Bảng Standee triển lãm | SL CCDC: 2 tấm | PXK2608028 14/08' },
  { code: 'N_CPU-1', name: 'Bộ CPU Toàn Trung_1', category: 'CCDC dùng nội bộ', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 30, outbound: 26, closing: 4, counted: null, note: 'Đồng hồ hiển thị 2 mặt trưng bày triển lãm | SL CCDC: 1 bộ | PXK2608046 28/08' },
  { code: 'R_A-350AA-5_1', name: 'R_Nguồn A-350AA-5_1', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 8, inbound: 0, outbound: 2, closing: 6, counted: 6, note: 'Thu hồi VCN | Đồng hồ 2 mặt triển lãm | SL CCDC: 2 cái | PXK2608046 28/08' },
  { code: 'DNPHICHCAM', name: 'Dây Nguồn liền phích cắm', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 7, inbound: 72, outbound: 57, closing: 22, counted: 22, note: 'Đồng hồ 2 mặt triển lãm | SL CCDC: 1 cái | PXK2608046 28/08' },
  { code: 'N_KP4HC_3', name: 'Bộ xử lý KP4HC_3', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 5, outbound: 3, closing: 2, counted: 2, note: 'Trưng bày Showroom | SL CCDC: 1 cái | PXK2609020 01/09' },
  { code: 'N_KP2H_4', name: 'Bộ xử lý KP2H_4', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'KCTY', opening: 5, inbound: 0, outbound: 1, closing: 4, counted: 4, note: 'Trưng bày Showroom | SL CCDC: 1 cái | PXK2609020 01/09' },
  { code: 'N_KPB12_6', name: 'Bộ xử lý KPB12_6', category: 'CCDC tồn kho', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 15, outbound: 12, closing: 3, counted: 3, note: '2 bộ ở bảng thi đấu và bảng chỉ dẫn Showroom | SL CCDC: 2 cái' },
  { code: 'N_U4_1', name: 'Bộ xử lý U4_1', category: 'CCDC tồn kho', unit: 'Cái', warehouse: 'KCTY', opening: 2, inbound: 0, outbound: 0, closing: 2, counted: 2, note: 'Đang dùng tại Showroom | SL CCDC: 2 cái' },
  { code: 'N_LRS-450-5_4', name: 'Bộ nguồn dạng tĩnh LRS-450-5', category: 'CCDC tồn kho', unit: 'Cái', warehouse: 'KCTY', opening: 1, inbound: 0, outbound: 0, closing: 1, counted: 1, note: 'Trưng bày SR | SL CCDC: 1 cái' },
  { code: 'N_ROUTER', name: 'Bộ Router TP-Link Archer C54', category: 'CCDC tồn kho', unit: 'Cái', warehouse: 'KCTY', opening: 1, inbound: 0, outbound: 0, closing: 1, counted: 1, note: 'Thiết bị mạng, dùng nhiều lần, không cấu thành sản phẩm | SL CCDC: 1 cái' },
  { code: 'N_Q2.5PI_13', name: 'Module Q2.5 Pro in_13', category: 'CCDC tồn kho', unit: 'Cái', warehouse: 'KCTY', opening: 10, inbound: 0, outbound: 0, closing: 10, counted: 0, note: 'Hàng mẫu Núi Cúi, mặt nạ vàng | SL CCDC: 0 cái' },
  { code: 'N_AOBHLĐ_5', name: 'Áo bảo hộ lao động số 5', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 26, outbound: 0, closing: 26, counted: 26, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_AOBHLĐ_6', name: 'Áo bảo hộ lao động số 6', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 15, outbound: 0, closing: 15, counted: 15, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_QBHLĐ_6', name: 'Quần bảo hộ lao động số 6', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 4, outbound: 0, closing: 4, counted: 4, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_QBHLĐ_5', name: 'Quần bảo hộ lao động số 5', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 7, outbound: 0, closing: 7, counted: 7, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_QBHLĐ_7', name: 'Quần bảo hộ lao động số 7', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 10, outbound: 0, closing: 10, counted: 10, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_AVP_L', name: 'Áo văn phòng Size L nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 3, outbound: 0, closing: 3, counted: 3, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_AVP_XL', name: 'Áo văn phòng Size XL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 12, outbound: 0, closing: 12, counted: 12, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_AVP_XXL', name: 'Áo văn phòng Size XXL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 0, closing: 1, counted: 1, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_ATXKLOGO_XL', name: 'Áo thun xanh không Logo Size XL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 2, outbound: 0, closing: 2, counted: 2, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_ATXKLOGO_XXL', name: 'Áo thun xanh không Logo Size XXL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 3, outbound: 0, closing: 3, counted: 3, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_ATXLOGO_XXL', name: 'Áo thun xanh Logo Size XXL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 5, outbound: 0, closing: 5, counted: 5, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_ATXLOGO_XL', name: 'Áo thun xanh Logo Size XL nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 26, outbound: 0, closing: 26, counted: 26, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'N_ATXLOGO_L', name: 'Áo thun xanh Logo Size L nam', category: 'Đồng phục/BHLĐ', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 27, outbound: 0, closing: 27, counted: 27, note: 'Nhập lại khi kiểm kho 24/09, đơn giá 0đ | PNK260953' },
  { code: 'R_P10DIP_1', name: 'Module P10 Bóng DIP out_1', category: 'CCDC dùng nội bộ', unit: 'Cái', warehouse: 'THUHOI', opening: 43, inbound: null, outbound: null, closing: 15, counted: 15, note: 'Bể mặt nạ nhiều, dùng bảng gắn mica, để trong trên cao | SL CCDC: 22 cái | PXK2608046/087/101' },
  { code: 'R_Q2.5PI_DEMO', name: 'Module Q2.5 H _DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 7, inbound: null, outbound: null, closing: 3, counted: 3, note: 'Hàng DEMO, trình diễn nhiều lần | SL CCDC: 3 cái' },
  { code: 'R_Q2HI_DEMO', name: 'Module Q2H indoor_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 37, counted: 30, note: 'Hàng DEMO | SL CCDC: 30 cái' },
  { code: 'R_Q4EI_DEMO', name: 'Module Q4E_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 10, counted: 10, note: 'Hàng DEMO | SL CCDC: 10 cái' },
];

export const finishedGoods: FinishedGood[] = [
  { code: '20712/2025/HĐCCTB', name: 'Bảng LED xe du lịch', unit: 'Bộ', warehouse: 'KHOTP', inbound: 1, outbound: 1, closing: 0, counted: null },
  { code: 'BG 17.02.2026', name: 'Gói kéo dây mạng', unit: 'Gói', warehouse: 'KHOTP', inbound: 1, outbound: 0, closing: 1, counted: null },
  { code: '03103/2026/HĐCCTB', name: 'Bảng điện tử P5', unit: 'Bộ', warehouse: 'KHOTP', inbound: 1, outbound: 0, closing: 1, counted: null },
];

export const finishedInventoryMaterials: InventoryMaterial[] = finishedGoods.map((item) => ({
  code: item.code,
  name: item.name,
  category: 'Thành phẩm',
  unit: item.unit,
  warehouse: item.warehouse,
  opening: 0,
  inbound: item.inbound,
  outbound: item.outbound,
  closing: item.closing,
  counted: item.counted,
  note: 'Chưa có số thực kiểm kho thành phẩm',
}));

export const stockTransactions: StockTransaction[] = [
  { date: '22/01/2026', voucher: 'MH2601037', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 1200000, cost: 0, amount: 1200000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 175 - 2026' },
  { date: '24/01/2026', voucher: 'PXK2601047', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 1200000, amount: 1200000, warehouse: 'KCTY', projectCode: '00601/2026/HĐCCTB', spctCode: '00601/2026/HĐCCTB', contractCode: '00601/2026/HĐCCTB', description: 'Xuất vật tư công trình', partner: 'B00926' },
  { date: '29/01/2026', voucher: 'MH2601054', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 2, unitPrice: 1200000, cost: 0, amount: 2400000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 195 - 2026' },
  { date: '29/01/2026', voucher: 'PXK2601057', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 2, unitPrice: 1200000, amount: 2400000, warehouse: 'KCTY', projectCode: '01301/2026/HĐCCTB', spctCode: '01301/2026/HĐCCTB', contractCode: '01301/2026/HĐCCTB', description: 'Xuất vật tư công trình', partner: 'B00930' },
  { date: '21/07/2026', voucher: 'MH2607058', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, cost: 0, amount: 2500000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 1428 - 2026' },
  { date: '08/08/2026', voucher: 'PXK2608017', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, amount: 2500000, warehouse: 'KCTY', projectCode: '209-26/HĐ/MS–SSU', spctCode: '209-26/HĐ/MS–SSU', contractCode: '209-26/HĐ/MS', description: 'Xuất vật tư công trình', partner: 'B01003' },
  { date: '15/09/2026', voucher: 'MH2609020', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, cost: 0, amount: 2500000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 1324 - 2026' },
  { date: '29/08/2026', voucher: 'MH2609017', materialCode: 'N_A500_1', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 14400000, cost: 0, amount: 14400000, warehouse: 'KCTY', description: 'Nhập máy xử lý Colorlight A500' },
  { date: '01/09/2026', voucher: 'PXK2609020', materialCode: 'N_KP2H_4', type: 'out', operationType: 'WARRANTY_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 3600000, amount: 3600000, warehouse: 'KCTY', description: 'Xuất gửi bảo hành', partner: 'M00168' },
];

export function getVariance(item: Pick<InventoryMaterial, 'closing' | 'counted'>): number | null {
  return item.counted === null ? null : item.counted - item.closing;
}

export function getCalculatedClosing(item: Pick<InventoryMaterial, 'opening' | 'inbound' | 'outbound'>): number | null {
  if (item.inbound === null || item.outbound === null) return null;
  return item.opening + item.inbound - item.outbound;
}

export function getMaterial(code: string): InventoryMaterial | undefined {
  return getAllInventoryMaterials().find((item) => item.code === code);
}

export function getTransactions(materialCode: string): StockTransaction[] {
  return getAllStockTransactions().filter((transaction) => transaction.materialCode === materialCode);
}

export function getAllStockTransactions(): StockTransaction[] {
  // BUG-R17-01: khong doc du lieu nghiep vu tu localStorage.
  // Ton kho/nhat ky chi hien so that tu BE; roi ve mau chi khi 401/403/503/mat mang
  // va phai co bieu ngu o tang component.
  return stockTransactions;
}

export function getAllInventoryMaterials(): InventoryMaterial[] {
  const baseline = [...inventoryMaterials, ...finishedInventoryMaterials, ...recoveredMaterials]
    .map((item) => ({ ...item }));
  const byKey = new Map(baseline.map((item) => [`${item.warehouse}::${item.code}`, item]));

  for (const transaction of getAllStockTransactions().slice(stockTransactions.length)) {
    const key = `${transaction.warehouse}::${transaction.materialCode}`;
    let item = byKey.get(key);
    if (!item) {
      item = {
        code: transaction.materialCode,
        name: transaction.materialName ?? transaction.materialCode,
        category: transaction.stockType === 'RECOVERED' ? 'Vật tư thu hồi' : 'Vật tư',
        unit: transaction.unit ?? '—',
        warehouse: transaction.warehouse,
        opening: 0,
        inbound: 0,
        outbound: 0,
        closing: 0,
        counted: null,
        note: 'Phát sinh từ giao dịch mock của module xuất kho',
      };
      baseline.push(item);
      byKey.set(key, item);
    }

    if (transaction.type === 'in') {
      item.inbound = (item.inbound ?? 0) + transaction.quantity;
      item.closing += transaction.quantity;
    } else {
      item.outbound = (item.outbound ?? 0) + transaction.quantity;
      item.closing -= transaction.quantity;
    }
  }

  return baseline;
}

