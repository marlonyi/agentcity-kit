import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

/** A minimal OpenID Connect provider for tests: discovery, authorize (auto-approves), token (RS256), JWKS. */
export type FakeUser = { sub: string; email: string; name: string; emailVerified?: boolean; omitVerified?: boolean };
export type FakeOidc = { issuer: string; clientId: string; clientSecret: string; next: FakeUser; close(): Promise<void> };

export async function startFakeOidc(): Promise<FakeOidc> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { user: FakeUser; nonce: string; challenge: string; redirect: string }>();
  const state: FakeOidc = {
    issuer: '', clientId: 'agentcity-test', clientSecret: 'test-secret',
    next: { sub: 'u-ana', email: 'ana@example.com', name: 'Ana López' },
    close: async () => undefined,
  };

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', state.issuer);
    const json = (code: number, o: unknown): void => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (url.pathname === '/.well-known/openid-configuration') {
      return json(200, {
        issuer: state.issuer, authorization_endpoint: `${state.issuer}/authorize`, token_endpoint: `${state.issuer}/token`,
        jwks_uri: `${state.issuer}/jwks`, response_types_supported: ['code'], subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'], scopes_supported: ['openid', 'email', 'profile'],
      });
    }
    if (url.pathname === '/jwks') return json(200, { keys: [jwk] });
    if (url.pathname === '/authorize') {
      const code = randomBytes(12).toString('base64url');
      const redirect = url.searchParams.get('redirect_uri') ?? '';
      codes.set(code, { user: { ...state.next }, nonce: url.searchParams.get('nonce') ?? '', challenge: url.searchParams.get('code_challenge') ?? '', redirect });
      const to = new URL(redirect);
      to.searchParams.set('code', code);
      to.searchParams.set('state', url.searchParams.get('state') ?? '');
      res.writeHead(302, { location: to.href });
      return res.end();
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        void (async () => {
          const f = new URLSearchParams(body);
          const c = codes.get(f.get('code') ?? '');
          codes.delete(f.get('code') ?? '');
          const verifier = f.get('code_verifier') ?? '';
          const challenge = createHash('sha256').update(verifier).digest('base64url');
          if (!c || c.challenge !== challenge || c.redirect !== f.get('redirect_uri')) return json(400, { error: 'invalid_grant' });
          const now = Math.floor(Date.now() / 1000);
          const idToken = await new SignJWT({
            nonce: c.nonce, email: c.user.email, name: c.user.name,
            ...(c.user.omitVerified ? {} : { email_verified: c.user.emailVerified ?? true }),
          }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(state.issuer).setSubject(c.user.sub)
            .setAudience(state.clientId).setIssuedAt(now).setExpirationTime(now + 300).sign(privateKey);
          json(200, { access_token: randomBytes(16).toString('hex'), token_type: 'Bearer', expires_in: 300, id_token: idToken });
        })();
      });
      return;
    }
    json(404, { error: 'not found' });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  state.issuer = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  state.close = () => new Promise<void>((r) => { srv.closeAllConnections(); srv.close(() => r()); });
  return state;
}
