## What changed

- _Write what changed here._

## Which file to pick

- `-google.apk`: for phones with Google Play services. Most people need this one.
- `-huawei.apk`: for Huawei phones without Google services.
- `-foss.apk`: has no Google or Huawei libraries. It is the only one that can check for a new version inside the app.

All three are signed with the same key. You can install one over another without losing your data, as long as it is not older than the version on your phone.

The Google Play version is signed with a different key. To move between it and one of these files, uninstall Nedaa first. Uninstalling deletes the app's data from your phone.

## Check your download

Download `checksums.txt` to the same folder on a computer, then run one of these there. The file is intact if the output shows its name followed by `OK`, such as `nedaa-3.0.0-google.apk: OK`.

If your file's name is not in the output, the file was not checked. Give it its original name back, then run the command again.

Linux:

```bash
sha256sum --check --ignore-missing checksums.txt
```

Mac:

```bash
shasum -a 256 --check --ignore-missing checksums.txt
```

---

<div dir="rtl">

## ما الجديد

- _تُكتب هنا تغييرات هذا الإصدار._

## اختيار الملف المناسب

- <code dir="ltr">-google.apk</code>: للهواتف التي تعمل عليها خدمات غوغل، وهو المناسب لمعظم الناس.
- <code dir="ltr">-huawei.apk</code>: لهواتف هواوي التي لا تعمل عليها خدمات غوغل.
- <code dir="ltr">-foss.apk</code>: لا يحتوي على أي مكتبة برمجية من غوغل أو هواوي، وهو الوحيد الذي يتيح التحقق من وجود إصدار جديد من داخل التطبيق.

الملفات الثلاثة موقّعة بالمفتاح نفسه، لذلك يمكن تثبيت أي منها فوق الآخر دون فقدان بياناتك، بشرط ألا يكون أقدم من الإصدار المثبّت على هاتفك.

أما نسخة متجر غوغل بلاي فموقّعة بمفتاح آخر. للانتقال بينها وبين أحد هذه الملفات، يجب إلغاء تثبيت التطبيق أولًا، وهذا يحذف بياناته من الهاتف.

## التحقق من سلامة الملف

يُرجى تنزيل <code dir="ltr">checksums.txt</code> إلى المجلد نفسه على الحاسوب، ثم تشغيل الأمر المناسب من داخل ذلك المجلد. الملف سليم إذا ظهر اسمه في النتيجة وبعده كلمة <code dir="ltr">OK</code>، مثل: <code dir="ltr">nedaa-3.0.0-google.apk: OK</code>

إذا لم يظهر اسم الملف في النتيجة، فهذا يعني أنه لم يُفحص. يُرجى إعادة اسمه الأصلي إليه، ثم تشغيل الأمر مرة أخرى.

على لينكس:

<div dir="ltr">

```bash
sha256sum --check --ignore-missing checksums.txt
```

</div>

على ماك:

<div dir="ltr">

```bash
shasum -a 256 --check --ignore-missing checksums.txt
```

</div>

</div>
