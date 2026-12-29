# Balereon

محوّل 60 فريم: أداة تعمل داخل المتصفح تعيد كتابة توقيت مقطع 60 فريم ليظهر كـ 30 فريم بضعف المدة، بدون إعادة ضغط. النتيجة نفس أمر `ffmpeg -itsscale 2 -i IN -c copy OUT.mp4`. المقطع لا يغادر جهاز المستخدم.

الموقع: https://balereoncodm.github.io/balereon/

## المكونات

- `index.html` و `app.js`: الواجهة.
- `sw.js`: يحفظ نسخة من الموقع في الجهاز عشان يفتح حتى لو الاتصال ضعيف. رقم `V` فيه لازم يطابق `?v=` في `index.html` و `app.js`.
- `conv/worker.js`: يشغّل التحويل في الخلفية ويبني الملف الناتج من أجزاء الملف الأصلي.
- `conv/remux.c`: كود التحويل بلغة C، مبني على مكتبات FFmpeg 7.1.6.
- `conv/remux.js` و `conv/remux.wasm`: نسخة WebAssembly من `remux.c` مع FFmpeg.
- `conv/build.sh`: يعيد بناء `remux.js` و `remux.wasm` (يحتاج Emscripten).
- `color/worker.js`: خيار الألوان (مطفي ما لم يشغّله المستخدم). يفك المقطع ويلوّنه ويضغطه داخل الجهاز، والصوت يبقى الأصلي.
- `counter/`: عدّاد المقاطع (Cloudflare Worker). يستقبل "+1" بس، بدون أي معلومات عن المقطع أو صاحبه.
- `fonts/`: خطوط Readex Pro و Sora.

## التراخيص

- FFmpeg مرخّص بـ LGPL 2.1 أو أحدث: https://ffmpeg.org/legal.html — المصدر: https://github.com/FFmpeg/FFmpeg/tree/n7.1.6
- خطوط Readex Pro و Sora مرخّصة بـ SIL Open Font License 1.1: https://openfontlicense.org
