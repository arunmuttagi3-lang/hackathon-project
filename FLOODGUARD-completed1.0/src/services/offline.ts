import{api}from'./api.js';
const dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{const open=indexedDB.open('floodguard-offline',1);open.onupgradeneeded=()=>{open.result.createObjectStore('reports',{keyPath:'id'});open.result.createObjectStore('snapshots')};open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error)});
export interface OfflineReport{ id:string;userId:string;data:Record<string,unknown>;savedAt:string; }
export async function queueReport(data:Record<string,unknown>,userId:string){const entry={id:crypto.randomUUID(),userId,data,savedAt:new Date().toISOString()};const db=await dbPromise;await new Promise<void>((resolve,reject)=>{const r=db.transaction('reports','readwrite').objectStore('reports').put(entry);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error)});return entry}
export async function queuedReports(userId?:string):Promise<OfflineReport[]>{const db=await dbPromise;return new Promise((resolve,reject)=>{const r=db.transaction('reports').objectStore('reports').getAll();r.onsuccess=()=>resolve((r.result as OfflineReport[]).filter(x=>!userId||x.userId===userId));r.onerror=()=>reject(r.error)})}
export async function setCachedSnapshot(value:unknown,userId:string){const db=await dbPromise;await new Promise<void>((resolve,reject)=>{const r=db.transaction('snapshots','readwrite').objectStore('snapshots').put(value,`latest:${userId}`);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error)})}
export async function getCachedSnapshot<T>(userId:string):Promise<T|null>{const db=await dbPromise;return new Promise((resolve,reject)=>{const r=db.transaction('snapshots').objectStore('snapshots').get(`latest:${userId}`);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error)})}
export async function removeQueued(id:string){const db=await dbPromise;await new Promise<void>((resolve,reject)=>{const r=db.transaction('reports','readwrite').objectStore('reports').delete(id);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error)})}
let syncing:Promise<void>|null=null;
export async function syncQueued(){
 if(!navigator.onLine||!(localStorage.getItem('floodguard-token')||sessionStorage.getItem('floodguard-token')))return;
 let currentUser:{id?:string}|null=null;try{currentUser=JSON.parse(localStorage.getItem('floodguard-user')||sessionStorage.getItem('floodguard-user')||'null')}catch{return}
 if(!currentUser?.id)return;
 if(syncing)return syncing;
 syncing=(async()=>{for(const item of await queuedReports(currentUser!.id)){try{await api.post('/reports',{...item.data,clientId:item.id});await removeQueued(item.id)}catch{return}}})();
 try{await syncing}finally{syncing=null}
}
