# ระบบสารสนเทศงานทะเบียนและวัดผล
### School Academic & Grading Management System

ระบบงานทะเบียนและวัดผลสำหรับโรงเรียนสังกัด สพฐ. — บันทึกคะแนน เช็กชื่อรายคาบ ประเมินคุณลักษณะฯ น้ำหนักส่วนสูง ออกเอกสาร ปพ.5 / ปพ.6
นำเข้า/ส่งออกข้อมูล **DMC** และส่งออกเกรดรายปีไป **SchoolMIS** · หน้าตรวจผลการเรียนสำหรับนักเรียน/ผู้ปกครอง

**สถาปัตยกรรม:** หน้าเว็บ (HTML + Tailwind + Vanilla JS) โฮสต์บน **GitHub Pages** → เรียก API ของ **Google Apps Script** → เก็บข้อมูลใน **Google Sheets**
หน้าเว็บชุดเดียวกันยังเปิดผ่าน URL ของ Apps Script ได้ตามเดิม

```
src/                  โค้ด Apps Script (Code.gs + ไฟล์ HTML) ← แก้ไขที่นี่ที่เดียว
web/config.js         URL ของ Apps Script Web App ที่หน้า GitHub Pages ใช้
scripts/build.mjs     รวมไฟล์ใน src/ เป็นหน้าเว็บเดียวสำหรับ GitHub Pages
.github/workflows/    pages.yml = เผยแพร่หน้าเว็บอัตโนมัติ · apps-script.yml = ส่งโค้ดขึ้น Apps Script อัตโนมัติ (ไม่บังคับ)
```

---

## ติดตั้งครั้งแรก

### ขั้นที่ 1 — สร้างฐานข้อมูลและ API (Google Apps Script)
1. สร้าง Google Sheets ใหม่ 1 ไฟล์ → เมนู **ส่วนขยาย > Apps Script**
2. คัดลอกไฟล์จาก `src/` ไปวาง: `Code.gs` และไฟล์ HTML `Index`, `Styles`, `JS_Core`, `JS_Admin`, `JS_Teacher`, `JS_Print`, `JS_Portal` (ชื่อไฟล์ต้องตรงตัวพิมพ์)
   - ถ้าโปรเจกต์มีไฟล์ `รหัส.gs` เดิม ให้วางโค้ดในไฟล์นั้นแทน หรือลบทิ้ง — **ห้ามมีโค้ด Code.gs ซ้ำ 2 ไฟล์**
3. เลือกฟังก์ชัน `setup` → **เรียกใช้** 1 ครั้ง (อนุญาตสิทธิ์) ได้บัญชี `admin` / `admin1234`
4. **การทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป**
   - เรียกใช้ในฐานะ: **ฉัน** · ผู้ที่มีสิทธิ์เข้าถึง: **ทุกคน**
5. คัดลอก **URL ของเว็บแอป** (ลงท้ายด้วย `/exec`)

### ขั้นที่ 2 — นำขึ้น GitHub
1. สร้าง repository ใหม่บน GitHub (แนะนำชื่อ `school-grading-system`)
2. อัปโหลดไฟล์ทั้งหมดในโฟลเดอร์นี้ (รวมโฟลเดอร์ `.github`) — หน้า repo > **Add file > Upload files** แล้วลากทั้งโฟลเดอร์มาวาง
   > โฟลเดอร์ที่ขึ้นต้นด้วยจุด (`.github`) บางเครื่องซ่อนไว้ ถ้าอัปโหลดไม่ติด ให้สร้างไฟล์ผ่าน **Add file > Create new file** แล้วพิมพ์ชื่อ `.github/workflows/pages.yml` และวางเนื้อหา
3. แก้ไฟล์ `web/config.js` ใส่ URL จากขั้นที่ 1:
   ```js
   window.SGMS_API_URL = 'https://script.google.com/macros/s/xxxxxxxx/exec';
   ```
4. **Settings > Pages > Build and deployment > Source: GitHub Actions**
5. ไปที่แท็บ **Actions** รอ "เผยแพร่หน้าเว็บ (GitHub Pages)" เป็นสีเขียว (ถ้ายังไม่เริ่ม กด **Run workflow**)
6. เปิดใช้งานที่ `https://<ชื่อผู้ใช้>.github.io/school-grading-system/`

> ถ้ายังไม่ได้ใส่ URL ใน `config.js` หน้าเว็บจะขึ้นช่องให้วาง URL (จำไว้เฉพาะเบราว์เซอร์นั้น) — เหมาะสำหรับทดสอบ แต่ควรใส่ใน `config.js` เพื่อให้ครูและนักเรียนทุกคนเข้าได้ทันที

