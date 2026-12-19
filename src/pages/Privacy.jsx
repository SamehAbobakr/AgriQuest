const MAIL = 'samehmimo987@gmail.com';

export default function Privacy() {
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

      <h2>مصادر الصور</h2>
      <p>صور المانجو ومصنع العصائر من ويكيميديا كومنز: <bdi>Bhaskaranaidu</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Aathavan jaffna</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Jessephu</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>IPPA photographer</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Yahuzaishat</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Thomas Fehring</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Ctechmarketing</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Li7618u</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Nikitha Jotheswari</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>USAID in Africa</bdi> (ملكية عامة). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
      <p>صورة محطة معالجة المانجو ضمن سلسلة قيمة المانجو في مالي من ويكيميديا كومنز — <b>مصدر الصورة:</b> <bdi>USAID in Africa</bdi> (ملكية عامة).</p>
      <p>صور غرفة هندسة نظم المياه والري من ويكيميديا كومنز: <bdi>MIR ABU KALAM</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>ABHIJEET</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Spiritualfade</bdi> (ملكية عامة)، و<bdi>Deccantrap</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>KishanMalaviyaatCHETAK ELECTRICALS</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Mar11</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Le plombier du désert</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Vraj Acharya, WELL Labs</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Abhay iari</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>abhiriksh</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Gordon Brown</bdi> (<bdi>CC BY-SA 2.0</bdi>)، و<bdi>Cvstr</bdi> (<bdi>CC BY 4.0</bdi>)، و<bdi>Benazir Kachchhi</bdi> (ملكية عامة)، و<bdi>Oregon Department of Transportation</bdi> (<bdi>CC BY 2.0</bdi>)، و<bdi>Mtpanchal</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Random Guy of the Century</bdi> (<bdi>CC BY-SA 3.0</bdi>)، و<bdi>Chris Heaton</bdi> (<bdi>CC BY-SA 2.0</bdi>)، و<bdi>Garry Knight</bdi> (<bdi>CC BY 2.0</bdi>)، و<bdi>Francis Helminski</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Narek75</bdi> (<bdi>CC BY-SA 4.0</bdi>)، و<bdi>Bryghtknyght</bdi> (<bdi>CC BY 3.0</bdi>)، و<bdi>Acroterion</bdi> (<bdi>CC BY-SA 4.0</bdi>). التفاصيل الكاملة في <bdi>public/labs/CREDITS.md</bdi>.</p>
    </article>
  );
}
