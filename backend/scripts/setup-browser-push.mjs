import { appendFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import * as webpush from 'web-push';
const path=new URL('../.env',import.meta.url),current=existsSync(path)?readFileSync(path,'utf8'):'';
const keys=['PUSH_VAPID_PUBLIC_KEY','PUSH_VAPID_PRIVATE_KEY'];
const present=keys.map(key=>new RegExp(`^${key}=.+`,'m').test(current));
if(present.every(Boolean)){console.log('Existing browser push keys preserved.');}
else if(present.some(Boolean)){throw new Error('Push configuration is incomplete. Restore the matching key pair rather than rotating one key.');}
else{
 const pair=webpush.generateVAPIDKeys();
 appendFileSync(path,`${current.endsWith('\n')||!current?'':'\n'}\n# Stable server-side Web Push credentials; never publish or rotate independently.\nPUSH_VAPID_PUBLIC_KEY=${pair.publicKey}\nPUSH_VAPID_PRIVATE_KEY=${pair.privateKey}\nPUSH_VAPID_SUBJECT=mailto:zawana4994@gmail.com\n`,{mode:0o600});chmodSync(path,0o600);
 console.log('Browser push keys saved privately in backend/.env. No key values were printed.');
}
