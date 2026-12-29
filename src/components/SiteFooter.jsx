import { Link } from 'react-router-dom';
import { Mail, Sprout } from 'lucide-react';
import brandLogo from '../assets/logo.png';

const MAIL = 'samehmimo987@gmail.com';
const mail = (subject) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}`;

// Multi-column footer for the public intro page (TryHackMe-style): brand blurb + five link columns.
const COLS = [
  {
    title: 'التعلّم',
    links: [['خريطة التعلم', '/learn'], ['المسارات', '/paths'], ['الغرف التفاعلية', '/learn?tab=rooms'], ['الموديولات', '/learn?tab=modules']],
  },
  {
    title: 'المصادر',
    links: [['المتصدرون', '/leaderboard'], ['تحقق من شهادة', '/verify'], ['لوحتي', '/dashboard'], ['الرئيسية', '/']],
  },
  {
    title: 'الخصوصية',
    links: [['سياسة الخصوصية', '/privacy'], ['مصادر الصور وحقوقها', '/privacy'], ['حسابي وبياناتي', '/dashboard']],
  },
  {
    title: 'قانوني',
    links: [['شروط الاستخدام', '/privacy'], ['الإبلاغ عن محتوى', mail('الإبلاغ عن محتوى في QestoLabX')], ['حذف الحساب والبيانات', mail('طلب حذف الحساب والبيانات')]],
  },
  {
    title: 'تواصل معنا',
    links: [['البريد الإلكتروني', `mailto:${MAIL}`], ['اقتراح أو ملاحظة', mail('اقتراح أو ملاحظة على QestoLabX')], ['مساهمة أو تعاون', mail('مساهمة أو تعاون مع QestoLabX')]],
  },
];

export default function SiteFooter() {
  const year = new Date().getFullYear();
  return (<footer className="home-footer bleed">
    <div className="wrap home-footer-grid">
      <div className="home-footer-brand">
        <Link to="/" className="brand" aria-label="QestoLabX — الرئيسية">
          <span className="logo"><img src={brandLogo} alt="" width="36" height="36" /></span>
          <span><bdi>Qesto</bdi><small><bdi>LabX</bdi></small></span>
        </Link>
        <p>منصة عربية تفاعلية لتعلّم الزراعة والهندسة الزراعية بالممارسة — مسارات ومختبرات ومهام عملية من الحقل إلى المختبر.</p>
        <a className="home-footer-mail" href={`mailto:${MAIL}`}><Mail size={16} aria-hidden /><bdi>{MAIL}</bdi></a>
      </div>
      {COLS.map((col) => (
        <nav key={col.title} className="home-footer-col" aria-label={col.title}>
          <h3>{col.title}</h3>
          {col.links.map(([label, href]) => (href.startsWith('mailto:')
            ? <a key={label} href={href}>{label}</a>
            : <Link key={label} to={href}>{label}</Link>))}
        </nav>
      ))}
    </div>
    <div className="wrap home-footer-bottom">
      <p>© <bdi>{year}</bdi> QestoLabX. جميع الحقوق محفوظة.</p>
      <p><Sprout size={14} aria-hidden /> تعلّم الزراعة بالممارسة.</p>
    </div>
  </footer>);
}
