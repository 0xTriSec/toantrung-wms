import {
  FORBIDDEN_TEST_DATABASES,
  assertSafeTestDatabaseUrl,
  databaseNameFromUrl,
} from './test-database-guard';

describe('Test database guard (chống ghi rác vào DB vận hành)', () => {
  describe('databaseNameFromUrl', () => {
    it('lấy đúng tên database từ URL', () => {
      expect(
        databaseNameFromUrl(
          'postgresql://u:p@localhost:5432/toantrung_wms_test',
        ),
      ).toBe('toantrung_wms_test');
    });

    it('bỏ qua query string và decode tên', () => {
      expect(
        databaseNameFromUrl(
          'postgresql://u:p@localhost:5432/my_db?schema=public&sslmode=disable',
        ),
      ).toBe('my_db');
    });
  });

  describe('assertSafeTestDatabaseUrl', () => {
    it('chấp nhận database test riêng kết thúc bằng _test', () => {
      const url = 'postgresql://u:p@localhost:5432/toantrung_wms_test';
      expect(assertSafeTestDatabaseUrl(url, 'TEST_DATABASE_URL')).toBe(url);
    });

    it('từ chối khi biến môi trường chưa được đặt', () => {
      expect(() => assertSafeTestDatabaseUrl(undefined, 'TEST_DATABASE_URL'))
        .toThrow(/TEST_DATABASE_URL chưa được đặt/);
    });

    it('từ chối database không kết thúc bằng _test', () => {
      expect(() =>
        assertSafeTestDatabaseUrl(
          'postgresql://u:p@localhost:5432/toantrung_wms_production',
          'TEST_DATABASE_URL',
        ),
      ).toThrow(/kết thúc bằng "_test"/);
    });

    it('từ chối database vận hành đã biết dù tên kết thúc bằng _test', () => {
      // Đây là lỗ hổng của guard cũ: toantrung_wms_e2e_test kết thúc bằng
      // "_test" nên guard cũ cho qua, và test E2E đã ghi rác vào đó.
      for (const name of FORBIDDEN_TEST_DATABASES) {
        const url = `postgresql://u:p@localhost:5432/${name}`;
        // DB nào không kết thúc bằng _test vẫn bị chặn (đúng ý đồ),
        // nhưng thông báo phải nêu rõ lý do.
        expect(() => assertSafeTestDatabaseUrl(url, 'TEST_DATABASE_URL')).toThrow(
          new RegExp(`${name}|kết thúc bằng "_test"`),
        );
      }
    });

    it('từ chối rõ ràng database vận hành có tên kết thúc bằng _test', () => {
      // toantrung_wms_e2e_test là trường hợp nguy hiểm nhất: tên hợp lệ theo
      // quy tắc "_test" nhưng thực tế là DB mà backend Docker đang dùng.
      expect(() =>
        assertSafeTestDatabaseUrl(
          'postgresql://u:p@localhost:5432/toantrung_wms_e2e_test',
          'TEST_DATABASE_URL',
        ),
      ).toThrow(/TỪ CHỐI chạy test trên database "toantrung_wms_e2e_test"/);
    });

    it('nêu rõ DB đang bị chặn trong thông báo lỗi', () => {
      expect(() =>
        assertSafeTestDatabaseUrl(
          'postgresql://u:p@localhost:5432/toantrung_wms_e2e_test',
          'STOCKTAKE_TEST_DATABASE_URL',
        ),
      ).toThrow(/toantrung_wms_e2e_test/);
    });

    it('không chặn nhầm database hợp lệ chỉ chứa tên bị cấm', () => {
      const notEndingTest =
        'postgresql://u:p@localhost:5432/toantrung_wms_e2e_test_v2';
      expect(() =>
        assertSafeTestDatabaseUrl(notEndingTest, 'TEST_DATABASE_URL'),
      ).toThrow(/kết thúc bằng "_test"/);
      const ok = 'postgresql://u:p@localhost:5432/qa_toantrung_wms_test';
      expect(assertSafeTestDatabaseUrl(ok, 'TEST_DATABASE_URL')).toBe(ok);
    });
  });
});
