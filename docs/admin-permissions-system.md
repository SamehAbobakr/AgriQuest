# تقرير فحص وبناء نظام إدارة المسؤولين والصلاحيات (QestoLabX)

## 1) الوضع الحالي قبل التعديل (نتائج الفحص)

- **المصادقة وربط الحساب بالملف الشخصي:** Supabase Auth (`auth.users`) مرتبط بجدول `profiles` عبر `profiles.id = auth.users.id`، ويتم إنشاء الصف تلقائياً عبر trigger `on_auth_user_created` → `handle_new_user()`.
- **دور المسؤول الحالي:** عمود واحد فقط `profiles.role` بقيمتين `learner` و `admin` (الافتراضي `learner`). لا توجد جداول أدوار أو صلاحيات تفصيلية أو تجاوزات فردية.
- **الدالة المركزية:** `is_admin()` (SECURITY DEFINER) تفحص `profiles.role = 'admin'` لـ `auth.uid()`، وتُستخدم في:
  - سياسات RLS باسم `admin_all` / `admin_*` على جداول المحتوى والإنجازات والإعدادات.
  - دوال RPC إدارية: `recalc_levels`، `recheck_badges`، `reset_all_progress`، `room_ratings_report`، `analytics_report`.
  - مسار رفع الوسائط `/api/upload` (Worker) يستدعي `rpc/is_admin` قبل الرفع لمجلدات المحتوى.
- **الواجهة:** `Protected` يحمي فقط تسجيل الدخول، ثم `Admin.jsx` يعرض كل الأقسام لأي `profiles.role === 'admin'` دون فحص صلاحية لكل قسم، والـ Sidebar يظهر رابط الإدارة بنفس الشرط. عمود `profiles.role` غير قابل للتعديل من العميل (منح UPDATE على `full_name`, `avatar_url`, `links` فقط)، لكن لا توجد طبقة صلاحيات أدق من "مسؤول/ليس مسؤول".
- **سجل التدقيق:** لا يوجد. بعض أوامر الإدارة الحساسة (تصفير التقدم، إعادة فحص الشارات) تنفذ مباشرة دون سجل منفصل.

## 2) نقاط الضعف الحرجة

1. **ثنائية الصلاحية:** أي `admin` يستطيع كل شيء: المستخدمين، المحتوى، التحليلات، الإعدادات، الشارات، الشهادات، تصفير تقدم الجميع.
2. **لا يوجد مالك منصة معرّف من الخادم:** لا يمكن التمييز بين المالك ومسؤول عادي، وأي مسؤول يمكنه تعديل مسؤول آخر أو إضافة مسؤولين دون قيود.
3. **لا حماية من تصعيد الصلاحيات:** لا توجد قاعدة تمنع مسؤولاً من منح نفسه/غيره صلاحيات لا يملكها، أو ترقيته إلى Super Admin/Owner.
4. **عدم قابلية التدقيق:** لا سجل عمليات إداري (من فعل ماذا، متى، على أي عنصر، قبل/بعد، نجاح/فشل).
5. **التحقق من الصلاحيات في الواجهة فقط (أو غيابه):** الوصول المباشر إلى `/admin/analytics` مثلاً متاح لأي `admin` ولو كان دوره محتوى فقط.
6. **ربط الوسائط بـ `is_admin()` فقط:** أي مسؤول يستطيع رفع الوسائط حتى بدون صلاحية وسائط.
7. **الأوامر الحساسة:** `reset_all_progress` و`recalc_levels` و`recheck_badges` تكتفي بفحص `is_admin()`.

## 3) البنية المقترحة (توسعة متوافقة مع الحالي)

نُبقي `profiles.role` و`is_admin()` للتوافق مع الكود الحالي والاختبارات، ونضيف فوقهما نظام RBAC كامل مبني على الخادم/قاعدة البيانات:

