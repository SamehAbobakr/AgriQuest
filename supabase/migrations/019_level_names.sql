-- يشيل «الأساسيات 1/2» من أسماء المسارات والمجموعات فتبقى «المستوى الأول» / «المستوى الثاني». آمن للتنفيذ أكثر من مرة.
update paths set name_ar = trim(regexp_replace(regexp_replace(name_ar, '\s*[—–-]\s*الأساسيات\s*\d+', '', 'g'), 'الأساسيات\s*\d+\s*[—–-]\s*', '', 'g')) where name_ar ~ 'الأساسيات\s*\d';
update specializations set name_ar = trim(regexp_replace(regexp_replace(name_ar, '\s*[—–-]\s*الأساسيات\s*\d+', '', 'g'), 'الأساسيات\s*\d+\s*[—–-]\s*', '', 'g')) where name_ar ~ 'الأساسيات\s*\d';
