import { useState } from 'react';
import { Check, Copy, Flag } from 'lucide-react';

// Reveals a lab flag after a correct answer, in the same visual language as the task answer row
// (large mono field + lime action button). Flags follow the platform pattern QLX{...}.
export default function FlagBox({ flag }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(flag);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('انسخ العلم:', flag);
    }
  }
  return (<div className="flag-box" role="status">
    <span className="flag-label"><Flag size={16} aria-hidden /> العلم</span>
    <div className="flag-row">
      <bdi className="flag-code" dir="ltr">{flag}</bdi>
      <button type="button" className="btn flag-copy" onClick={copy} aria-live="polite">
        {copied ? <><Check size={16} aria-hidden /> تم النسخ</> : <><Copy size={16} aria-hidden /> نسخ</>}
      </button>
    </div>
    <small className="flag-note">انسخ العلم والصقه في خانة الإجابة بالمهمة ثم اضغط «تحقق» للحصول على النقاط.</small>
  </div>);
}
