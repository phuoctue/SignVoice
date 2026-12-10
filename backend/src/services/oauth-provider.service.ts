import { OAuth2Client } from 'google-auth-library';
import { oauthConfig, OAuthProvider } from '../config/oauth';
import { AppError } from '../common/errors/AppError';

export interface ProviderIdentity { subject: string; email?: string; displayName: string }
type ProviderResponse = {error?: unknown; id_token?: unknown};
type Config = ReturnType<typeof oauthConfig>;
async function json(url: string, init: RequestInit = {}): Promise<ProviderResponse> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!response.ok) throw new Error('Provider refused request');
  const body = await response.json() as ProviderResponse;
  if (!body || typeof body !== 'object' || body.error) throw new Error('Invalid provider response');
  return body;
}
function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
// Exported only to allow tests to replace external cryptographic/network boundaries.
export const googleVerifier = new OAuth2Client();
export async function verifyGoogleIdentity(idToken: string, clientId: string, nonce: string): Promise<ProviderIdentity> {
  try {
    const ticket = await googleVerifier.verifyIdToken({idToken, audience: clientId});
    const p = ticket.getPayload();
    if (!p || p.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(p.iss) ||
        !Number.isFinite(p.exp) || p.exp <= Date.now()/1000 || typeof p.sub !== 'string' || !p.sub || p.sub.length > 255 ||
        (p as typeof p & {nonce?: string}).nonce !== nonce || p.email_verified !== true || !validEmail(p.email)) throw new Error('Invalid identity');
    return {subject:p.sub,email:p.email.toLowerCase(),displayName:typeof p.name === 'string' ? p.name : 'Google User'};
  } catch {
    throw new AppError('Không xác minh được tài khoản Google. Vui lòng thử lại.',401,'OAUTH_IDENTITY_INVALID');
  }
}
export async function exchangeIdentity(_provider: OAuthProvider, config: Config, code: string,
  nonce: string, verifier: string): Promise<ProviderIdentity> {
  try {
    const token = await json('https://oauth2.googleapis.com/token', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret,
        redirect_uri: config.callback, grant_type: 'authorization_code', code_verifier: verifier }) });
    if (typeof token.id_token !== 'string') throw new Error('Missing ID token');
    return await verifyGoogleIdentity(token.id_token, config.clientId, nonce);
  } catch {
    // Never expose provider responses, codes, tokens or secrets through application errors/logging.
    throw new AppError('Không xác minh được danh tính OAuth. Vui lòng đăng nhập lại.', 401, 'OAUTH_IDENTITY_INVALID');
  }
}
