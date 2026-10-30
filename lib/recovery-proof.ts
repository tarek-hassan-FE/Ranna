import { createHmac, timingSafeEqual } from "node:crypto";

export function recoveryProof(userId: string, sessionId: string, secret: string, now = Date.now()) {
  const payload=Buffer.from(JSON.stringify({scope:"recovery",userId,sessionId,expires:now+900000})).toString("base64url");
  return payload+"."+createHmac("sha256",secret).update("ranna-recovery-v1\0"+payload).digest("base64url");
}
export function validRecoveryProof(value: string, userId: string, sessionId: string, secret: string, now = Date.now()) {
  try {
    if(value.length>1024)return false;
    const [payload,signature,...extra]=value.split(".");
    const expected=createHmac("sha256",secret).update("ranna-recovery-v1\0"+payload).digest("base64url");
    if(extra.length||!signature||signature.length!==expected.length||!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))return false;
    const claims=JSON.parse(Buffer.from(payload,"base64url").toString());
    return claims.scope==="recovery"&&claims.userId===userId&&claims.sessionId===sessionId&&Number.isSafeInteger(claims.expires)&&claims.expires>now&&claims.expires<=now+900000;
  } catch { return false; }
}
export function recoverySessionId(accessToken: string) {
  try { const value=JSON.parse(Buffer.from(accessToken.split(".")[1],"base64url").toString()).session_id;return typeof value==="string"?value:""; } catch { return ""; }
}