### جداول جديدة
| الجدول | الوظيفة |
|---|---|
| `platform_owner` | صف واحد فقط (id=true) يحدد `user_id` مالك المنصة. لا يوجد أي منح كتابة للعميل؛ يُضبط فقط عبر دالة bootstrap محمية أو SQL Editor. |
| `admin_permissions` | كتالوج الصلاحيات: الكود، المجموعة، الاسم/الوصف العربي، الإجراء، وعلامة `owner_only` لمجموعة إدارة المسؤولين. |
| `admin_roles` | الأدوار: `super_admin`, `content_manager`, `user_manager`, `analytics_manager`, `media_manager`, `support_admin`, `custom_admin` + أدوار مخصصة. |
| `admin_role_permissions` | صلاحيات كل دور (موروثة). |
| `admin_members` | عضوية المسؤولين: الدور، الحالة `active/suspended`، ملاحظات، من أضاف ومتى. |
| `admin_user_permission_overrides` | تجاوزات فردية: `allow` (إضافة) أو `deny` (استثناء). |
| `admin_audit_logs` | سجل تدقيق غير قابل للتعديل/الحذف (trigger يمنع UPDATE/DELETE)، يحتوي الفاعل، الإجراء، القسم، العنصر، قبل/بعد، النجاح/الفشل، الوقت. |

### نموذج الصلاحيات الفعّالة
`الصلاحيات الفعلية = (صلاحيات الدور ∪ تجاوزات allow) − تجاوزات deny`، مع:
- **المالك:** يملك كل الصلاحيات دائماً ولا يمكن استهدافه بأي RPC إداري (لا إيقاف/تعديل/إزالة/تغيير دور) ولا يمكن إنشاء مالك ثانٍ.
- **المدير الخارق:** صلاحيات يحددها المالك (البذرة: كل الصلاحيات غير الإدارية؛ مجموعة `admins.*` تبقى بيد المالك فقط).
- **المسؤول:** ما مُنح له صراحة فقط.
- **دالة `has_admin_permission(code)`:** تتحقق من الصلاحية الفعلية مع دعم `group.manage` كصلاحية شاملة للمجموعة، وتُستخدم في RLS وRPCs وWorker.
- **قاعدة التصعيد:** لا يمكن لغير المالك منح صلاحية لا يملكها، ولا منح أي صلاحية `admins.*` (للمالك فقط)، ولا تعديل دوره/صلاحياته بنفسه، ولا تعديل مسؤول يملك صلاحيات لا يملكها، ولا تعديل دور `super_admin` أو تعيينه لغير المالك.

### فرض الصلاحيات على مستوى القاعدة (RLS + Triggers + RPC)
- استبدال سياسات `admin_all` على جداول المحتوى بسياسات `select/insert/update/delete` مرتبطة بـ `has_content_action(action, area)` (مع دعم صلاحيات المنطقة مثل `content.rooms.manage`).
- Trigger `_admin_guard_publish()` على الجداول التي فيها `published` يمنع تغيير حالة النشر دون `content.publish` / `content.unpublish` (أو صلاحية إدارة المنطقة/المحتوى).
- تحديث سياسات: `badges`, `certificates`, `certificate_settings`, `score_ledger`, `room_ratings`, `room_feedback`, `analytics_events` بصلاحيات المجموعة المناسبة.
- تحديث RPCs الحالية لتفحص الصلاحية الدقيقة:
  - `recalc_levels` → `has_content_action('edit','levels')`
  - `recheck_badges` → `achievements.badges.manage`
  - `reset_all_progress` → `settings.reset_progress`
  - `room_ratings_report` → `has_content_action('view','rooms')`
  - `analytics_report` → `analytics.view`
