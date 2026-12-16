import { useState } from 'react';
import { Check, Copy, Linkedin, Share2 } from 'lucide-react';
import { linkedInAddUrl, linkedInShareUrl, verifyUrl } from '../lib/linkedin';
// cert: { code, path_name, issued_at }. Only for valid (not revoked) certificates.
export default function LinkedInButtons({ cert, compact = false, showAdd = true }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(verifyUrl(cert.code)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('انسخ رابط التحقق', verifyUrl(cert.code)); }
  }
  return (<div className={`li-box no-print ${compact ? 'compact' : ''}`}>
    {showAdd && <a className="btn li" href={linkedInAddUrl(cert)} target="_blank" rel="noopener noreferrer"><Linkedin size={18} aria-hidden /> أضف إلى LinkedIn</a>}
    <a className={`btn ${showAdd ? 'ghost' : 'li'}`} href={linkedInShareUrl(cert)} target="_blank" rel="noopener noreferrer"><Share2 size={16} aria-hidden /> شارك على LinkedIn</a>
    <button type="button" className="btn ghost" onClick={copy} aria-live="polite">{copied ? <><Check size={16} aria-hidden /> تم النسخ</> : <><Copy size={16} aria-hidden /> نسخ رابط التحقق</>}</button>
  </div>);
}
