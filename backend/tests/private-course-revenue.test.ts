import test from 'node:test';
import assert from 'node:assert/strict';
import {privateCourseRevenue} from '../src/services/privateCourseRevenue.js';
const row=(extra:Record<string,unknown>={})=>({title:'Foundation coaching',meta:JSON.stringify({courseId:'course-a'}),price:50000,paymentStatus:'paid',status:'CONFIRMED',source:'COACH',payment:{amount:50000},refundRecord:null,...extra});
test('package revenue counts each paid booking once, across payment sources and title changes',()=>{
 const groups=privateCourseRevenue([row(),row({title:'Renamed package',source:'ONLINE'}),row({source:'BADMINTON_FO'}),row({paymentStatus:'pending',payment:null}),row({paymentStatus:'pending',status:'EXPIRED',payment:null}),row({source:'SIMULATED'})]);
 assert.equal(groups.length,1);assert.deepEqual(groups[0],{id:'course:course-a',title:'Foundation coaching',historical:false,sessions:5,paidSessions:3,grossPaid:150000,refunds:0,revenue:150000,unpaid:50000});
});
test('refunds reduce net revenue, pending and unpaid cancellations do not become earnings',()=>{
 const groups=privateCourseRevenue([row({paymentStatus:'refunded',refundRecord:{amount:20000,status:'REFUNDED'}}),row({paymentStatus:'refunded',refundRecord:null}),row({paymentStatus:'pending',status:'CANCELLED',payment:null})]);
 assert.equal(groups[0].grossPaid,100000);assert.equal(groups[0].refunds,70000);assert.equal(groups[0].revenue,30000);assert.equal(groups[0].unpaid,0);
});
test('legacy history remains visible without combining different known package IDs',()=>{
 const groups=privateCourseRevenue([row(),row({meta:'{"courseId":"course-b"}'}),row({meta:'not-json'}),row({meta:'null'}),row({meta:null,title:'Other legacy package'})]);
 assert.equal(groups.length,4);assert.equal(groups.find(group=>group.id==='historical:Foundation coaching')?.revenue,100000);assert.equal(groups.filter(group=>group.historical).length,2);
});
