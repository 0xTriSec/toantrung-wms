import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

describe('PaginationQueryDto', () => {
  it('transforms valid query values to numbers', async () => {
    const dto = plainToInstance(PaginationQueryDto, { page: '2', limit: '50' });
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects out of range values', async () => {
    const dto = plainToInstance(PaginationQueryDto, {
      page: '0',
      limit: '101',
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });
});
