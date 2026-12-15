import type { Prisma, User } from '@prisma/client';
import type { Auth } from 'firebase-admin/auth';

const conflict = (message: string) => Object.assign(new Error(message), { statusCode: 409 });
/** Called inside the account update transaction; compensate Firebase if any later write fails. */
export async function prepareManagedEmailChange(tx: Prisma.TransactionClient, current: User, email: string, firebase?: Pick<Auth, 'getUser'|'getUserByEmail'|'updateUser'|'revokeRefreshTokens'>) {
  const owner = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "User" WHERE LOWER("email")=${email} AND "id"<>${current.id} LIMIT 1`;
  const identity = await tx.authIdentity.findUnique({where:{kind_value:{kind:'email',value:email}}});
  if (owner.length || identity && identity.userId !== current.id) throw conflict('This email is already used by another account.');
  let restore: (()=>Promise<void>) | undefined;
  let uid = current.firebaseUid;
  if (firebase) {
    if(!uid){
      const bindings=await tx.authIdentity.findMany({where:{userId:current.id,kind:'firebase'},select:{value:true}});
      if(bindings.length>1)throw conflict('This account has multiple sign-in identities. Resolve its canonical identity before changing the email.');
      uid=bindings[0]?.value||null;
    }
    let original;
    if(uid) original=await firebase.getUser(uid);
    else {
      try { original=await firebase.getUserByEmail(current.email); }
      catch(error) { if((error as {code?:string}).code!=='auth/user-not-found')throw error; }
      if(original){
        const binding=await tx.authIdentity.findUnique({where:{kind_value:{kind:'firebase',value:original.uid}}});
        if(binding?.userId!==current.id)throw conflict('The existing sign-in identity must be linked to this user before changing its email.');
        uid=original.uid;
      }
    }
    if(original){
      const previous=original;
      restore=async()=>{const latest=await firebase.getUser(previous.uid);if(latest.email===email)await firebase.updateUser(previous.uid,{email:previous.email,emailVerified:previous.emailVerified});};
      try {
        await firebase.updateUser(original.uid,{email,emailVerified:false});
        await firebase.revokeRefreshTokens(original.uid);
      } catch(error){
        await restore().catch(()=>console.error('Could not restore Firebase email after an identity update failure',{userId:current.id}));
        if((error as {code?:string}).code==='auth/email-already-exists')throw conflict('This email is already used by another sign-in account.');
        throw error;
      }
    }
  }
  return {
    uid,
    rollback:restore,
    record:async()=>{
      await tx.authIdentity.deleteMany({where:{userId:current.id,kind:'email',value:current.email.toLowerCase()}});
      const linked=await tx.authIdentity.upsert({where:{kind_value:{kind:'email',value:email}},create:{userId:current.id,kind:'email',value:email},update:{}});
      if(linked.userId!==current.id)throw conflict('This email was linked to another account. Refresh and try again.');
      await tx.authSession.updateMany({where:{userId:current.id,revokedAt:null},data:{revokedAt:new Date()}});
      await tx.authSecurityEvent.create({data:{userId:current.id,kind:'admin_account_email_changed'}});
    },
  };
}
