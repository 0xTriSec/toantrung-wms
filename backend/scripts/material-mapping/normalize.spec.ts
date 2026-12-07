import {
  buildCatalog,
  catalogKey,
  commonTokenRatio,
  findMergeCandidates,
  classifyMismatch,
  findCodeCollisions,
  stripTypePrefix,
  findNameMismatches,
  hasModelConflict,
  hasSourceSuffix,
  isContractLikeCode,
  isDirectSaleDevice,
  ledgerCodeVariants,
  normalizeLedgerCode,
  normalizeText,
  splitLedgerCode,
  suggestCatalogCode,
  tokenSimilarity,
} from './normalize';

describe('normalizeText', () => {
  it('chuan hoa Ð (U+00D0) ve Đ (U+0110)', () => {
    // File BA nhieu dong dung Ð thay cho Đ — phai chuan hoa truoc khi so khop.
    expect(normalizeText('HÐCCTB')).toBe('HĐCCTB');
    expect(normalizeText('HĐCCTB')).toBe('HĐCCTB');
  });

  it('cat khoang trang thua va chuan hoa Unicode', () => {
    expect(normalizeText('  A35  ')).toBe('A35');
    expect(normalizeText('A  B')).toBe('A B');
    expect(normalizeText(null)).toBe('');
  });
});

describe('normalizeLedgerCode', () => {
  it('bo dau, viet hoa, cat khoang trang', () => {
    expect(normalizeLedgerCode('  n_a35 ')).toBe('N_A35');
    expect(normalizeLedgerCode('Bộ xử lý')).toBe('BO XU LY');
  });

  it('giu nguyen dau gach va dau cham', () => {
    expect(normalizeLedgerCode('CV-8C-2.5_2')).toBe('CV-8C-2.5_2');
    expect(normalizeLedgerCode('ALU 0.07')).toBe('ALU 0.07');
  });
});

describe('catalogKey', () => {
  it('bo moi ky tu dac biet de so khop lung', () => {
    expect(catalogKey('ALU 0.07')).toBe('ALU007');
    expect(catalogKey('CV-8C-2.5_2')).toBe('CV8C252');
    expect(catalogKey('A35')).toBe('A35');
  });
});

describe('isContractLikeCode (R4)', () => {
  it('nhan ma hop dong co duoi HĐCCTB', () => {
    expect(isContractLikeCode('00101/2026/HÐCCTB')).toBe(true);
    expect(isContractLikeCode('01072026/HĐTC/CNS-TT')).toBe(true);
    expect(isContractLikeCode('0207BVHB/HĐCCTB/MHP-')).toBe(true);
  });

  it('nhan ma bao gia BG / BGSC', () => {
    expect(isContractLikeCode('BG 12.01.2026')).toBe(true);
    expect(isContractLikeCode('BGSC01.01.2026')).toBe(true);
    expect(isContractLikeCode('PL 01.2026')).toBe(true);
  });

  it('nhan so hop dong dang so', () => {
    expect(isContractLikeCode('19-2026-LTR-TOANTRUN')).toBe(true);
    expect(isContractLikeCode('2026_HD_0382')).toBe(true);
    expect(isContractLikeCode('27032026-PNJHN-TT')).toBe(true);
  });

  it('nhan ma co Ð ma hoa', () => {
    // '00101/2026/HÐCCTB' dung Ð (U+00D0) thay cho Đ.
    expect(isContractLikeCode('00101/2026/HÐCCTB')).toBe(true);
  });

  it('KHONG nhan ma vat tu binh thuong', () => {
    expect(isContractLikeCode('A35')).toBe(false);
    expect(isContractLikeCode('N_A35')).toBe(false);
    expect(isContractLikeCode('ALU 0.07')).toBe(false);
    expect(isContractLikeCode('CAP2.5MAUDO')).toBe(false);
    expect(isContractLikeCode('')).toBe(false);
  });
});

