/** Isolated browser fixture. Synthetic Firebase proofs never reach production. */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import {env} from '../src/config/env.js';
import {writeFileSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
import type {DecodedIdToken, UserRecord} from 'firebase-admin/auth';
import {createHybridAuth} from '../src/modules/auth/hybrid.service.js';
import {createAuthRouter} from '../src/routes/auth.js';
import {createAuthMiddleware} from '../src/middleware/auth.js';
import {requestContextMiddleware} from '../src/utils/requestContext.js';
import {authFailure} from '../src/utils/authFailure.js';
import {toSafeAppUser} from '../src/services/userSerializer.js';

if(process.env.NODE_ENV!=='test'||!process.env.AUTH_BROWSER_FIXTURE||!process.env.DATABASE_URL?.startsWith('file:/'))throw Error('Isolated fixture configuration required');
const db=new PrismaClient();
const roles=['member','coach','admin','gym_fo','clinic_fo','badminton_fo','store_fo','cafe_fo','doctor','owner'];
const accounts=[];
for(const role of roles){
 const uid=`fixture-${role}`,email=`${role}@example.test`,now=Math.floor(Date.now()/1000);
 const claims={uid,sub:uid,user_id:uid,aud:'zawana-auth-fixture',iss:'https://securetoken.google.com/zawana-auth-fixture',auth_time:now,iat:now,exp:now+3600,email,email_verified:true,firebase:{sign_in_provider:'password',identities:{email:[email]}}} as DecodedIdToken;
 const token=[{alg:'RS256',typ:'JWT'},claims].map(value=>Buffer.from(JSON.stringify(value)).toString('base64url')).join('.')+'.fixture-signature';
 await db.user.create({data:{id:uid,firebaseUid:uid,email,name:`QA ${role}`,role,emailVerified:true}});
 accounts.push({uid,email,role,token,claims});
}
const service=createHybridAuth({db,verify:async token=>{
 const account=accounts.find(account=>account.token===token);
 if(!account)throw Object.assign(new Error('Invalid fixture proof'),{statusCode:401,code:'INVALID_PROOF'});
 return account.claims;
},getIdentity:async uid=>{
 const account=accounts.find(account=>account.uid===uid);if(!account)throw Error('Unknown fixture identity');
 return {uid,email:account.email,emailVerified:true,disabled:false,providerData:[{providerId:'password'}],tokensValidAfterTime:'1970-01-01T00:00:00Z',multiFactor:{enrolledFactors:[]}} as UserRecord;
}});
const app=express();app.use(express.json());app.use(requestContextMiddleware);app.use(cors({origin:env.clientUrls,credentials:true,exposedHeaders:["X-Request-Id"]}));
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'zawana-api'}));
app.get('/api/auth/me',createAuthMiddleware(service.session),(req,res)=>res.setHeader('Cache-Control','no-store').json(toSafeAppUser((req as any).user)));
app.use('/api/auth',createAuthRouter(service,service.session,db));
app.use((_req,res)=>res.status(404).json({message:'Fixture route not provided'}));
app.use((error:any,_req:any,res:any,_next:any)=>{
 const safe=authFailure(error);res.status(safe?.status||error.statusCode||500).setHeader('Cache-Control','no-store').json({...safe,code:safe?.code||error.code,requestId:res.locals.requestId});
});
app.listen(Number(process.env.PORT),'127.0.0.1',()=>writeFileSync(process.env.AUTH_BROWSER_FIXTURE!,JSON.stringify(accounts)));
