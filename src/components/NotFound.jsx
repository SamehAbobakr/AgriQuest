import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import brandLogo from '../assets/logo.png';

export default function NotFound({ title = 'الصفحة دي مش موجودة', text = 'ممكن الرابط اتغير أو الصفحة اتشالت، لكن لسه فيه كتير تتعلمه معانا.' }) {
  return (<section className="nf" role="alert">
    <div className="nf-code" aria-hidden dir="ltr"><span>4</span><i><img src={brandLogo} alt="" width="84" height="84" /></i><span>4</span></div>
    <p className="nf-eye" dir="ltr">404 · PAGE NOT FOUND</p>
    <h1>{title}</h1>
    <p className="nf-text">{text}</p>
    <Link className="btn" to="/"><Home size={18} aria-hidden /> ارجع للرئيسية</Link>
    <p className="nf-more">أو كمّل رحلتك مع <Link to="/paths">المسارات</Link><Link to="/learn">الغرف</Link></p>
  </section>);
}