describe('hasSourceSuffix (R3)', () => {
  it('nhan hau to nguon', () => {
    expect(hasSourceSuffix('N_Q4HO_TANG')).toBe(true);
    expect(hasSourceSuffix('R_Q2.5PI_DEMO')).toBe(true);
    expect(hasSourceSuffix('CAP1.5DEN_DĐB')).toBe(true);
  });

  it('khong nhan ma thuong', () => {
    expect(hasSourceSuffix('N_A35')).toBe(false);
    expect(hasSourceSuffix('A35')).toBe(false);
  });
});

describe('splitLedgerCode', () => {
  it('tach tien to N_', () => {
    expect(splitLedgerCode('N_A35')).toEqual({
      core: 'A35',
      lot: '',
      prefix: 'N_',
      hasSourceSuffix: false,
    });
  });

  it('tach tien to R_ va hau to lo', () => {
    expect(splitLedgerCode('R_P10DIP_1')).toEqual({
      core: 'P10DIP',
      lot: '1',
      prefix: 'R_',
      hasSourceSuffix: false,
    });
  });

  it('tach hau to lo giu ma co dau gach', () => {
    const parts = splitLedgerCode('N_5A - 75E_2');
    expect(parts.core).toBe('5A - 75E');
    expect(parts.lot).toBe('2');
    expect(parts.prefix).toBe('N_');
  });
});

describe('ledgerCodeVariants', () => {
  it('sinh bien the theo thu tu uu tien', () => {
    expect(ledgerCodeVariants('N_KP1_7')).toEqual(['NKP17', 'KP17', 'KP1']);
  });

  it('sinh ca bien the cho ma khong co tien to', () => {
    expect(ledgerCodeVariants('KP1_7')).toEqual(['KP17', 'KP1']);
  });

  it('tra ve rong cho ma rong', () => {
    expect(ledgerCodeVariants('')).toEqual([]);
  });
});

describe('suggestCatalogCode', () => {
  const catalog = buildCatalog([
    { code: 'A35', name: 'A35', category: 'Bộ xử lý' },
    { code: 'KP1', name: 'Bộ xử lý KP1', category: 'Bộ xử lý' },
    { code: 'CV-8C-2.5_2', name: 'Dây cáp CV 8C 2.5', category: 'Vật tư điện' },
    { code: 'ALU 0.07', name: 'Alu lưng 0.07', category: 'Vật tư cơ khí' },
  ]);

  it('ma dang cho -> giong nguyen', () => {
    const result = suggestCatalogCode('A35', catalog);
    expect(result.catalogCode).toBe('A35');
    expect(result.rule).toBe('ma_dang_cho');
  });

  it('bo tien to N_ -> ma danh muc', () => {
    const result = suggestCatalogCode('N_A35', catalog);
    expect(result.catalogCode).toBe('A35');
    expect(result.rule).toBe('bo tien to');
  });

  it('bo tien to va hau to lo -> ma danh muc', () => {
    const result = suggestCatalogCode('N_KP1_7', catalog);
    expect(result.catalogCode).toBe('KP1');
    expect(result.rule).toBe('bo tien to + bo hau to lo');
  });

  it('so khop lung: bo dau gach/khoang trang', () => {
    const result = suggestCatalogCode('CV 8C 2.5 2', catalog);
    expect(result.catalogCode).toBe('CV-8C-2.5_2');
  });

  it('ALU 0.07 khop dung ma danh muc', () => {
    const result = suggestCatalogCode('ALU 0.07', catalog);
    expect(result.catalogCode).toBe('ALU 0.07');
  });

  it('ma khong khop -> rong, BA phai dien', () => {
    const result = suggestCatalogCode('CAP2.5MAUDO', catalog);
    expect(result.catalogCode).toBe('');
    expect(result.rule).toBe('khong_khop_danh_muc');
  });

  it('ma rong -> rong', () => {
    expect(suggestCatalogCode('', catalog).catalogCode).toBe('');
  });
});

