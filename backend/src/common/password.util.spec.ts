import { hashPassword, verifyPassword } from './password.util';

describe('password.util (Argon2id)', () => {
  it('băm và xác thực đúng mật khẩu', async () => {
    const hash = await hashPassword('Password123');
    expect(hash).not.toContain('Password123');
    await expect(verifyPassword(hash, 'Password123')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'SaiMatKhau')).resolves.toBe(false);
  }, 15000);
});
