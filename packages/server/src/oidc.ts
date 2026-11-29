import * as client from 'openid-client';

/**
 * SSO through OpenID Connect (authorization code + PKCE, state and nonce) with openid-client.
 * Works with any OIDC provider: Google Workspace, Okta, Microsoft Entra ID, Keycloak, Authentik...
 */
export type OidcOptions = {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  /** Absolute callback URL registered at the provider: <publicUrl>/auth/callback */
  redirectUri: string;
  /** Tests only: allow an http:// issuer (a local fake provider). Never set in production. */
  allowInsecureIssuer?: boolean;
};
export type OidcIdentity = { sub: string; email: string; emailVerified: boolean; name: string };
export type Oidc = {
  start(): Promise<{ url: string; state: string; verifier: string; nonce: string }>;
  finish(callbackUrl: URL, expected: { state: string; verifier: string; nonce: string }): Promise<OidcIdentity>;
};

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

export async function createOidc(o: OidcOptions): Promise<Oidc> {
  if (o.allowInsecureIssuer && !LOOPBACK.includes(new URL(o.issuer).hostname)) {
    throw new Error('allowInsecureIssuer is only for a local test provider (localhost)');
  }
  const config = await client.discovery(
    new URL(o.issuer), o.clientId, o.clientSecret,
    undefined,
    o.allowInsecureIssuer ? { execute: [client.allowInsecureRequests] } : undefined,
  );
  return {
    async start() {
      const verifier = client.randomPKCECodeVerifier();
      const state = client.randomState();
      const nonce = client.randomNonce();
      const url = client.buildAuthorizationUrl(config, {
        redirect_uri: o.redirectUri,
        scope: 'openid email profile',
        code_challenge: await client.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
      });
      return { url: url.href, state, verifier, nonce };
    },
    async finish(callbackUrl, expected) {
      const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
        pkceCodeVerifier: expected.verifier, expectedState: expected.state, expectedNonce: expected.nonce,
      });
      const c = tokens.claims();
      if (!c?.sub) throw new Error('the provider returned no subject');
      const email = typeof c.email === 'string' ? c.email.toLowerCase() : '';
      if (!email) throw new Error('the provider returned no e-mail (scope "email" is required)');
      const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 80) : email;
      // the issuer is part of the identity: the same `sub` at another provider is another person
      // a missing email_verified claim is NOT a verified e-mail
      return { sub: `${c.iss}|${c.sub}`, email, emailVerified: c.email_verified === true, name };
    },
  };
}