describe('findMergeCandidates (R6)', () => {
  it('phat hien cung ten + cung DVT nhung ma khac nhau', () => {
    const candidates = findMergeCandidates([
      { ledgerCode: 'SAT20X20X1', ten: 'Sắt hộp 20x20x1', unit: 'KG' },
      { ledgerCode: 'SH20X20X1', ten: 'Sắt hộp 20x20x1', unit: 'KG' },
      { ledgerCode: 'A35', ten: 'A35', unit: 'Bộ' },
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].group).toEqual(['SAT20X20X1', 'SH20X20X1']);
    expect(candidates[0].unit).toBe('KG');
  });

  it('KHONG gop khi khac DVT', () => {
    const candidates = findMergeCandidates([
      { ledgerCode: 'X1', ten: 'Sắt hộp', unit: 'KG' },
      { ledgerCode: 'X2', ten: 'Sắt hộp', unit: 'Tấm' },
    ]);
    expect(candidates).toHaveLength(0);
  });
});

describe('tokenSimilarity', () => {
  it('bang 1 khi chung token', () => {
    expect(tokenSimilarity('Card G616', 'Card G616')).toBe(1);
  });

  it('thap khi khac nhau nhieu', () => {
    expect(tokenSimilarity('Sắt hộp 20x20x1', 'Dây cáp điện')).toBeLessThan(0.3);
  });
});

describe('commonTokenRatio', () => {
  it('ty le token chung cao du hau to lot lam lech', () => {
    // Jaccard se thap, nhung ty le token chung van cao -> bat duoc nhi go nham.
    expect(commonTokenRatio('Nguồn A-200AF-5_2', 'Nguồn A-200AF-5')).toBeGreaterThan(0.9);
  });

  it('thap khi hoan toan khac', () => {
    expect(commonTokenRatio('Dây cáp điện', 'Bộ xử lý')).toBeLessThan(0.3);
  });

  it('chi 1 token trung -> 0 (trung hop ngau nhien)', () => {
    // "ALU 0.10" va "Alu Alcorest trong nhà" deu co token "ALU" nhung la
    // hai vat tu khac nhau -> khong du tin cay de bao ten lech.
    expect(commonTokenRatio('Alu lưng 0.10', 'Alu Alcorest trong nhà 3mmx0,10mm')).toBe(0);
  });

  it('tach token dung: giu chu, bo token thuan so', () => {
    expect(commonTokenRatio('Card HD W63', 'N_Card HD W63_36')).toBeGreaterThan(0.6);
  });
});

describe('findNameMismatches (R7)', () => {
  const catalog = buildCatalog([
    { code: 'A-200AF-5', name: 'Nguồn A-200AF-5' },
    { code: 'HD-W63', name: 'Card HD W63' },
  ]);

  it('bao lenh khi ten rat giong ma khac', () => {
    const result = findNameMismatches(
      [{ ledgerCode: 'N_A-LDK-200-5_1', ten: 'Nguồn A-200AF-5_2' }],
      catalog,
    );
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].ledgerCode).toBe('N_A-LDK-200-5_1');
  });

  it('khong bao khi ten hoan toan khac', () => {
    const result = findNameMismatches(
      [{ ledgerCode: 'X', ten: 'Dây cáp điện Vcm 1.5 màu đen Lion' }],
      catalog,
    );
    expect(result).toHaveLength(0);
  });
});

describe('hasModelConflict (Bảo 2026-12-06) - phân biệt mã model', () => {
  it('KP4HC vs KP2HC -> xung dot model (khac san pham)', () => {
    expect(hasModelConflict('Bộ xử lý KP4HC_1', 'KP2HC')).toBe(true);
  });

  it('KR7516 vs KR7512 -> xung dot model', () => {
    expect(hasModelConflict('Card KR7516_1', 'Card KYSTAR KR7512')).toBe(true);
  });

  it('cung model -> khong xung dot', () => {
    expect(hasModelConflict('Card KR7512_1', 'Card KYSTAR KR7512')).toBe(false);
  });

  it('khong co model o mot ben -> khong xung dot', () => {
    expect(hasModelConflict('Hộp nối dây 150x150x55', 'Hộp nối dây')).toBe(false);
  });
});

