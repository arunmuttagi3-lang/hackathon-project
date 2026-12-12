import type {Store} from '../types.js';
const center={lat:19.076,lng:72.878};
export const demoStore:Store={
 users:[
  {id:'u-citizen',name:'Alex Rivera',email:'citizen@floodguard.demo',phone:'+91 90000 01001',role:'citizen'},
  {id:'u-volunteer',name:'Sam Patel',email:'volunteer@floodguard.demo',phone:'+91 90000 01002',role:'volunteer',availability:'Available',skills:['First aid','Boat rescue']},
  {id:'u-shelter',name:'Harbor Team',email:'shelter@floodguard.demo',phone:'+91 90000 01003',role:'shelter_admin',shelterId:'s-harbor'},
  {id:'u-admin',name:'Response Lead',email:'admin@floodguard.demo',phone:'+91 90000 01004',role:'super_admin'},
  ...Array.from({length:9},(_,i)=>({id:`u-vol-${i+2}`,name:['Riya Das','Avery Brooks','Jordan Lee','Maya Chen','Nikhil Rao','Taylor Kim','Jules Tran','Blake Kaur','Noah Ali'][i],email:`responder${i+2}@floodguard.demo`,phone:`+91 90000 0100${i+5}`,role:'volunteer' as const,availability:i<3?'Available' as const:'Busy' as const,skills:[['First aid','Medical support'],['Boat rescue','Navigation'],['Logistics','First aid'],['Medical support'],['Boat rescue'],['Logistics'],['First aid'],['Navigation'],['Medical support']][i]})),
  ...Array.from({length:8},(_,i)=>({id:`u-cit-${i+2}`,name:['Jamie Park','Morgan Shah','Drew Singh','Reese Iyer','Casey Nair','Ari Thomas','Robin Paul','Kai Mehta'][i],email:`resident${i+2}@floodguard.demo`,role:'citizen' as const})),
 ],passwords:{},
 nodes:Array.from({length:20},(_,i)=>{const row=Math.floor(i/5),col=i%5;return{id:`n${row}${col}`,name:`${['North','Upper','Central','Lower'][row]} ${['West','West-Central','Center','East-Central','East'][col]} Junction`,lat:center.lat+(1.6-row*.75)*.009,lng:center.lng+(col-2)*.011}}),
 roads:[...Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>({id:`r-h-${r}-${c}`,from:`n${r}${c}`,to:`n${r}${c+1}`,distance:.45+((r+c)%3)*.12,blocked:false}))).flat(),...Array.from({length:3},(_,r)=>Array.from({length:5},(_,c)=>({id:`r-v-${r}-${c}`,from:`n${r}${c}`,to:`n${r+1}${c}`,distance:.5+((r+c)%2)*.16,blocked:false}))).flat()],
 hazards:[
  {id:'h-100',type:'Road flooding',description:'Water over road at North Bridge. Verify before routing.',severity:'High',affectedPeople:18,edgeId:'r-v-0-0',status:'Pending',reporterId:'u-citizen',createdAt:'2026-12-12T04:55:00Z'},
  {id:'h-099',type:'Blocked bridge',description:'South crossing closed by response team.',severity:'High',affectedPeople:32,edgeId:'r-h-3-2',status:'Verified',reporterId:'u-cit-2',verifiedBy:'u-admin',verifiedAt:'2026-12-12T04:35:00Z',createdAt:'2026-12-12T04:20:00Z'},
  {id:'h-098',type:'Waterlogged road',description:'Water pooling near Central Market.',severity:'Medium',affectedPeople:11,edgeId:'r-v-1-3',status:'Verified',reporterId:'u-cit-3',verifiedBy:'u-admin',verifiedAt:'2026-12-12T04:25:00Z',createdAt:'2026-12-12T04:10:00Z'},
  {id:'h-097',type:'Downed power line',description:'Line reported near the east canal road.',severity:'High',affectedPeople:6,edgeId:'r-h-2-3',status:'Verified',reporterId:'u-cit-4',verifiedBy:'u-admin',verifiedAt:'2026-12-12T04:15:00Z',createdAt:'2026-12-12T03:55:00Z'},
  {id:'h-096',type:'Flooded underpass',description:'Water is rising at the western underpass.',severity:'Low',affectedPeople:4,edgeId:'r-v-0-0',status:'Pending',reporterId:'u-cit-5',createdAt:'2026-12-12T03:40:00Z'},
 ],
 shelters:[
  {id:'s-harbor',name:'Harbor Relief Center',address:'12 Riverside Road',nodeId:'n33',lat:center.lat-.0135,lng:center.lng-.011,contact:'+91 1800 120 101',capacity:120,occupied:74,food:82,water:71,medical:64,status:'Open',adminId:'u-shelter'},
  {id:'s-north',name:'Northside School Shelter',address:'4 North Avenue',nodeId:'n01',lat:center.lat+.0144,lng:center.lng-.011,contact:'+91 1800 120 102',capacity:90,occupied:61,food:61,water:48,medical:70,status:'Open',adminId:'u-admin'},
  {id:'s-civic',name:'Civic Hall Safe Point',address:'88 Central Market',nodeId:'n23',lat:center.lat-.00405,lng:center.lng+.011,contact:'+91 1800 120 103',capacity:60,occupied:59,food:77,water:82,medical:32,status:'Open',adminId:'u-admin'},
 ],
 sos:Array.from({length:5},(_,i)=>({id:`sos-${28-i}`,citizenId:['u-citizen','u-cit-2','u-cit-3','u-cit-4','u-cit-5'][i],name:['Alex Rivera','Jamie Park','Morgan Shah','Drew Singh','Reese Iyer'][i],locationNode:['n22','n13','n02','n31','n11'][i],people:[3,2,5,1,4][i],type:['Mobility assistance','Medical','Evacuation','Medical','Evacuation'][i],medical:['Mobility support needed','Medication required','No','First aid','Asthma medication'][i],description:['One person uses a wheelchair','Elderly person needs medication','Family stranded by rising water','Minor injury','Two children need evacuation'][i],status:i===0?'New':i===1?'Assigned':'In Progress',priority:i===2||i===4?'High':'Medium',volunteerId:i>0?`u-vol-${i+1}`:undefined,createdAt:`2026-12-12T0${4-i}:30:00Z`})),
 tasks:[{id:'task-1',sosId:'sos-27',volunteerId:'u-vol-2',status:'Assigned',createdAt:'2026-12-12T03:30:00Z'},{id:'task-2',sosId:'sos-26',volunteerId:'u-vol-3',status:'In Progress',createdAt:'2026-12-12T03:00:00Z'}],
 alerts:[{id:'alert-1',title:'Heavy rainfall advisory',body:'Localized flooding possible around Riverside and North Canal. Follow verified route updates.',level:'warning',active:true,createdAt:'2026-12-12T04:00:00Z'}],
 activities:[
  {id:'activity-1',actorId:'u-admin',actorName:'Response Lead',action:'verified incident',entityType:'report',entityId:'h-099',createdAt:'2026-12-12T04:35:00Z'},
  {id:'activity-2',actorId:'u-admin',actorName:'Response Lead',action:'assigned response task',entityType:'sos',entityId:'sos-27',createdAt:'2026-12-12T03:30:00Z'},
  {id:'activity-3',actorId:'u-shelter',actorName:'Harbor Team',action:'updated shelter resources',entityType:'shelter',entityId:'s-harbor',createdAt:'2026-12-12T03:15:00Z'}
 ]
};