---

## การอัปเดตระบบ

แก้ไฟล์ใน `src/` บน GitHub → หน้าเว็บ GitHub Pages อัปเดตเองภายใน 1–2 นาที

แต่ **โค้ดฝั่ง Apps Script (`Code.gs` และ API) ต้องอัปเดตด้วย** เลือกวิธีใดวิธีหนึ่ง:

**ก. ทำเอง** — คัดลอกไฟล์ที่แก้ไปวางใน Apps Script แล้ว **จัดการการทำให้ใช้งานได้ > แก้ไข > เวอร์ชันใหม่** (URL เดิม ไม่ต้องแก้ config.js)

**ข. อัตโนมัติด้วย GitHub Actions + clasp** — ตั้งค่าครั้งเดียว:
1. บนคอมพิวเตอร์ที่มี Node.js: `npm install -g @google/clasp@2.4.2` → `clasp login` (เข้าบัญชี Google เจ้าของสคริปต์)
2. เปิด https://script.google.com/home/usersettings → เปิด **Google Apps Script API**
3. ที่ repo: **Settings > Secrets and variables > Actions > New repository secret** เพิ่ม
   | ชื่อ | ค่า |
   |---|---|
   | `CLASPRC_JSON` | เนื้อหาทั้งหมดของไฟล์ `~/.clasprc.json` (Windows: `C:\Users\<ชื่อ>\.clasprc.json`) |
   | `SCRIPT_ID` | Apps Script > **การตั้งค่าโปรเจกต์** > รหัสสคริปต์ |
   | `DEPLOYMENT_ID` | *(ไม่บังคับ)* **จัดการการทำให้ใช้งานได้** > รหัสการทำให้ใช้งานได้ของเว็บแอป — ใส่เพื่อให้ Web App อัปเดตทันทีโดยใช้ URL เดิม |
4. ต่อไปทุกครั้งที่แก้ `src/` ระบบจะ `clasp push` (และ `clasp deploy` ถ้ามี DEPLOYMENT_ID) ให้อัตโนมัติ

> ⚠️ `clasp push` **แทนที่ไฟล์ทั้งหมด** ในโปรเจกต์ Apps Script ด้วยไฟล์ใน `src/` (รวม `appsscript.json` ที่ตั้งค่า Web App เป็น "ทุกคน" เวลา Asia/Bangkok) ไฟล์อย่าง `รหัส.gs` จะถูกแทนด้วย `Code.gs` · `CLASPRC_JSON` คือสิทธิ์เข้าบัญชี Google ของคุณ **อย่าใส่ในไฟล์ของ repo** ใช้ Secrets เท่านั้น

---

## ความปลอดภัยและความเป็นส่วนตัว
- หน้า GitHub Pages เป็นไฟล์สาธารณะ **แต่ไม่มีข้อมูลนักเรียนอยู่ในนั้น** — ข้อมูลทั้งหมดอยู่ใน Google Sheets และเข้าถึงผ่าน API ที่ตรวจสิทธิ์ทุกคำขอ (login + session, แยกสิทธิ์แอดมิน/ครู)
- Repository เป็น public หรือ private ก็ได้ (GitHub Pages จาก private repo ต้องใช้บัญชีแบบเสียเงิน) — **ห้าม** commit ไฟล์ส่งออก DMC/SchoolMIS หรือข้อมูลนักเรียนลง repo (`.gitignore` กันไฟล์ .zip ไว้แล้ว)
- หน้าผู้ปกครองค้นหาด้วยเลขประจำตัวประชาชน — แนะนำเปิด "ต้องยืนยันวันเกิด" ในหน้าตั้งค่า (PDPA)

## พัฒนาบนเครื่อง
```bash
node scripts/build.mjs        # ได้ _site/index.html
npx serve _site               # เปิด http://localhost:3000 แล้ววาง URL Web App ในหน้าตั้งค่า
```

---

## 1) Database Schema (Google Sheets)

ทุกชีตเก็บค่าเป็นข้อความ (Plain text `@`) เพื่อไม่ให้เลขประจำตัวประชาชน/วันที่ถูกแปลงรูปแบบ คอลัมน์แรกของทุกชีตคือ **Primary Key**

### Settings — ค่าตั้งระบบและเทมเพลตเอกสาร
| คอลัมน์ | คำอธิบาย |
|---|---|
| key | ชื่อค่าตั้ง (PK) |
| value | ค่า (ข้อความ / JSON) |
| updated_at | เวลาแก้ไขล่าสุด |

