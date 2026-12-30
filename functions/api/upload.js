
// QestoLabX - R2 Upload Handler
// Compatible with the existing Worker dispatcher.

const TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
};

const CACHE_CONTROL = "public, max-age=31536000, immutable";
const FOLDERS = ["covers", "tasks", "misc"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

export async function onRequestPost({ request, env }) {
  try {
    // 1. Check runtime configuration
    const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, "");
    const supabaseKey = env.SUPABASE_ANON_KEY;
    const publicUrl = env.R2_PUBLIC_URL?.replace(/\/+$/, "");

    const missing = [
      !supabaseUrl && "SUPABASE_URL",
      !supabaseKey && "SUPABASE_ANON_KEY",
      !publicUrl && "R2_PUBLIC_URL",
      !env.MEDIA && "MEDIA",
    ].filter(Boolean);

    if (missing.length) {
      return json({
        error: `إعدادات خدمة رفع الملفات غير مكتملة: ${missing.join("، ")}`,
      }, 500);
    }

    // 2. Verify Authorization header
    const authorization = request.headers.get("Authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();

    if (!token) {
      return json({ error: "غير مصرح" }, 401);
    }

    const headers = {
      apikey: supabaseKey,
      Authorization: `Bearer ${token}`,
    };

    // 3. Verify Supabase user
    const who = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers,
    });

    if (!who.ok) {
      return json({ error: "جلسة غير صالحة" }, 401);
    }

    const user = await who.json();
    const uid = user?.id;

    if (!uid) {
      return json({ error: "تعذر التحقق من المستخدم" }, 401);
    }

    // 4. Parse upload form
    let form;

    try {
      form = await request.formData();
    } catch {
      return json({ error: "بيانات الملف غير صالحة" }, 400);
    }

    const file = form.get("file");
    const requestedFolder = form.get("folder") || "";
    const avatar = requestedFolder === "avatars";

    if (!file || typeof file.stream !== "function") {
      return json({ error: "لا يوجد ملف" }, 400);
    }

    // 5. Check administrator permission for other folders
    if (!avatar) {
      const check = await fetch(
        `${supabaseUrl}/rest/v1/rpc/is_admin`,
        {
          method: "POST",
          headers: {
            ...headers,
            "Content-Type": "application/json",
          },
          body: "{}",
        }
      );

      if (!check.ok) {
        return json({
          error: "تعذر التحقق من صلاحيات المشرف",
        }, 403);
      }

      const isAdmin = await check.json();

      if (isAdmin !== true) {
        return json({ error: "للمشرفين فقط" }, 403);
      }
    }

    // 6. Determine destination folder
    const folder = avatar
      ? `avatars/${uid}`
      : FOLDERS.includes(requestedFolder)
        ? requestedFolder
        : "misc";

    // 7. Validate content type
    const contentType = (file.type || "").toLowerCase();
    const ext = TYPES[contentType];

    if (!ext) {
      return json({
        error: "الصيغة غير مدعومة (PNG / JPG / WebP / AVIF)",
      }, 415);
    }

    // 8. Validate file size
    const maxSize = avatar ? 1 : 5;
    const maxBytes = maxSize * 1024 * 1024;

    if (file.size <= 0) {
      return json({ error: "الملف فارغ" }, 400);
    }

    if (file.size > maxBytes) {
      return json({
        error: `الحجم الأقصى ${maxSize}MB`,
      }, 413);
    }

    // 9. Upload to R2
    const key = `${folder}/${crypto.randomUUID()}.${ext}`;

    await env.MEDIA.put(key, file.stream(), {
      httpMetadata: {
        contentType,
        cacheControl: CACHE_CONTROL,
      },
    });

    // 10. Best-effort avatar cleanup
    // Cleanup errors must not turn a successful upload into a failed response.
    if (avatar) {
      try {
        let cursor;
        const objects = [];

        do {
          const page = await env.MEDIA.list({
            prefix: `${folder}/`,
            limit: 1000,
            ...(cursor ? { cursor } : {}),
          });

          objects.push(...page.objects);
          cursor = page.truncated ? page.cursor : undefined;
        } while (cursor);

        objects.sort(
          (a, b) =>
            new Date(b.uploaded).getTime() -
            new Date(a.uploaded).getTime()
        );

        const oldKeys = objects
          .slice(3)
          .map((object) => object.key);

        if (oldKeys.length) {
          await env.MEDIA.delete(oldKeys);
        }
      } catch (cleanupError) {
        console.error("Avatar cleanup failed:", cleanupError);
      }
    }

    // 11. Return uploaded file URL
    return json({
      success: true,
      url: `${publicUrl}/${key}`,
      key,
    }, 201);

  } catch (error) {
    console.error("R2 upload failed:", error);

    return json({
      error: "فشل رفع الملف، حاول مرة أخرى",
    }, 500);
  }
}
