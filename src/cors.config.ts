/**
 * Build the CORS origin allowlist for the current environment.
 * Excludes local development origins in production to prevent untrusted local access.
 */
export function getAllowedOrigins(): string[] {
  const isProduction = process.env.NODE_ENV === 'production';

  const envOrigins = [
    ...(process.env.ALLOWED_ORIGINS?.split(',') ?? []),
    process.env.FRONTEND_URL ?? '',
  ]
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => {
      if (!origin || origin === '*' || origin === 'null') {
        return false;
      }
      if (isProduction) {
        return !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      }
      return true;
    });

  const defaultOrigins = isProduction
    ? ['https://ithelpdesk.slt.com.lk']
    : [
        'http://localhost:3000',
        'http://localhost:5173',
        'https://localhost:3000',
        'https://localhost:5173',
      ];

  return Array.from(new Set([...defaultOrigins, ...envOrigins]));
}