describe('classifyMismatch - phân loại kiểu lệch', () => {
  it('chỉ khác cách viết / màu -> chi_khac_cach_viet', () => {
    expect(classifyMismatch('Bột sơn tĩnh điện màu đen', 'Sơn tĩnh điện')).toBe('khac_san_pham');
    expect(classifyMismatch('Hộp card', 'Hộp card')).toBe('chi_khac_cach_viet');
    expect(classifyMismatch('Co nhôm', 'Co nhôm')).toBe('chi_khac_cach_viet');
  });

  it('khác kích thước (số) -> khac_kich_thuoc', () => {
    expect(classifyMismatch('Hộp nối dây 150x150x55', 'Hộp nối dây')).toBe('khac_kich_thuoc');
  });

  it('model khác -> khac_san_pham', () => {
    expect(classifyMismatch('Bộ xử lý KP4HC_1', 'KP2HC')).toBe('khac_san_pham');
  });
});

describe('findNameMismatches (R7) - KHÔNG báo lenh khi model khác', () => {
  const catalog = buildCatalog([
    { code: 'KP2HC', name: 'KP2HC' },
    { code: 'KP4HC', name: 'KP4HC' },
  ]);

  it('Bo xu ly KP4HC_1 khop DUNG KP4HC (khong nham sang KP2HC)', () => {
    const result = findNameMismatches(
      [{ ledgerCode: 'N_KP4HC_1', ten: 'Bộ xử lý KP4HC_1' }],
      catalog,
    );
    expect(result).toHaveLength(1);
    expect(result[0].catalogCode).toBe('KP4HC');
    // Cung model -> chi khac cach viet (tien to 'Bo xu ly'), KHONG phai khac san pham.
    expect(result[0].kind).toBe('chi_khac_cach_viet');
  });

  it('model khac -> KHONG bao ten lech (khac san pham that su)', () => {
    const result = findNameMismatches(
      [{ ledgerCode: 'X', ten: 'Bộ xử lý KP4HC_1' }],
      buildCatalog([{ code: 'KP2HC', name: 'KP2HC' }]),
    );
    expect(result).toHaveLength(0);
  });

  it('vẫn báo lenh khi cùng model (chi khác tên)', () => {
    const result = findNameMismatches(
      [{ ledgerCode: 'N_KP4HC_1', ten: 'Bộ xử lý KP4HC cao cấp' }],
      catalog,
    );
    expect(result.length).toBeGreaterThan(0);
  });
});
describe('stripTypePrefix — bỏ tiều tố loại hàng', () => {
  it('bỏ "Bộ xử lý "', () => {
    expect(stripTypePrefix('Bộ xử lý Colorlight A35')).toBe('COLORLIGHT A35');
  });

  it('bỏ "Máy xử lý dữ liệu hình ảnh tự động "', () => {
    expect(stripTypePrefix('Máy xử lý dữ liệu hình ảnh tự động Colorlight A500')).toBe(
      'COLORLIGHT A500',
    );
  });

  it('bỏ "Thay " / "Sửa "', () => {
    expect(stripTypePrefix('Thay module MHL Indoor')).toBe('MODULE MHL INDOOR');
  });

  it('KHÔNG bỏ khi không có tiều tố loại hàng', () => {
    expect(stripTypePrefix('Cầu dao tự động 3P 50A')).toBe('CAU DAO TU DONG 3P 50A');
  });
});

describe('classifyMismatch — "Bộ xử lý X" là CÙNG vật tư', () => {
  it('"Bộ xử lý Colorlight A35" ~ "Colorlight A35" -> chi_khac_cach_viet', () => {
    expect(classifyMismatch('Bộ xử lý Colorlight A35', 'Colorlight A35')).toBe(
      'chi_khac_cach_viet',
    );
  });

  it('"Bộ xử lý A60 colorlight" ~ "Colorlight A60" -> chi_khac_cach_viet', () => {
    expect(classifyMismatch('Bộ xử lý A60 colorlight', 'Colorlight A60')).toBe(
      'chi_khac_cach_viet',
    );
  });

  it('"Bộ xử lý KOMMANDER KLS2C_4" ~ "KLS2C" -> chi_khac_cach_viet', () => {
    expect(classifyMismatch('Bộ xử lý KOMMANDER KLS2C_4', 'KLS2C')).toBe(
      'chi_khac_cach_viet',
    );
  });

  it('"Bộ xử lý KP4HC_1" ~ "KP2HC" -> KHAC SAN PHAM (model khác)', () => {
    expect(classifyMismatch('Bộ xử lý KP4HC_1', 'KP2HC')).toBe('khac_san_pham');
  });
});

