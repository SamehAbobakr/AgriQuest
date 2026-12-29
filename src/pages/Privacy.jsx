import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { groupCredits } from '../lib/imageCredit';

// أصحاب الصور المذكورون يدويا في الفقرات أدناه؛ أي مصدر جديد في المحتوى يُضاف تلقائيا من image_credits().
const KNOWN = ['Bhaskaranaidu', 'Aathavan jaffna', 'Jessephu', 'IPPA photographer', 'Yahuzaishat', 'Thomas Fehring', 'Ctechmarketing', 'Li7618u',
  'Nikitha Jotheswari', 'MIR ABU KALAM', 'ABHIJEET', 'Spiritualfade', 'Deccantrap', 'KishanMalaviyaatCHETAK ELECTRICALS', 'Mar11',
  'Le plombier du désert', 'Acroterion', 'MarkusHagenlocher', 'Tommi Nummelin', 'Flickr', 'Wikimedia', 'USAID in Africa',
  'Garett Mizunaka', 'Dana60Cummins', 'Panoha', 'Ilya Plekhanov', 'Dvortygirl', 'Ivan Radic', 'Zafar24', 'Kat1100',
  'Diego Torres Silvestre', 'Johann H. Addicks'];

const MAIL = 'samehmimo987@gmail.com';

export default function Privacy() {
  const [extra, setExtra] = useState([]);
  useEffect(() => {
    let alive = true;
    Promise.resolve(supabase.rpc('image_credits')).then(({ data, error }) => { if (alive && !error) setExtra(groupCredits(data, KNOWN)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return (
    <article className="card" style={{ maxWidth: 720, margin: '32px auto', lineHeight: 1.9 }}>
      <h1>سياسة الخصوصية</h1>
      <p className="muted">آخر تحديث: 29 ديسمبر 2026</p>

      <h2>البيانات التي نجمعها</h2>
      <p>عند التسجيل نحفظ بريدك الإلكتروني واسمك واسم المستخدم. إذا دخلت بحساب Google نستلم منه اسمك وبريدك وبيانات ملفك الأساسية، ولا نطلع على كلمة مرورك.</p>
      <p>ونحفظ أيضا ما تضيفه بنفسك (الصورة والروابط)، وتقدمك في الغرف ونقاطك وشاراتك وشهاداتك ومن تتابعهم، ومنطقتك الزمنية لحساب أيام نشاطك.</p>

      <h2>ما يظهر للآخرين</h2>
      <p>صورتك واسمك واسم المستخدم وروابطك ومستواك ونقاطك وقوائم المتابعة ظاهرة لأي زائر للموقع. وشهادتك يراها من لديه رابط التحقق أو رقمها. لا نعرض بريدك الإلكتروني للآخرين.</p>

      <h2>الاستخدام والتخزين</h2>
      <p>نستخدم بياناتك لتشغيل المنصة فقط، ولا نبيعها ولا نعرض إعلانات. تحفظ البيانات لدى Supabase، وتحفظ الصور لدى Cloudflare. ويحفظ متصفحك بيانات الدخول حتى تبقى مسجلا.</p>
      <p>لتحسين المنصة وقياس مصادر الزيارات والحملات، نسجّل أحداث استخدام أساسية (مثل زيارة الصفحات، مصدر الحملة <bdi>UTM</bdi>، نوع الجهاز، وإكمال الغرف) دون بيع أي بيانات أو مشاركة بريدك الإلكتروني. وقد نستخدم أدوات قياس قياسية مثل <bdi>Google Analytics</bdi> أو <bdi>Meta Pixel</bdi> عند تفعيلها، مع احترام إعداد «عدم التتبع» في المتصفح.</p>

      <h2>التعديل والحذف</h2>
      <p>يمكنك تعديل صورتك وروابطك من «لوحتي». ولحذف حسابك أو صورك وبياناتك راسلنا على <a href={`mailto:${MAIL}`}>{MAIL}</a>.</p>

      <h2>مصادر الصور</h2>
      <p>صور المانجو ومصنع العصائر من ويكيميديا كومنز: <bdi>Bhaskaranaidu</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Aathavan jaffna</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Jessephu</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>IPPA photographer</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Yahuzaishat</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Thomas Fehring</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Ctechmarketing</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Li7618u</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Nikitha Jotheswari</bdi> (<bdi>CC BY-SA 4.0</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صور غرفة هندسة نظم المياه والري من ويكيميديا كومنز: <bdi>MIR ABU KALAM</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>ABHIJEET</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Spiritualfade</bdi> (ملكية عامة)، و<bdi>Deccantrap</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>KishanMalaviyaatCHETAK ELECTRICALS</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Mar11</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Le plombier du désert</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Acroterion</bdi> (<bdi>CC BY-SA 4.0</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صور غرفة الجرار والمحرك من ويكيميديا كومنز: <bdi>Acroterion</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>MarkusHagenlocher</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Tommi Nummelin</bdi> (<bdi>CC BY-SA 3.0</bdi>)، وصور «قرص القابض» و«ناقل حركة Farmall F-20» و«Ford 8N» (<bdi>CC BY-SA</bdi>). ومن Flickr: «Kubota B2530» (<bdi>CC BY-ND</bdi>)، و«1968 John Deere 5020»، و«Fordson tractor engine»، و«Tractor ploughing potato field» (<bdi>CC BY</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صور غرفة «أول يوم في ورشة صيانة الجرارات» (مكوّنات محرك الديزل، والفلاتر، والبطارية، والمشع) من ويكيميديا كومنز وفليكر بتراخيص مفتوحة: <bdi>Garett Mizunaka</bdi> (<bdi>CC0 1.0</bdi>)، و<bdi>Dana60Cummins</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Panoha</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Ilya Plekhanov</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Dvortygirl</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Ivan Radic</bdi> (<bdi>CC BY 2.0</bdi>)، و<bdi>Zafar24</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Kat1100</bdi> (<bdi>CC BY 3.0</bdi>)، و<bdi>Diego Torres Silvestre</bdi> (<bdi>CC BY 2.0</bdi>)، و<bdi>Johann H. Addicks</bdi> (<bdi>CC BY-SA 3.0</bdi>)، إضافة إلى صور المحرك والجرار المذكورة أعلاه. التفاصيل الكاملة في <a href="/labs/tractor-workshop-credits.html">صفحة مصادر صور الورشة</a> و<bdi>public/labs/CREDITS.md</bdi>.</p>
      {extra.map((g) => (<p key={g.source}>صور أخرى في المحتوى من {g.source}: {g.items.map((x, i) => (<span key={x.author + x.license}>{i > 0 && '، '}<bdi>{x.author}</bdi>{x.license && <> (<bdi>{x.license}</bdi>)</>}{x.labels.length > 0 && <> — {x.labels.join('، ')}</>}</span>))}.</p>))}
    </article>
  );
}
