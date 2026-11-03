import { ValidationPipe } from '@nestjs/common';
import {
  CreateMaterialDto,
  UpdateMaterialDto,
} from '../modules/material-catalog/material-catalog.dto';
import { UpdateSupplierDto } from '../modules/supplier/supplier.dto';
import { CatalogQueryDto } from './catalog.dto';
import { CreateProjectSiteDto } from '../modules/project-site/project-site.dto';
import { escapeCatalogSearch } from './catalog.util';

describe('Catalog DTO validation', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it('trims text without changing the case of a business code', async () => {
    const result = await pipe.transform(
      {
        code: ' vt_001 ',
        name: ' Cáp ',
        category: ' Thiết bị ',
        unit: ' Mét ',
      },
      { type: 'body', metatype: CreateMaterialDto },
    );
    expect(result).toMatchObject({
      code: 'vt_001',
      name: 'Cáp',
      category: 'Thiết bị',
      unit: 'Mét',
    });
  });

  it('preserves a manually entered project code while its normalization rule is undecided', async () => {
    expect(
      await pipe.transform(
        { code: ' CT miền Nam-01 ', name: 'Công trình' },
        { type: 'body', metatype: CreateProjectSiteDto },
      ),
    ).toHaveProperty('code', 'CT miền Nam-01');
  });

  it.each(['   ', 'CODE\n01', 'CODE\u000001'])(
    'rejects a blank code or control characters: %j',
    async (code) => {
      await expect(
        pipe.transform(
          { code, name: 'Công trình' },
          { type: 'body', metatype: CreateProjectSiteDto },
        ),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('accepts manual SPCT and allows clearing it without generating a contract code', async () => {
    const base = {
      code: 'VT_01',
      name: 'Vật tư',
      category: 'Cáp',
      unit: 'Mét',
    };
    expect(
      await pipe.transform(
        { ...base, spctCode: ' HD-01/SPCT ' },
        { type: 'body', metatype: CreateMaterialDto },
      ),
    ).toHaveProperty('spctCode', 'HD-01/SPCT');
    expect(
      await pipe.transform(
        { spctCode: null },
        { type: 'body', metatype: UpdateMaterialDto },
      ),
    ).toHaveProperty('spctCode', null);
    await expect(
      pipe.transform(
        { spctCode: '   ' },
        { type: 'body', metatype: UpdateMaterialDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('escapes SQL LIKE pattern characters in literal search text', () => {
    expect(escapeCatalogSearch('VT_50%\\A')).toBe('VT\\_50\\%\\\\A');
  });

  it.each(['name', 'code', 'category', 'unit', 'isActive'])(
    'rejects explicit null for update field %s',
    async (field) => {
      await expect(
        pipe.transform(
          { [field]: null },
          { type: 'body', metatype: UpdateMaterialDto },
        ),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('keeps nullable text clearable', async () => {
    expect(
      await pipe.transform(
        { description: null },
        { type: 'body', metatype: UpdateMaterialDto },
      ),
    ).toHaveProperty('description', null);
  });

  it('rejects changing the supplier code used by Authentication', async () => {
    await expect(
      pipe.transform(
        { code: 'KH_NEW' },
        { type: 'body', metatype: UpdateSupplierDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('uses safe defaults and converts false without Boolean coercion', async () => {
    expect(
      await pipe.transform(
        { isActive: 'false' },
        { type: 'query', metatype: CatalogQueryDto },
      ),
    ).toMatchObject({ page: 1, pageSize: 20, isActive: false });
  });

  it.each([
    { page: '0' },
    { page: '1.5' },
    { page: 'abc' },
    { pageSize: '101' },
    { isActive: 'yes' },
    { q: ['a', 'b'] },
  ])('rejects invalid query %j', async (query) => {
    await expect(
      pipe.transform(query, { type: 'query', metatype: CatalogQueryDto }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
