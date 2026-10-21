import crypto from "node:crypto";
import * as oidc from "openid-client";
import { pool } from "@workspace/db";
import { hashToken, transaction } from "./auth";
import { issueManagerSetupToken } from "./manager-setup";

export const FLOW_COOKIE = "manager_verification";
export const SETUP_COOKIE = "manager_setup";
export const flowCookieOptions = { secure: true, httpOnly: true, sameSite: "lax" as const, path: "/api/auth/setup/replit" };
export const setupCookieOptions = { secure: true, httpOnly: true, sameSite: "strict" as const, path: "/api/auth" };
export const FLOW_TTL = 10 * 60 * 1000;
export const SETUP_TTL = 60 * 60 * 1000;
export const opaqueToken = (value: unknown): string | undefined =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;

export interface VerificationFlow {
  kind: "manager_setup_verification";
  state: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
}
export interface SetupProvider {
  authorize(flow: VerificationFlow): Promise<URL>;
  verify(url: URL, flow: VerificationFlow): Promise<string>;
}
let configuration: oidc.Configuration | undefined;
async function config() {
  if (!process.env.REPL_ID) throw new Error("Verification unavailable");
  return configuration ??= await oidc.discovery(new URL("https://replit.com/oidc"), process.env.REPL_ID);
}
export const replitSetupProvider: SetupProvider = {
  async authorize(flow) {
    return oidc.buildAuthorizationUrl(await config(), {
      redirect_uri: flow.redirectUri, scope: "openid", response_type: "code",
      state: flow.state, nonce: flow.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: "S256",
    });
  },
  async verify(url, flow) {
    const tokens = await oidc.authorizationCodeGrant(await config(), url, {
      pkceCodeVerifier: flow.verifier, expectedState: flow.state,
      expectedNonce: flow.nonce, idTokenExpected: true,
    });
    const subject = tokens.claims()?.sub;
    if (typeof subject !== "string" || !subject) throw new Error("Verification failed");
    return subject;
  },
};

export const verificationStore = {
  async save(sid: string, flow: VerificationFlow) {
    await pool.query("INSERT INTO sessions(sid,sess,expire) VALUES($1,$2,$3)",
      [hashToken(sid), JSON.stringify(flow), new Date(Date.now() + FLOW_TTL)]);
  },
  async consume(sid: string): Promise<VerificationFlow | undefined> {
    // Atomic delete, committed before exchange: even a failed callback cannot retry.
    const { rows } = await pool.query(`DELETE FROM sessions WHERE sid=$1
      AND sess->>'kind'='manager_setup_verification' RETURNING sess,expire`, [hashToken(sid)]);
    const row = rows[0];
    if (!row || new Date(row.expire).getTime() <= Date.now()) return undefined;
    return row.sess;
  },
  async issue(subject: string, cooperativeId: number) {
    return transaction(async c => {
      await c.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      // Exact provider subject only. Never create or resolve identities by email.
      return issueManagerSetupToken(c, {
        userId: subject, cooperativeId, operatorName: "Verified Replit identity",
        reason: "one-time manager self-verification",
      });
    });
  },
};

export function createManagerVerification(provider: SetupProvider = replitSetupProvider, store = verificationStore) {
  return {
    async begin(redirectUri: string) {
      const random = () => crypto.randomBytes(32).toString("base64url");
      const sid = random();
      const flow: VerificationFlow = {
        kind: "manager_setup_verification", state: random(), nonce: random(),
        verifier: random(), redirectUri,
      };
      const url = await provider.authorize(flow);
      await store.save(sid, flow);
      return { sid, url };
    },
    async finish(sid: string | undefined, query: string, cooperativeId: number) {
      if (!sid) throw new Error("Verification failed");
      const flow = await store.consume(sid);
      if (!flow) throw new Error("Verification failed");
      const url = new URL(flow.redirectUri);
      url.search = query;
      if (url.searchParams.getAll("state").length !== 1 || url.searchParams.get("state") !== flow.state) {
        throw new Error("Verification failed");
      }
      const subject = await provider.verify(url, flow);
      return store.issue(subject, cooperativeId);
    },
  };
}
