-- 074: دعم الغرف المستقلة تحت المجال (مثل الهندسة الزراعية) بدون ربطها بمسار معين.
-- إضافة عمود domain_id اختياري على جدول rooms، وآمن للإعادة (idempotent).
-- لا يغيّر أي غرفة أو مسار أو تقدم موجود حاليًا.

alter table rooms
  add column if not exists domain_id uuid references domains(id) on delete set null;

create index if not exists rooms_domain_id_idx
  on rooms(domain_id)
  where domain_id is not null;

-- ربط عرض الغرف بتحديث الوصف فقط كمرجع؛ الغرف المستقلة هي التي يكون فيها path_id IS NULL و module_id IS NULL.
comment on column rooms.domain_id is
  'المجال الرئيسي للغرفة (مفيد خاصة للغرف المستقلة غير المرتبطة بمسار أو موديول).';
