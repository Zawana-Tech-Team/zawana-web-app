import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationDestination} from '../src/services/notificationDestination.js';
import {coachCustomerSummary,coachCourseRecords,coachUpcomingSessions} from '../src/services/coachCustomerRecords.js';
test('coach notification destinations resolve legacy links, proposals, absent records and unrelated events',()=>{
 const notice={link:'/coach/schedule',entityType:'booking',entityId:'request/1',type:'booking',title:'New private course request'};
 assert.equal(notificationDestination(notice,'coach'),'/coach/bookings?booking=request%2F1');
 assert.equal(notificationDestination(notice,'admin'),'/coach/schedule');
 assert.equal(notificationDestination({...notice,entityType:'private_proposal'},'coach'),'/coach/bookings?activity=replacements&proposal=request%2F1');
 assert.equal(notificationDestination({...notice,entityType:'private_reschedule'},'coach'),'/coach/bookings?activity=replacements&booking=request%2F1');
 assert.equal(notificationDestination({...notice,entityId:null},'coach'),'/coach/bookings');
 assert.equal(notificationDestination({...notice,entityType:null,entityId:null},'coach'),'/coach/bookings');
 assert.equal(notificationDestination({...notice,title:'Gym training updated',entityType:'gym_session',link:'/coach/training'},'coach'),'/coach/training');
});
test('customer counts distinguish remaining bookings, completed sessions, cancelled records and package credits',()=>{
 const row={title:'Private course',date:'2026-12-15',time:'09:00 AM — 10:00 AM',status:'CONFIRMED'};
 const result=coachCustomerSummary([row,{...row,status:'COMPLETED',date:'2026-12-12'},{...row,status:'completed',date:'2026-12-13'},{...row,status:'CANCELLED'},{...row,status:'PENDING_COACH_CONFIRMATION'},{...row,date:'2026-12-11'},{...row,time:'unparseable'}],new Date('2026-12-14T00:00:00Z'));
 assert.deepEqual(result,{completedSessions:2,remainingSessions:1,lastTrainingDate:'2026-12-13',packages:['Private course'],customerStatus:'Active'});
 assert.equal(coachCustomerSummary([{...row,status:'AWAITING_PAYMENT'}]).customerStatus,'Pending');
 assert.equal(coachCustomerSummary([]).customerStatus,'Inactive');
});

test('course records retain stable package identities and compute progress only from real assigned bookings',()=>{
 const now=new Date('2026-12-14T00:00:00Z');
 const row={kind:'private_course',title:'Footwork',date:'2026-12-15',time:'09:00 AM — 10:00 AM',status:'CONFIRMED',meta:JSON.stringify({courseId:'one'})};
 const rows=[row,{...row,status:'COMPLETED',date:'2026-12-10'},{...row,status:'CANCELLED'},{...row,meta:JSON.stringify({courseId:'two'})},{...row,meta:'unstructured historical metadata'}];
 const courses=coachCourseRecords(rows,new Map([['one','Private Training']]),now);
 assert.equal(courses.length,3);assert.deepEqual(courses[0],{id:'course:one',title:'Footwork',category:'Private Training',totalSessions:2,completedSessions:1,remainingSessions:1,status:'Active'});
 assert.equal(courses[1].category,null);assert.equal(courses[2].id,'historical:Footwork');
 assert.equal('expiryDate' in courses[0],false);assert.equal('activationDate' in courses[0],false);
 assert.equal(coachUpcomingSessions(rows,now).length,3);
 assert.equal(coachUpcomingSessions([{...row,time:'unparseable'}],now).length,0);
 assert.equal(coachCourseRecords([{...row,kind:'pt'}],new Map(),now).length,0);
 const ongoing={...row,date:'2026-12-14'};const duringSession=new Date('2026-12-14T03:00:00Z');
 assert.equal(coachUpcomingSessions([ongoing],duringSession).length,0);
 assert.equal(coachCustomerSummary([ongoing],duringSession).remainingSessions,1);
});
