import './court-browser-fixture.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
import {createSessionService} from '../src/services/authSession.js';
const db=new PrismaClient(),file=process.env.COURT_QA_FIXTURE_PATH!;
try {
 const data=JSON.parse(readFileSync(file,'utf8'));
 const profiles=[];
 for(const role of ['admin','coach','badminton_fo'] as const){
  const user=await db.user.create({data:{name:`Profile ${role}`,email:`${role}@profile.test`,role}});
  if(role==='coach')await db.coach.create({data:{userId:user.id,name:user.name,email:user.email,phone:'',department:'Badminton',specialty:'Training'}});
  profiles.push({role,name:user.name,id:user.id,token:(await createSessionService(db).issue(db,user,'database_password',[])).accessToken});
 }
 writeFileSync(file,JSON.stringify({...data,profiles}));
}finally{await db.$disconnect()}