คีย์สำคัญ: `school_name, school_name_en, area_office, address, logo_url (data URL), header_line, director_name/title, academic_name/title, measure_name/title, registrar_name/title, pass_attendance (80), portal_require_birthdate, portal_show_grade, allow_remedial_when_locked, gpa_special_as_zero, default_password, tpl_pp5 (JSON), tpl_pp6 (JSON)`

### Terms — ปีการศึกษา/ภาคเรียน
| term_id (เช่น 2569-2) | year | term (1, 2 หรือ "ปี") | start_date | end_date | is_current | status (OPEN/CLOSED) | locked (TRUE/FALSE) | updated_at |

> ระดับประถมที่ตัดสินผลรายปี ให้สร้างภาคเรียนเป็น `ปี` (เช่น term_id `2569-ปี`)

### Users — บัญชีผู้ใช้ (ผู้ดูแล/ครู)
| user_id | username | password_hash | salt | prefix | first_name | last_name | role (ADMIN/TEACHER) | position | department | phone | email | active | must_change | created_at | updated_at |

### Students — ทะเบียนนักเรียน
| citizen_id (13 หลัก) | student_code | prefix | first_name | last_name | gender | birth_date (วว/ดด/ปปปป พ.ศ.) | grade (ป.4, ม.1) | room | number | status | status_date | note | updated_at |

สถานะ: กำลังศึกษา, ย้ายเข้า, ย้ายออก, พักการเรียน, จบการศึกษา, ลาออก

### Subjects — หลักสูตรและรายวิชา
| subject_id | code | name | grade | type (พื้นฐาน/เพิ่มเติม) | learning_area | credit | hours (ชม./ภาค) | ratio_collect | ratio_exam | active | updated_at |

### Assignments — มอบหมายงานสอน (ครู × วิชา × ห้อง × ภาคเรียน)
| assign_id | term_id | subject_id | teacher_id | grade | room | updated_at |

### Homerooms — ครูประจำชั้น
| hr_id | term_id | grade | room | teacher_id | teacher2_id | updated_at |

### ScoreItems — ช่องคะแนนย่อยที่ครูสร้าง (ตัวชี้วัด/หน่วย)
| item_id | assign_id | name | indicator | category (COLLECT/FINAL) | max_score | seq | updated_at |

### Grades — ผลการเรียนรายวิชา (1 แถว = นักเรียน 1 คน × วิชา 1 วิชา)
| grade_key (assign_id\|citizen_id) | assign_id | term_id | citizen_id | scores_json | collect_score | exam_score | total | grade | special (ร/มส) | final_grade | remedial_json | char_json | char_score | rtw_score | updated_by | updated_at |

- `scores_json` = `{item_id: คะแนนดิบ}` → แปลงตามสัดส่วนอัตโนมัติ: `เก็บ = Σดิบ/Σเต็ม × ratio_collect`
- `remedial_json` = ผลการแก้ไข (ซ่อมเสริม) พร้อมประวัติ, `final_grade` = ผลหลังแก้ไข
- `char_json` = คุณลักษณะอันพึงประสงค์ 8 ข้อ (0–3), `rtw_score` = การอ่าน คิดวิเคราะห์และเขียน (0–3)

### Attendance — เช็กชื่อ (1 แถว = 1 คาบ/วัน ของ 1 ห้อง)
| att_key (assign_id\|date\|period) | assign_id (หรือ HR:hr_id สำหรับเช็กรายวัน) | date | period | records_json `{citizen_id: ม/ส/ล/ป/ข}` | updated_by | updated_at |

### Activities — กิจกรรมพัฒนาผู้เรียน (เก็บเฉพาะที่แก้ไข ค่าเริ่มต้น = ผ)
| act_key | term_id | citizen_id | activity | result (ผ/มผ) | note | updated_by | updated_at |

### Health — น้ำหนักส่วนสูง
| health_key | term_id | citizen_id | weight | height | bmi | status | measured_date | updated_by | updated_at |

### Comments — ความคิดเห็นของครูประจำชั้น (พิมพ์ใน ปพ.6 และแสดงในหน้านักเรียน)
| comment_key (term_id\|citizen_id) | term_id | citizen_id | comment (≤ 500 ตัวอักษร) | updated_by | updated_at |

> ชีตนี้ระบบสร้างให้อัตโนมัติเมื่อใช้งานครั้งแรก ไม่ต้องรัน setup() ซ้ำ

### AuditLog — ประวัติการแก้ไข
| ts | user_id | user_name | action | entity | entity_id | detail (JSON before/after) |

---

