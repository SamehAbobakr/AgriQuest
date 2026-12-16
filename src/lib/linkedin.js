// LinkedIn helpers: "Add to profile" (Licenses & Certifications form pre-filled) and "Share" (post with the verify link).
// Optional: set VITE_LINKEDIN_ORG_ID (the numeric id of the AgriQuest company page) so the platform logo shows on the credential.
export const ORG_NAME = 'AgriQuest';
const ORG_ID = import.meta.env?.VITE_LINKEDIN_ORG_ID;
export const verifyUrl = (code) => `${window.location.origin}/verify/${encodeURIComponent(code)}`;
export function linkedInAddUrl(cert) {
  const d = new Date(cert.issued_at);
  const p = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: `إتمام مسار ${cert.path_name}`,
    ...(ORG_ID ? { organizationId: ORG_ID } : { organizationName: ORG_NAME }),
    issueYear: String(d.getFullYear()), issueMonth: String(d.getMonth() + 1),
    certUrl: verifyUrl(cert.code), certId: cert.code,
  });
  return `https://www.linkedin.com/profile/add?${p.toString()}`;
}
export const linkedInShareUrl = (cert) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verifyUrl(cert.code))}`;
