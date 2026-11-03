import { HttpStatus } from '@nestjs/common';
import {
  AppException,
  BusinessException,
  ConflictException,
  ResourceNotFoundException,
} from './app.exception';

describe('common application exceptions', () => {
  it('carries stable code and status for business failures', () => {
    const error = new BusinessException(
      'STOCK_POLICY_PENDING',
      'Stock policy is not configured',
    );
    expect(error.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'STOCK_POLICY_PENDING',
      message: 'Stock policy is not configured',
    });
  });

  it('provides not found, conflict, and detailed application errors', () => {
    expect(new ResourceNotFoundException('Material').getStatus()).toBe(
      HttpStatus.NOT_FOUND,
    );
    expect(
      new ConflictException('DUPLICATE_SOURCE', 'Already posted').getStatus(),
    ).toBe(HttpStatus.CONFLICT);
    expect(
      new AppException(400, 'INVALID', 'Invalid', [
        { field: 'id', messages: ['required'] },
      ]).getResponse(),
    ).toEqual({
      statusCode: 400,
      code: 'INVALID',
      message: 'Invalid',
      details: [{ field: 'id', messages: ['required'] }],
    });
  });
});
