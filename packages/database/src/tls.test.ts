import { describe, expect, it } from 'vitest';
import { poolTarget, SUPABASE_ROOT_CA } from './tls';

const supabase = 'postgresql://postgres.ref:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require';

describe('database TLS', () => {
  it('checks Supabase servers against Supabase’s own root CA, host name included', () => {
    const t = poolTarget(supabase, undefined);
    expect(t.ssl).toEqual({ ca: SUPABASE_ROOT_CA, rejectUnauthorized: true, servername: 'aws-0-eu-central-1.pooler.supabase.com' });
    // The URL's sslmode would override those settings in node-postgres.
    expect(new URL(t.connectionString).searchParams.has('sslmode')).toBe(false);
    expect(SUPABASE_ROOT_CA).toMatch(/^-----BEGIN CERTIFICATE-----\n[\s\S]+\n-----END CERTIFICATE-----$/);
  });

  it('leaves every other database exactly as configured', () => {
    for (const url of ['postgresql://u:pw@dpg-abc-a/faith', 'postgresql://u:pw@ep-x.eu-central-1.aws.neon.tech/db?sslmode=require', 'postgresql://u:pw@localhost:54329/faith_dev']) {
      expect(poolTarget(url, undefined)).toEqual({ connectionString: url });
    }
  });

  it('follows DATABASE_SSL when it is set', () => {
    expect(poolTarget('postgresql://u:pw@db.example.com/db', 'no-verify').ssl).toEqual({ rejectUnauthorized: false });
    expect(poolTarget('postgresql://u:pw@db.example.com/db', 'verify').ssl).toEqual({ rejectUnauthorized: true, servername: 'db.example.com' });
    expect(poolTarget(supabase, 'off').ssl).toBe(false);
    expect(poolTarget('postgresql://u:pw@localhost/db', 'verify').ssl).toBe(false);
  });
});
