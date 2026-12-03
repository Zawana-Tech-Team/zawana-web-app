/** Local acceptance seed: copy the explicitly supplied test identity, never the original business database. */
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { confirmManualPayment } from '../src/services/manualPayments.js';
const file = process.env.DATABASE_URL?.slice(5);
if (!file?.includes('/zawana-local-acceptance-') || !process.env.LOCAL_ACCEPTANCE_SOURCE || !process.env.NATIVE_PUSH_TEST_CLIENT || process.env.NODE_ENV === 'production') throw Error('Isolated local acceptance paths are required.');
const source = new DatabaseSync(process.env.LOCAL_ACCEPTANCE_SOURCE, { readOnly: true });
const original = source.prepare('SELECT id,name,email,phone,passwordHash,role,active,firebaseUid,emailVerified FROM User WHERE email=?').get(process.env.LOCAL_ACCEPTANCE_EMAIL || 'sai@zawana.test') as { id: string; name: string; email: string; phone: string; passwordHash: string; role: string; active: number; firebaseUid: string | null; emailVerified: number } | undefined;
const identities = original ? source.prepare('SELECT id,kind,value FROM AuthIdentity WHERE userId=?').all(original.id) as {id:string;kind:string;value:string}[] : [];
source.close();
if (!original || original.role !== 'member' || !original.active) throw Error('An active local member test account is required.');
const sql = new DatabaseSync(file), migrations = new URL('../prisma/migrations/', import.meta.url);
for (const name of readdirSync(migrations).filter(n => /^\d/.test(n)).sort()) sql.exec(readFileSync(new URL(`${name}/migration.sql`,migrations),'utf8'));sql.close();
const { PrismaClient } = await import(pathToFileURL(join(process.env.NATIVE_PUSH_TEST_CLIENT,'index.js')).href), db = new PrismaClient({datasources:{db:{url:`file:${file}`}}});
try {
 const user = await db.user.create({ data: { id: original.id, name: original.name, email: original.email, phone: original.phone, passwordHash: original.passwordHash, firebaseUid: original.firebaseUid, emailVerified: !!original.emailVerified, role: original.role, active: true } });
 for (const row of identities) await db.authIdentity.create({ data: { ...row, userId: user.id } });
 const coachUser = await db.user.create({ data: { name: 'Acceptance Coach', email: 'coach@acceptance.test', role: 'coach' } });
 const coach = await db.coach.create({ data: { userId: coachUser.id, name: coachUser.name, email: coachUser.email, phone: '', department: 'Badminton', specialty:'Footwork',status:'active' } });
 await db.privateCourse.create({ data: { title:'Acceptance private course',description:'Local acceptance training session.',duration:60,price:50000,status:'active',coaches:{connect:{id:coach.id}} } });
 const courts = await Promise.all(Array.from({length:8},(_,i)=>db.court.create({data:{name:`Court ${i+1}`,price:20000,type:'Standard',surface:i<4?'2nd Floor':'6th Floor',features:[]}})));
 const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Yangon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const date = new Date(`${today}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+2);const future=date.toISOString().slice(0,10);
 const category=await db.badmintonPackageCategory.findUniqueOrThrow({where:{code:'SOCIAL'}});
 const pkg=await db.badmintonPackage.create({data:{title:'Acceptance Social',description:'Isolated local package for device acceptance.',categoryId:category.id,sessions:10,validity:30,price:100000,status:'active',availableDays:['Mon','Tue','Wed','Thu','Fri','Sat','Sun']}});
 await db.badmintonEnrollment.create({data:{userId:user.id,studentId:user.id,studentName:user.name,phone:user.phone||'',packageId:pkg.id,packageName:pkg.title,categoryCode:'SOCIAL',sessionsTotal:10,sessionsRemaining:5,startDate:today,expiryDate:'2099-01-01',status:'active'}});
 const booking=await db.booking.create({data:{code:`QA-${randomBytes(5).toString('hex')}`,userId:user.id,kind:'court',title:courts[0].name,date:future,time:'9:00 AM — 10:00 AM',courtId:courts[0].id,location:courts[0].name,status:'CONFIRMED',price:20000,paymentStatus:'pending'}});
 await confirmManualPayment(db,user,'booking',booking.id);
 console.log('Isolated acceptance database prepared with the supplied local member identity and test-only catalogue, booking and package.');
} finally { await db.$disconnect(); }
