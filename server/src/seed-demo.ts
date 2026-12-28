import './env.js';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const groupNames = ['П-24-63гб','П-24-64гб','П-24-65гб'];
const firstNames = ['Әлихан','Нұрсұлтан','Айдос','Данияр','Ернар','Арман','Бекзат','Мейіржан','Азамат','Рамазан','Олжас','Нұрдәулет','Әсем','Аружан','Айгерім','Мадина','Томирис','Жансая','Динара','Аяулым'];
const surnames = [
  ['Қасымов','Нұрланов','Сәрсенов','Әбдіқалықов','Төлегенов','Жұмабеков','Омаров','Бекенов','Сапарбаев','Ермеков','Қуанышев','Сейітов','Мұратов','Аманжолов','Жақыпов','Болатов','Есенов','Әлиев','Қайратов','Ысқақов'],
  ['Оразова','Жүнісова','Сағындықова','Тұрсынова','Ерболатова','Мұстафина','Қасенова','Әлімжанова','Жақсылықова','Баймұратова','Серікбаева','Айтжанова','Нұртаева','Қожахметова','Смайылова','Молдабекова','Тілеубергенова','Мырзахметова','Әбілова','Қалиева'],
  ['Бекмұратов','Сейдахметов','Қалдаров','Жолдасов','Кенжебаев','Рахымов','Сұлтанов','Тоқтаров','Маханов','Еркінов','Тұрғанбаев','Құрманов','Байзақов','Ыбыраев','Жанұзақов','Шәріпов','Садықов','Кәрімов','Медеуов','Қабылов'],
];
const teacherNames = ['Нұрлан Әбдірахманов','Айгүл Сәрсенова','Данияр Қасымов','Мадина Төлегенова','Ерлан Омаров'];
const teacherEmails = ['teacher1@qamqor.local','teacher2@qamqor.local','teacher3@qamqor.local','teacher4@qamqor.local','teacher5@qamqor.local'];
const teacherPassword = process.env.DEMO_TEACHER_PASSWORD ?? '';
const subjects = [['Қазақ тілі','KAZ101'],['Математика','MAT101'],['Информатика','INF101'],['Қазақстан тарихы','HIS101']];
const csv: string[] = ['role,group,fullName,login,password,note'];

async function run() {
  if (teacherPassword.trim().length < 12) throw new Error('Render Environment ішінде DEMO_TEACHER_PASSWORD мәнін кемінде 12 таңбамен орнатыңыз.');
  const teachers: string[] = [];
  for (let i=0;i<teacherNames.length;i++) {
    const password = teacherPassword;
    const hash = await bcrypt.hash(password,12);
    await pool.query(`INSERT INTO users(role,full_name,email,password_hash) VALUES('teacher',$1,$2,$3) ON CONFLICT(email) DO UPDATE SET full_name=excluded.full_name,password_hash=excluded.password_hash,is_active=1`,[teacherNames[i],teacherEmails[i],hash]);
    const row = (await pool.query('SELECT id FROM users WHERE email=$1',[teacherEmails[i]])).rows[0];
    teachers.push(row.id);
    csv.push(`teacher,,${teacherNames[i]},${teacherEmails[i]},${password},Email арқылы кіреді`);
  }

  const groupIds: string[] = [];
  for (const name of groupNames) {
    await pool.query('INSERT INTO groups(name,description) VALUES($1,$2) ON CONFLICT(name) DO NOTHING',[name,'Демо оқу тобы']);
    groupIds.push((await pool.query('SELECT id FROM groups WHERE name=$1',[name])).rows[0].id);
  }

  const subjectIds: string[] = [];
  for (const [name,code] of subjects) {
    await pool.query('INSERT INTO subjects(name,code) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET name=excluded.name',[name,code]);
    subjectIds.push((await pool.query('SELECT id FROM subjects WHERE code=$1',[code])).rows[0].id);
  }

  let serial=0;
  for (let groupIndex=0;groupIndex<groupNames.length;groupIndex++) {
    for (let n=0;n<20;n++) {
      serial++;
      const isMale=n<12;
      const year=2005+(serial%3),month=(serial*7)%12+1,day=(serial*11)%28+1;
      const suffix=String(parseInt(createHash('sha256').update(`qamqor-demo-${serial}`).digest('hex').slice(0,8),16)%100000).padStart(5,'0');
      const iin = `${String(year).slice(-2)}${String(month).padStart(2,'0')}${String(day).padStart(2,'0')}${isMale?'5':'6'}${suffix}`;
      const fullName = isMale?`${firstNames[n]} ${surnames[groupIndex===1?2:0][n]}`:`${firstNames[n]} ${surnames[1][n]}`;
      const password = `${iin.slice(0,5)}cba`;
      const hash = await bcrypt.hash(password,10);
      const email = `student.${iin}@qamqor.local`;
      const studentNumber=`D-${String(serial).padStart(3,'0')}`;
      const existing=(await pool.query("SELECT id FROM users WHERE student_number=$1 AND role='student' AND email LIKE 'student.%@qamqor.local'",[studentNumber])).rows[0];
      const student=existing
        ? (await pool.query('UPDATE users SET full_name=$1,email=$2,iin=$3,password_hash=$4,is_active=1 WHERE id=$5 RETURNING id',[fullName,email,iin,hash,existing.id])).rows[0]
        : (await pool.query("INSERT INTO users(role,full_name,email,iin,password_hash,student_number) VALUES('student',$1,$2,$3,$4,$5) RETURNING id",[fullName,email,iin,hash,studentNumber])).rows[0];
      await pool.query('INSERT INTO group_members(group_id,student_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[groupIds[groupIndex],student.id]);
      csv.push(`student,${groupNames[groupIndex]},${fullName},${iin},${password},Тек демо ИИН; алғашқы 5 сан + cba`);
    }
  }
  for (let g=0;g<groupIds.length;g++) for (let s=0;s<subjectIds.length;s++) {
    await pool.query('INSERT INTO group_subjects(group_id,subject_id,teacher_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[groupIds[g],subjectIds[s],teachers[(g+s)%teachers.length]]);
  }
  await writeFile(resolve(process.cwd(),'..','demo-credentials.csv'),csv.join('\n')+'\n','utf8');
  console.log(`Демо дайын: ${groupNames.length} топ, ${groupNames.length*20} студент, ${teacherNames.length} мұғалім, ${subjects.length} пән.`);
  console.log('Тіркелгі мәліметтері жобаның түбіріндегі demo-credentials.csv файлында. Студент құпиясөзі: ИИН-нің алғашқы 5 саны + cba.');
}
try { await run(); } catch (error) { console.error(error); process.exitCode=1; } finally { await pool.end(); }