- Worker رفع الملفات يفحص `rpc/has_admin_permission` بصلاحية `media.upload` (و`avatars` تبقى لأي مستخدم مسجل).
- إضافة RPCs إدارية ذرية (SECURITY DEFINER) تعيد `{ok:false, error}` عند الرفض وتكتب سجل تدقيق للنجاح والفشل:
  - `get_admin_context()`
  - `admin_management_overview()` (KPIs + قائمة المسؤولين + الأدوار + الكتالوج)
  - `admin_search_users(query)` (بحث في الحسابات المسجلة فعلياً فقط)
  - `admin_add_member`, `admin_update_member`, `admin_set_member_status`, `admin_remove_member`
  - `admin_save_role`, `admin_delete_role`
  - `admin_list_audit(...)`
  - `bootstrap_platform_owner(username)` (مرة واحدة فقط، لـ service_role/SQL Editor)

### التهيئة الآمنة لأول مالك
لا تُحدد هوية المالك في React أو localStorage أو JWT metadata. بعد تطبيق migration `082_admin_roles_permissions.sql` ينفذ المالك الأول (من SQL Editor أو service_role):

```sql
select bootstrap_platform_owner('YOUR_USERNAME');
```

أو بإدخال مباشر محمي في `platform_owner` من SQL Editor. الدالة ترفض العمل إذا كان هناك مالك مسبق، وتربط المالك بحساب `profiles` موجود (لا تنشئ مستخدمي Auth جدد)، وتضبط `profiles.role='admin'` وتنشئ عضويته. لا يوجد أي grant للعميل على جدول `platform_owner`.

### التوافق مع البيانات الحالية
- أي حساب `profiles.role='admin'` قديم بدون صف في `admin_members` يُعامل كمسؤول قديم بكامل الصلاحيات (legacy) لضمان عدم كسر الإنتاج أو الاختبارات الحالية، ويظهر في قائمة المسؤولين. إيقافه أو تحويله يتم عبر RPCs الجديدة.
- بعد التهيئة، يُنصح بإنشاء المالك ثم إضافة المسؤولين عبر واجهة «إدارة المسؤولين والصلاحيات» بدلاً من تعديل `profiles.role` يدوياً.

### ما سيتم تعديله من ملفات
- **جديد SQL:** `supabase/migrations/082_admin_roles_permissions.sql`.
- **جديد واجهة:** `src/pages/admin/Admins.jsx`, `src/components/admin/PermissionMatrix.jsx`, `src/lib/adminAccess.js`.
- **تعديلات:** `src/context/AuthContext.jsx` (جلب سياق الصلاحيات للمسؤولين وتحديثه)، `src/pages/admin/Admin.jsx` (تصفية/حماية الأقسام والتمرير)، `src/pages/admin/Crud.jsx` (إخفاء أزرار الإضافة/التعديل/الحذف/النشر عند غياب الصلاحية)، `functions/api/upload.js` (فحص `media.upload`), `src/styles.css` (تنسيقات RTL متجاوبة)، وتحديث/إضافة الاختبارات.

## 4) مجموعات الصلاحيات
- **المستخدمون:** `users.view/edit/suspend/reactivate/export/delete/manage`.
- **المحتوى التعليمي:** `content.view/create/edit/delete/publish/unpublish` + `content.rooms.manage`, `content.tasks.manage`, `content.paths.manage`, `content.levels.manage`, `content.manage`.
- **الملفات والوسائط:** `media.view/upload/delete/manage`.
- **التحليلات:** `analytics.view` + `analytics.overview.view`, `analytics.users.view`, `analytics.learning.view`, `analytics.tasks.view`, `analytics.content.view`, `analytics.engagement.view`, `analytics.marketing.view`, `analytics.export`, `analytics.manage`.
- **التحديات والإنجازات:** `achievements.view` + `achievements.badges.manage`, `achievements.certificates.manage`, `achievements.leaderboard.manage`, `achievements.manage`.
- **التواصل:** `communication.view` + `communication.announcements.manage`, `communication.notifications.send`, `communication.support.manage`, `communication.manage`.
- **إعدادات المنصة:** `settings.view/edit`, `settings.certificates.manage`, `settings.integrations.manage`, `settings.reset_progress`, `settings.manage`.
- **المسؤولون والصلاحيات (للمالك فقط):** `admins.view/create/edit/suspend/delete/roles.manage/audit.view/manage`.
