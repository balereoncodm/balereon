# Balereon

محوّل 60 إطار: أداة تعمل داخل المتصفح تعيد كتابة توقيت مقطع 60 إطاراً ليظهر كـ 30 إطاراً بضعف المدة، بدون إعادة ضغط. النتيجة نفس أمر `ffmpeg -itsscale 2 -i IN -c copy OUT.mp4`.

الموقع: https://balereoncodm.github.io/balereon/

## المكونات

- `index.html`: الواجهة.
- `conv/worker.js`: يشغّل التحويل في الخلفية ويبني الملف الناتج من أجزاء الملف الأصلي.
- `conv/remux.c`: كود التحويل بلغة C، مبني على مكتبات FFmpeg 7.1.
- `conv/remux.js` و `conv/remux.wasm`: نسخة WebAssembly من `remux.c` مع FFmpeg 7.1.

FFmpeg مرخّص بـ LGPL 2.1 أو أحدث: https://ffmpeg.org/legal.html — مصدر الإصدار المستخدم: https://github.com/FFmpeg/FFmpeg/tree/n7.1
