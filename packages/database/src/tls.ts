/**
 * TLS for the database connection. Providers with a publicly trusted certificate (Neon, Render,
 * most hosts) need nothing here. Supabase signs its servers with its own CA, which no system
 * trusts by default: node-postgres then refuses the connection, and the usual work-around turns
 * certificate checks off. FAITH carries Supabase's published root CA instead and checks the
 * server against it, host name included.
 *
 * DATABASE_SSL overrides the choice: `verify` (system CAs), `supabase`, `no-verify` (encrypted
 * but unchecked: only for a provider whose CA is unknown) or `off` (a database on this machine).
 */
import type { ConnectionOptions } from 'node:tls';

/** Supabase Root 2021 CA, valid until April 2031 (supabase-downloads/prod/ssl/prod-ca-2021.crt). */
export const SUPABASE_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

const SUPABASE_HOST = /(^|\.)supabase\.(co|com)$/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/i;

export type PoolTarget = { connectionString: string; ssl?: ConnectionOptions | false };

/** The connection string and TLS settings node-postgres should use for this database. */
export function poolTarget(connectionString: string, mode = process.env.DATABASE_SSL): PoolTarget {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return { connectionString };
  }
  const chosen = (mode ?? '').trim().toLowerCase() || (SUPABASE_HOST.test(url.hostname) ? 'supabase' : '');
  if (!chosen) return { connectionString };
  // node-postgres lets the URL's own sslmode override the settings below, so it goes.
  for (const p of ['sslmode', 'sslaccept', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(p);
  const plain = url.toString();
  if (chosen === 'off' || LOCAL_HOST.test(url.hostname)) return { connectionString: plain, ssl: false };
  if (chosen === 'no-verify') return { connectionString: plain, ssl: { rejectUnauthorized: false } };
  if (chosen === 'supabase') return { connectionString: plain, ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true, servername: url.hostname } };
  return { connectionString: plain, ssl: { rejectUnauthorized: true, servername: url.hostname } };
}