describe('findCodeCollisions — va chạm mã (BA 2026-12-06)', () => {
  it('phát hiện 2 mã khác nhau chuẩn hoá về cùng mã', () => {
    const result = findCodeCollisions([
      { ledgerCode: 'NHOMTHANH', ten: 'Nhôm thanh' },
      { ledgerCode: 'NHÔMTHANH', ten: 'Nhôm thanh 96' },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].normalizedCode).toBe('NHOMTHANH');
    expect(result[0].rawCodes).toEqual(['NHOMTHANH', 'NHÔMTHANH']);
    expect(result[0].names).toEqual(['Nhôm thanh', 'Nhôm thanh 96']);
  });

  it('KHÔNG báo khi mã giống hệt nhau', () => {
    const result = findCodeCollisions([
      { ledgerCode: 'ALU 0.07', ten: 'Alu lưng 0.07' },
      { ledgerCode: 'ALU 0.07', ten: 'Alu lưng 0.07' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('KHÔNG báo khi mã khác nhau và chuẩn hoá vẫn khác nhau', () => {
    const result = findCodeCollisions([
      { ledgerCode: 'ALU 0.07', ten: 'Alu lưng 0.07' },
      { ledgerCode: 'ALU 0.06', ten: 'Alu lưng 0.06' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('báo nhiều nhóm va chạm cùng lúc', () => {
    const result = findCodeCollisions([
      { ledgerCode: 'A1', ten: 'X' },
      { ledgerCode: 'A-1', ten: 'Y' },
      { ledgerCode: 'B2', ten: 'Z' },
      { ledgerCode: 'B_2', ten: 'W' },
    ]);
    expect(result).toHaveLength(2);
  });
});
describe('isDirectSaleDevice (R5)', () => {
  it('nhan thiet bi nhap 1 xuat 1 khong ton (CO ten thiet bi)', () => {
    expect(
      isDirectSaleDevice({ soLuongNhap: '1', soLuongXuat: '1', tonDau: '0', tonCuoi: '0', ten: 'Màn hình led indoor' }),
    ).toBe(true);
  });

  it('BA 2026-12-06: KHONG nhan vat tu thuong chi vi co so luong 1', () => {
    expect(
      isDirectSaleDevice({ soLuongNhap: '1', soLuongXuat: '1', tonDau: '0', tonCuoi: '0', ten: 'Alu lưng 0.01' }),
    ).toBe(false);
    expect(
      isDirectSaleDevice({ soLuongNhap: '1', soLuongXuat: '1', tonDau: '0', tonCuoi: '0', ten: 'Dây HDMI 5m' }),
    ).toBe(false);
    expect(
      isDirectSaleDevice({ soLuongNhap: '1', soLuongXuat: '1', tonDau: '0', tonCuoi: '0' }),
    ).toBe(false);
  });

  it('nhan vat tu co dau hieu DU AN (MHL / BG / HĐCCTB)', () => {
    expect(
      isDirectSaleDevice({ soLuongNhap: '1', soLuongXuat: '1', tonDau: '0', tonCuoi: '0', ten: 'MHL Q2H indoor Tây Bắc Á' }),
    ).toBe(true);
  });

  it('nhan theo ten', () => {
    expect(isDirectSaleDevice({ ten: 'Màn hình led Q2HI CA Phường Tân Sơn Hòa' })).toBe(true);
    expect(isDirectSaleDevice({ ten: 'Tivi chuyên dụng hai bên hội trường 3A' })).toBe(true);
  });

  it('khong nhan vat tu thuong', () => {
    expect(
      isDirectSaleDevice({ soLuongNhap: '10', soLuongXuat: '2', tonDau: '0', tonCuoi: '8' }),
    ).toBe(false);
    expect(isDirectSaleDevice({ ten: 'Bộ xử lý Colorlight A35' })).toBe(false);
  });
});