## การนำเข้า / ส่งออก
- **นักเรียน (DMC)**: เมนูข้อมูลนักเรียน > นำเข้าจาก DMC รองรับไฟล์ CSV/Excel ที่ส่งออกจาก DMC โดยตรง (หาคอลัมน์เลขบัตร 13 หลักจากข้อมูลจริง, วันเกิด วว/ดด/ปปปป พ.ศ., เลขที่อัตโนมัติถ้าไฟล์ไม่มี) และเลือกนำ **น้ำหนัก/ส่วนสูง** ในไฟล์ไปเป็นค่าตั้งต้นของภาคเรียนได้ (`updated_by = DMC_IMPORT`) ครูประจำชั้นกรอกค่าที่ชั่ง/วัดใหม่ทับได้ และการนำเข้าครั้งถัดไปจะไม่ทับค่าที่ครูกรอก
- **รายวิชา**: เมนูหลักสูตรและรายวิชา > นำเข้า CSV/Excel คอลัมน์ `รหัสวิชา, ชื่อวิชา, ชั้น, ประเภท, กลุ่มสาระ, หน่วยกิต, เวลาเรียน, คะแนนเก็บ, คะแนนสอบ` — ไม่ระบุ ชั้น/ประเภท/กลุ่มสาระ ระบบเดาจากรหัสวิชา สพฐ. (เช่น ค14101 = คณิตศาสตร์ ป.4 พื้นฐาน), รหัส+ชั้นที่ซ้ำจะอัปเดต
- **ส่งออกข้อมูล DMC** (แอดมิน): น้ำหนัก/ส่วนสูงทั้งโรงเรียน แยกความคืบหน้ารายห้อง เลือกส่งออกเฉพาะที่ครูชั่งใหม่ / ทุกคนที่มีข้อมูล / ทุกคน เป็น Excel หรือ CSV

- **ส่งออกเกรดรายปี SchoolMIS** (แอดมิน): เลือกปีการศึกษา + ชั้น → เกรดรายปีของทุกวิชา (เฉลี่ยคะแนนรวมภาค 1 และภาค 2 แล้วตัดเกรด, ค้าง ร/มส ภาคใด → ผลรายปี ร/มส, ใช้ผลภาค "ทั้งปี" โดยตรงถ้ามี) ดาวน์โหลด CSV รูปแบบ SchoolMIS หรือเติมลงไฟล์ต้นแบบที่ดาวน์โหลดจาก SchoolMIS

## กติกาการคำนวณ (แก้ได้ในค่าคงที่ต้น `Code.gs` และ `JS_Core`)
- เกรด: 80+ = 4, 75 = 3.5, 70 = 3, 65 = 2.5, 60 = 2, 55 = 1.5, 50 = 1, ต่ำกว่า 50 = 0 (ปัดคะแนนรวมเป็นจำนวนเต็มก่อนตัดเกรด)
- เวลาเรียน: นับ "มา" และ "สาย" เป็นเวลาเรียน, ต่ำกว่า `pass_attendance`% แจ้งเตือนติด มส.
- แก้ไขผลการเรียน: จาก 0 → 0/1, จาก ร → 0–4, จาก มส → มส/0/1
- GPA: Σ(เกรด×หน่วยกิต)/Σหน่วยกิต ทศนิยม 2 ตำแหน่งไม่ปัด, ร/มส นับเป็น 0 (ปิดได้ด้วย `gpa_special_as_zero`)

## ข้อควรทราบ
- **หน้านักเรียน/ผู้ปกครอง** ใช้เลขประจำตัวประชาชนอย่างเดียวตามที่ออกแบบ แต่แนะนำให้เปิด `portal_require_birthdate` (ยืนยันวันเกิดเพิ่ม) เพื่อความเป็นส่วนตัวตาม PDPA
- **ไฟล์ส่งออกน้ำหนักส่วนสูง DMC** หัวคอลัมน์อยู่ในค่าคงที่ `DMC_HEALTH_HEADERS` (src/JS_Teacher.html) กรุณาเทียบกับเทมเพลตที่ดาวน์โหลดจาก DMC ปีปัจจุบันก่อนใช้งานจริง
- **เกณฑ์ภาวะโภชนาการ** ในระบบเป็นการประมาณจาก BMI ตามอายุ (อ้างอิงแนว WHO) ใช้เพื่อแสดงผลเบื้องต้นเท่านั้น ผลทางการให้ยึดตามที่ DMC/กรมอนามัยคำนวณ
- การพิมพ์ ปพ.5/ปพ.6 ใช้หน้าตัวอย่าง A4 แล้วกด "พิมพ์ / บันทึกเป็น PDF" (เลือกปลายทาง "บันทึกเป็น PDF")
