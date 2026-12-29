import { bareImage, imageHeight, withHeight } from '../../lib/imageSize';

// شريط التحكم في ارتفاع صورة واحدة من لوحة الإدارة.
export default function ImageHeight({ url, onChange }) {
  const h = imageHeight(url);
  return (<div className="img-h">
    <img src={bareImage(url)} alt="" />
    <label>الارتفاع: <b>{h ? `${h}px` : 'تلقائي'}</b>
      <input type="range" min="60" max="900" step="10" value={h || 400} onChange={(e) => onChange(withHeight(url, Number(e.target.value)))} />
    </label>
    <button type="button" className="re-btn" disabled={!h} onClick={() => onChange(withHeight(url, 0))}>تلقائي</button>
  </div>);
}
