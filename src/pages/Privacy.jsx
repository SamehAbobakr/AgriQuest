import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { groupCredits } from '../lib/imageCredit';

// أصحاب الصور المذكورون يدويا في الفقرات أدناه؛ أي مصدر جديد في المحتوى يُضاف تلقائيا من image_credits().
const KNOWN = ['Bhaskaranaidu', 'Aathavan jaffna', 'Jessephu', 'IPPA photographer', 'Yahuzaishat', 'Thomas Fehring', 'Ctechmarketing', 'Li7618u',
  'Nikitha Jotheswari', 'MIR ABU KALAM', 'ABHIJEET', 'Spiritualfade', 'Deccantrap', 'KishanMalaviyaatCHETAK ELECTRICALS', 'Mar11',
  'Le plombier du désert', 'Acroterion', 'MarkusHagenlocher', 'Tommi Nummelin', 'Flickr', 'Wikimedia', 'USAID in Africa'];

const MAIL = 'samehmimo987@gmail.com';

const WORKSHOP_CREDITS = [
  ['إصلاح إطار جرار في ورشة زراعية', 'Shixart1985', 'CC BY 2.0', 'Worker_repairing_a_large_tractor_tire_in_a_farm_workshop_during_the_afternoon.jpg', 'https://creativecommons.org/licenses/by/2.0/'],
  ['أسلاك في ورشة', 'Shixart1985', 'CC BY 2.0', 'Close_view_of_tangled_wires_in_an_electrical_setup_at_a_workshop.jpg', 'https://creativecommons.org/licenses/by/2.0/'],
  ['شرر أثناء الجلخ', 'Rustedstrings', 'CC BY 3.0', 'Sparks_from_a_Grinder.jpg', 'https://creativecommons.org/licenses/by/3.0/'],
  ['نظارات واقية أثناء العمل', 'Marjory Collins', 'Public domain', 'Safety_goggles_and_masks_are_worn_by_workers_on_operations8d18009v.jpg', null],
  ['معدات الوقاية الشخصية', 'Atlantic Training LLC', 'CC BY-SA 3.0', 'Occupational_Safety_Equipment.jpg', 'https://creativecommons.org/licenses/by-sa/3.0/'],
];

export default function Privacy() {
  const [extra, setExtra] = useState([]);
  useEffect(() => {
    let alive = true;
    if (window.location.hash === '#image-sources') document.getElementById('image-sources')?.scrollIntoView?.();
    Promise.resolve(supabase.rpc('image_credits')).then(({ data, error }) => { if (alive && !error) setExtra(groupCredits(data, KNOWN)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return (
    <article className="card" style={{ maxWidth: 720, margin: '32px auto', lineHeight: 1.9 }}>
      <h1>سياسة الخصوصية</h1>
      <p className="muted">آخر تحديث: 19 ديسمبر 2026</p>

      <h2>البيانات التي نجمعها</h2>
      <p>عند التسجيل نحفظ بريدك الإلكتروني واسمك واسم المستخدم. إذا دخلت بحساب Google نستلم منه اسمك وبريدك وبيانات ملفك الأساسية، ولا نطلع على كلمة مرورك.</p>
      <p>ونحفظ أيضا ما تضيفه بنفسك (الصورة والروابط)، وتقدمك في الغرف ونقاطك وشاراتك وشهاداتك ومن تتابعهم، ومنطقتك الزمنية لحساب أيام نشاطك.</p>

      <h2>ما يظهر للآخرين</h2>
      <p>صورتك واسمك واسم المستخدم وروابطك ومستواك ونقاطك وقوائم المتابعة ظاهرة لأي زائر للموقع. وشهادتك يراها من لديه رابط التحقق أو رقمها. لا نعرض بريدك الإلكتروني للآخرين.</p>

      <h2>الاستخدام والتخزين</h2>
      <p>نستخدم بياناتك لتشغيل المنصة فقط، ولا نبيعها ولا نعرض إعلانات. تحفظ البيانات لدى Supabase، وتحفظ الصور لدى Cloudflare. ويحفظ متصفحك بيانات الدخول حتى تبقى مسجلا.</p>

      <h2>التعديل والحذف</h2>
      <p>يمكنك تعديل صورتك وروابطك من «لوحتي». ولحذف حسابك أو صورك وبياناتك راسلنا على <a href={`mailto:${MAIL}`}>{MAIL}</a>.</p>

      <h2 id="image-sources">مصادر الصور</h2>
      <p>صور غرفة السلامة والتعرف على الورشة من ويكيميديا كومنز. صُغّرت الصور وحُوّلت إلى WebP. الصور المرخصة بالمشاركة بالمثل تظل خاضعة لترخيصها.</p>
      <ul>{WORKSHOP_CREDITS.map(([title, author, license, file, url]) => <li key={file}>
        <a href={`https://commons.wikimedia.org/wiki/File:${file}`}>{title}</a> — <bdi>{author}</bdi>، {url ? <a href={url}><bdi>{license}</bdi></a> : 'ملكية عامة'}.
      </li>)}</ul>
      <p>صور المانجو ومصنع العصائر من ويكيميديا كومنز: <bdi>Bhaskaranaidu</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Aathavan jaffna</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Jessephu</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>IPPA photographer</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Yahuzaishat</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Thomas Fehring</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Ctechmarketing</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Li7618u</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Nikitha Jotheswari</bdi> (<bdi>CC BY-SA 4.0</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صور غرفة هندسة نظم المياه والري من ويكيميديا كومنز: <bdi>MIR ABU KALAM</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>ABHIJEET</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Spiritualfade</bdi> (ملكية عامة)، و<bdi>Deccantrap</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>KishanMalaviyaatCHETAK ELECTRICALS</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Mar11</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Le plombier du désert</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Acroterion</bdi> (<bdi>CC BY-SA 4.0</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صور غرفة الجرار والمحرك من ويكيميديا كومنز: <bdi>Acroterion</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>MarkusHagenlocher</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Tommi Nummelin</bdi> (<bdi>CC BY-SA 3.0</bdi>)، وصور «قرص القابض» و«ناقل حركة Farmall F-20» و«Ford 8N» (<bdi>CC BY-SA</bdi>). ومن Flickr: «Kubota B2530» (<bdi>CC BY-ND</bdi>)، و«1968 John Deere 5020»، و«Fordson tractor engine»، و«Tractor ploughing potato field» (<bdi>CC BY</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      {extra.map((g) => (<p key={g.source}>صور أخرى في المحتوى من {g.source}: {g.items.map((x, i) => (<span key={x.author + x.license}>{i > 0 && '، '}<bdi>{x.author}</bdi>{x.license && <> (<bdi>{x.license}</bdi>)</>}{x.labels.length > 0 && <> — {x.labels.join('، ')}</>}</span>))}.</p>))}
    </article>
  );
}
