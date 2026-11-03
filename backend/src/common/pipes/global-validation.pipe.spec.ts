import { ArgumentMetadata, HttpException } from '@nestjs/common';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { createGlobalValidationPipe } from './global-validation.pipe';

describe('createGlobalValidationPipe', () => {
  const metadata: ArgumentMetadata = {
    type: 'query',
    metatype: PaginationQueryDto,
    data: '',
  };

  it('transforms allowed query values and rejects unknown fields', async () => {
    const pipe = createGlobalValidationPipe();
    const result = (await pipe.transform(
      { page: '3', limit: '15' },
      metadata,
    )) as PaginationQueryDto;
    expect(result.page).toBe(3);
    expect(result.limit).toBe(15);

    await expect(
      pipe.transform({ page: '3', other: 'surprise' }, metadata),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('returns field details for invalid input', async () => {
    const pipe = createGlobalValidationPipe();
    try {
      await pipe.transform({ page: '0' }, metadata);
      throw new Error('expected validation to reject input');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getResponse()).toEqual(
        expect.objectContaining({
          code: 'VALIDATION_ERROR',
          details: expect.arrayContaining([
            expect.objectContaining({ field: 'page' }),
          ]),
        }),
      );
    }
  });
});
