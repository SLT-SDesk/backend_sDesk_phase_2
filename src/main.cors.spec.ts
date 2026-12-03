import { getAllowedOrigins } from './cors.config';

describe('getAllowedOrigins', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ALLOWED_ORIGINS;
    delete process.env.FRONTEND_URL;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('allows only production origins when NODE_ENV is production', () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.ALLOWED_ORIGINS =
      'https://ithelpdesk.slt.com.lk/, *, null, http://127.0.0.1:5173';

    const origins = getAllowedOrigins();

    expect(origins).toEqual(['https://ithelpdesk.slt.com.lk']);
    expect(origins).not.toContain('https://sdesk-frontend.vercel.app');
    expect(origins).not.toContain('https://dpdlab1.slt.lk');
    expect(origins).not.toContain('http://localhost:3000');
  });

  it('includes additional trusted non-local origins in production when configured', () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOWED_ORIGINS = 'https://portal.slt.com.lk';

    const origins = getAllowedOrigins();

    expect(origins).toEqual([
      'https://ithelpdesk.slt.com.lk',
      'https://portal.slt.com.lk',
    ]);
  });

  it('includes local development origins when NODE_ENV is not production', () => {
    process.env.NODE_ENV = 'development';
    process.env.FRONTEND_URL = 'http://localhost:3000';

    const origins = getAllowedOrigins();

    expect(origins).toContain('http://localhost:3000');
    expect(origins).toContain('http://localhost:5173');
    expect(origins).toContain('https://localhost:3000');
    expect(origins).toContain('https://localhost:5173');
  });
});
